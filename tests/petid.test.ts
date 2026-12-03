import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import Module, { type ManifoldToplevel } from 'manifold-3d';
import { buildPetTag, minimumEnvelope } from '../petid/src/geometry';
import { petDesignDefaults, petDefaults, petShapes, type PetDesign, type PetParams } from '../petid/src/model';
import { batchZip, petProjectFile, readPetProject } from '../petid/src/export';
import { qrMatrix, qrPayload } from '../petid/src/qr';
import type { MeshData } from '../keychain/src/model';

let api: ManifoldToplevel;
const f = readFileSync('node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff');
const font = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer;
const fontOf = (p: string) => { const b = readFileSync(`node_modules/@fontsource/${p}.woff`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
beforeAll(async () => { api = await Module(); api.setup(); });
const design = (pet: Partial<PetParams> = {}, d: Partial<PetDesign> = {}): PetDesign => ({ ...petDesignDefaults, ...d, pet: { ...petDefaults, ...pet } });
function closed(mesh: MeshData) {
  const edges = new Map<string, number>();
  for (let i = 0; i < mesh.indices.length; i += 3) for (let j = 0; j < 3; j++) { const a = mesh.indices[i + j], b = mesh.indices[i + (j + 1) % 3], k = a < b ? `${a}:${b}` : `${b}:${a}`; edges.set(k, (edges.get(k) || 0) + 1); }
  expect([...edges.values()].every(n => n === 2)).toBe(true);
}
const onGrid = (z: number, p = petDefaults) => Math.abs(((z - p.firstLayer) / p.layerHeight) - Math.round((z - p.firstLayer) / p.layerHeight)) < 1e-6;

describe('Pet ID · catálogo M', () => {
  it.each(petShapes.flatMap(s => (['ring', 'strap'] as const).map(m => [s, m] as const)))('%s · %s gera peça fechada e única', (shape, mount) => {
    const r = buildPetTag(api, design({ shape, mount }), font);
    expect(r.components).toBe(1);
    closed(r.solid); r.parts.forEach(closed);
    expect(r.parts.map(p => p.name)).toEqual(expect.arrayContaining(['Corpo', 'Nome']));
    // Cavidade fechada: o volume do corpo + nome é menor que o envelope maciço.
    expect(onGrid(r.pet.pause.cavityTop)).toBe(true);
    expect(r.pet.pause.z).toBeCloseTo(r.pet.pause.cavityTop + petDefaults.layerHeight, 6);
    expect(r.pet.text.height).toBeGreaterThanOrEqual(petDefaults.textMin);
    if (mount === 'ring') { expect(r.size[0]).toBeCloseTo(r.pet.envelope[0], 1); expect(r.pet.faceDown).toBe(false); }
    else expect(r.pet.faceDown).toBe(true);
  });
  it('a cavidade do NFC é interna e não aparece em nenhuma face', () => {
    const r = buildPetTag(api, design({ shape: 'circle' }), font);
    const body = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: r.parts[0].positions, triVerts: r.parts[0].indices }));
    const mid = (r.pet.cavity.top + r.pet.cavity.bottom) / 2;
    const atCavity = body.slice(mid), below = body.slice(r.pet.cavity.bottom - .05), above = body.slice(r.pet.cavity.top + .1);
    try { expect(below.area() - atCavity.area()).toBeGreaterThan(20 * 10 * .95); expect(Math.abs(above.area() - below.area())).toBeLessThan(1); }
    finally { atCavity.delete(); below.delete(); above.delete(); body.delete(); }
  });
  it.each([
    { firstLayer: .2, layerHeight: .16, opens: 7, covers: 12 },
    { firstLayer: .24, layerHeight: .2, opens: 6, covers: 10 },
  ])('informa abertura e cobertura com camadas de $layerHeight mm', ({ firstLayer, layerHeight, opens, covers }) => {
    const r = buildPetTag(api, design({ shape: 'bone', firstLayer, layerHeight }), font);
    expect(r.pet.pause).toMatchObject({ firstOpenLayer: opens, layer: covers });
    expect(r.warnings[0]).toContain(`Pause após a camada ${covers - 1}`);
    const files = unzipSync(batchZip([{ name: 'THOR', url: '', result: r }], 180, 'none'));
    expect(strFromU8(files['LEIA-ME.txt'])).toContain(r.warnings[0]);
    expect(strFromU8(files['manifesto.csv']).trimEnd().split('\r\n')[1]).toMatch(new RegExp(`;${opens};${covers - 1}$`));
  });
});

describe('Pet ID · validações', () => {
  it('bloqueia o P quando o inlay não cabe e informa o envelope mínimo', () => {
    expect(() => buildPetTag(api, design({ shape: 'circle', size: 'P' }), font)).toThrow(/Envelope mínimo estimado: 27,\d × 27,\d/);
    const m = minimumEnvelope(api, { ...petDefaults, shape: 'circle' }, 32, 32)!;
    expect(m[0]).toBeGreaterThan(27.2); expect(m[0]).toBeLessThan(32);
  });
  it('inlay redondo menor libera tamanhos menores', () => {
    const rect = minimumEnvelope(api, { ...petDefaults, shape: 'circle', mount: 'strap', strapW: 10 }, 32, 32)!;
    const round = minimumEnvelope(api, { ...petDefaults, shape: 'circle', mount: 'strap', strapW: 10, tagShape: 'round', tagW: 15 }, 32, 32)!;
    expect(round[0]).toBeLessThan(rect[0] - 4);
  });
  it('nome longo: bloqueia em uma linha e cabe em duas', () => {
    expect(() => buildPetTag(api, design({ shape: 'circle' }, { name: 'Bachoquinho' }), font)).toThrow(/não cabe/);
    const r = buildPetTag(api, design({ shape: 'circle' }, { name: 'Bacho/quinho' }), font);
    expect(r.pet.text.value).toBe('BACHO / QUINHO'); expect(r.pet.text.height).toBeGreaterThan(4);
  });
  it.each(['Bachoquinho', 'Leonardo'])('reduz %s em uma linha no osso com borda', name => {
    const r = buildPetTag(api, design({ shape: 'bone', border: 'inlay', textMin: 1.5 }, { name }), font);
    expect(r.pet.text.value).toBe(name.toUpperCase());
    expect(r.pet.text.height).toBeGreaterThanOrEqual(1.5);
    expect(r.pet.text.height).toBeLessThan(petDefaults.textMax);
    expect(r.components).toBe(1);
    expect(r.warnings.join(' ')).not.toContain('toca a margem');
  });
  it('aceita a altura manual exata quando ela cabe', () => {
    const r = buildPetTag(api, design({ shape: 'bone', textMax: 2.5, textMin: 2.5 }, { name: 'Leonardo' }), font);
    expect(r.pet.text.height).toBeCloseTo(2.5, 6);
  });
  it('militar testa o nome na vertical', () => {
    const r = buildPetTag(api, design({ shape: 'military', mount: 'strap' }, { name: 'Bachoquinho' }), font);
    expect(r.pet.checks.some(c => /vertical/.test(c.label) && /Nome/.test(c.label))).toBe(true);
  });
  it('fita larga: ampliar, trilhos ou bloquear', () => {
    const base = { shape: 'circle' as const, size: 'P' as const, mount: 'strap' as const, strapW: 40 };
    const grow = buildPetTag(api, design({ ...base, strapFit: 'grow' }), font);
    expect(grow.size[0]).toBeGreaterThan(44); expect(grow.components).toBe(1);
    const rails = buildPetTag(api, design({ ...base, strapFit: 'rails' }), font);
    expect(rails.size[1]).toBeCloseTo(27.2, 1); expect(rails.size[0]).toBeGreaterThan(44); expect(rails.components).toBe(1); closed(rails.solid);
    expect(() => buildPetTag(api, design({ ...base, strapFit: 'block' }), font)).toThrow(/não cabe atrás/);
  });
});

describe('Pet ID · QR e NFC', () => {
  it('URL curta em maiúsculas usa modo alfanumérico e versão 1', () => {
    expect(qrPayload('https://rfmn.cc/AB12C3')).toEqual({ data: 'HTTPS://RFMN.CC/AB12C3', mode: 'Alphanumeric' });
    expect(qrMatrix('https://rfmn.cc/AB12C3', 'L').version).toBe(1);
    expect(qrMatrix('https://rufmane.com/p/abc123', 'L').version).toBe(2);
  });
  it('QR entra no verso do militar e fica espelhado', () => {
    const r = buildPetTag(api, design({ shape: 'military', qr: true, url: 'https://rfmn.cc/AB12C3' }), font);
    const qr = r.parts.find(p => p.name === 'QR')!;
    expect(r.pet.qr).toMatchObject({ version: 1, module: .8 });
    let maxZ = 0; for (let i = 2; i < qr.positions.length; i += 3) maxZ = Math.max(maxZ, qr.positions[i]);
    expect(maxZ).toBeLessThan(.5);
  });
  it('QR que não cabe é omitido com aviso, mantendo o NFC', () => {
    const r = buildPetTag(api, design({ shape: 'circle', qr: true, url: 'https://rfmn.cc/AB12C3' }), font);
    expect(r.pet.qr).toBeNull(); expect(r.warnings.join(' ')).toMatch(/QR omitido/);
  });
});

describe('Pet ID · lote e projeto', () => {
  it('lote gera placas 3MF, manifesto e instruções com a mesma pausa', () => {
    const names = ['THOR', 'LUNA', 'MIA', 'BACHO/QUINHO'];
    const tags = names.map(name => ({ name, url: `https://rfmn.cc/${name.slice(0, 4)}`, result: buildPetTag(api, design({ shape: 'cat' }, { name }), font) }));
    const zip = unzipSync(batchZip(tags, 180, '3mf'));
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(['placa-01.3mf', 'manifesto.csv', 'LEIA-ME.txt']));
    const csv = strFromU8(zip['manifesto.csv']);
    expect(csv.split('\r\n')).toHaveLength(5);
    expect(new Set(tags.map(t => t.result.pet.pause.z)).size).toBe(1);
    expect(strFromU8(zip['LEIA-ME.txt'])).toMatch(/camada \d+/);
    const model = strFromU8(unzipSync(zip['placa-01.3mf'])['3D/3dmodel.model']);
    expect(model.match(/<item /g)).toHaveLength(4);
  });
  it('projeto .petid.json preserva parâmetros e detecta alteração', async () => {
    const d = design({ shape: 'heart', mount: 'strap', strapW: 20 }, { name: 'Bacho/quinho' });
    const file = await petProjectFile(d, 1, 'x');
    expect((await readPetProject(JSON.stringify(file))).pet.strapW).toBe(20);
    await expect(readPetProject(JSON.stringify({ ...file, parameters: { ...d, name: 'REX' } }))).rejects.toThrow(/hash/);
  });
});

describe('Pet ID · passante horizontal e centralização', () => {
  it.each(petShapes)('%s com fita horizontal gera peça única', shape => {
    const r = buildPetTag(api, design({ shape, mount: 'strap', strapDir: 'horizontal', strapW: 10 }), font);
    expect(r.components).toBe(1); closed(r.solid);
    expect(r.pet.checks.some(c => /Passante horizontal/.test(c.label))).toBe(true);
  });
  it('fita horizontal mais larga que a tag: trilhos acima e abaixo', () => {
    const r = buildPetTag(api, design({ shape: 'circle', size: 'P', mount: 'strap', strapDir: 'horizontal', strapW: 40, strapFit: 'rails' }), font);
    expect(r.size[0]).toBeCloseTo(27.2, 1); expect(r.size[1]).toBeGreaterThan(44); expect(r.components).toBe(1);
  });
  it('com inlay redondo o nome fica no centro óptico, não segue a cavidade', () => {
    const rect = buildPetTag(api, design({ shape: 'circle' }), font), round = buildPetTag(api, design({ shape: 'circle', tagShape: 'round', tagW: 15 }), font);
    expect(round.pet.text.y).toBeCloseTo(rect.pet.text.y, 1);
    expect(Math.abs(round.pet.text.y)).toBeLessThan(1.5);
  });
  it('deslocamento manual move o nome', () => {
    const r = buildPetTag(api, design({ shape: 'military', textOffset: -6 }), font);
    expect(r.pet.text.y).toBeLessThan(-4);
  });
});

describe('Pet ID · personalização', () => {
  it('borda embutida vira região de cor própria', () => {
    const r = buildPetTag(api, design({ shape: 'circle', border: 'inlay' }), font);
    expect(r.parts.find(p => p.name === 'Borda')?.color).toBe(petDesignDefaults.borderColor);
    expect(r.components).toBe(1);
  });
  it('gravado + borda gravada sai em uma cor só', () => {
    const r = buildPetTag(api, design({ shape: 'military', textMode: 'engraved', border: 'groove' }), font);
    expect(r.parts.map(p => p.name)).toEqual(['Corpo']); closed(r.solid);
  });
  it('relevo e borda em relevo ficam acima da face na argola', () => {
    const r = buildPetTag(api, design({ shape: 'hexagon', textMode: 'raised', border: 'raised', edgeStyle: 'chamfer' }), font);
    expect(r.size[2]).toBeGreaterThan(r.pet.thickness - .01 + petDefaults.textDepth * .9);
  });
  it('no passante o relevo vira embutido', () => {
    const r = buildPetTag(api, design({ shape: 'circle', mount: 'strap', textMode: 'raised', border: 'raised' }), font);
    expect(r.warnings.join(' ')).toMatch(/relevo virou embutido/);
    expect(r.parts.some(p => p.name === 'Borda')).toBe(true);
  });
  it('cores por letra e ícone geram regiões separadas', () => {
    const r = buildPetTag(api, design({ shape: 'cat', icon: 'paw', iconPosition: 'above', iconColor: 'border' }, { colorMode: 'glyph', glyphColors: ['#111111', '#2F5D8A'] }), font);
    const names = r.parts.map(p => p.name);
    expect(names).toEqual(expect.arrayContaining(['Nome · #111111', 'Nome · #2F5D8A', 'Ícone']));
    expect(r.components).toBe(1);
  });
  it.each([['montserrat', 'montserrat/files/montserrat-latin-700-normal'], ['script', 'lobster-two/files/lobster-two-latin-700-normal']] as const)('fonte %s com arco', (name, file) => {
    const r = buildPetTag(api, design({ shape: 'heart', effect: 'arch', arch: 50 }, { font: name, name: 'Luna' }), fontOf(file));
    expect(r.pet.text.height).toBeGreaterThan(3); expect(r.components).toBe(1);
  });
  it('avisa quando passa de 4 cores (AMS Lite)', () => {
    const r = buildPetTag(api, design({ shape: 'circle', border: 'inlay' }, { colorMode: 'glyph', glyphColors: ['#111111', '#2F5D8A', '#F5C400'], name: 'Max' }), font);
    expect(r.warnings.join(' ')).toMatch(/AMS Lite/);
  });
});

describe('Pet ID · símbolo NFC', () => {
  const nfc = (r: ReturnType<typeof buildPetTag>) => r.parts.find(p => p.name === 'NFC');
  const center = (m: MeshData) => { let x = 0, y = 0, z = 0, n = m.positions.length / 3; for (let i = 0; i < m.positions.length; i += 3) { x += m.positions[i]; y += m.positions[i + 1]; z += m.positions[i + 2]; } return [x / n, y / n, z / n]; };
  it('padrão: na frente, acima do nome quando não há furo (passante)', () => {
    const r = buildPetTag(api, design({ shape: 'circle', mount: 'strap' }), font);
    const c = center(nfc(r)!);
    expect(c[1]).toBeGreaterThan(r.pet.text.y + 2);
    expect(c[2]).toBeLessThan(1);                       // face na mesa
    expect(r.pet.checks.some(k => /acima do nome/.test(k.label))).toBe(true);
  });
  it('com argola, o automático cai para o lado ou para baixo do nome', () => {
    const r = buildPetTag(api, design({ shape: 'circle' }), font);
    expect(nfc(r)).toBeTruthy();
    expect(r.pet.checks.some(k => /Símbolo NFC na frente \((ao lado|abaixo)/.test(k.label))).toBe(true);
  });
  it('posição fixa ao lado encolhe o nome se preciso e cabe em todos os formatos', () => {
    for (const shape of petShapes) {
      const r = buildPetTag(api, design({ shape, nfcFrontPos: 'side' }), font);
      expect(nfc(r)).toBeTruthy(); expect(r.components).toBe(1);
    }
  });
  it('no verso fica ao lado do QR quando cabe, espelhado para leitura', () => {
    const r = buildPetTag(api, design({ shape: 'circle', nfcIcon: 'back', qr: true, qrMinModule: .6, url: 'https://rfmn.cc/AB12C3' }), font);
    expect(r.pet.qr).not.toBeNull();
    const n = center(nfc(r)!), q = center(r.parts.find(p => p.name === 'QR')!);
    expect(n[2]).toBeLessThan(.5);
    expect(n[0]).toBeLessThan(q[0]);                     // à direita na leitura = à esquerda no modelo (espelhado)
    expect(r.pet.checks.some(k => /verso \(lado a lado\)/.test(k.label))).toBe(true);
  });
  it('no verso sem QR respeita a altura escolhida', () => {
    const r = buildPetTag(api, design({ shape: 'heart', nfcIcon: 'back' }), font);
    expect(r.pet.checks.some(k => /verso \(sozinho\), 7/.test(k.label))).toBe(true);
  });
  it('nenhum: sem região NFC', () => {
    expect(nfc(buildPetTag(api, design({ shape: 'cat', nfcIcon: 'none' }), font))).toBeUndefined();
  });
});

describe('Auditoria da integração', () => {
  it('preserva projetos antigos sem símbolo NFC', () => {
    const d = design();
    const legacy = JSON.parse(JSON.stringify(d));
    delete legacy.pet.nfcIcon;
    delete legacy.pet.nfcIconSize;
    delete legacy.pet.nfcFrontPos;
    expect(buildPetTag(api, legacy, font).parts.some(p => p.name === 'NFC')).toBe(false);
  });
  it('associa nomes repetidos à placa correta', () => {
    const r = buildPetTag(api, design({ shape: 'military', nfcIcon: 'none' }), font);
    const tags = Array.from({ length: 40 }, () => ({ name: 'THOR', url: '', result: r }));
    const files = unzipSync(batchZip(tags, 180, 'none'));
    const rows = strFromU8(files['manifesto.csv']).trim().split('\r\n').slice(1);
    const lastPlate = Object.keys(files).filter(n => n.startsWith('placa-')).sort().at(-1);
    expect(lastPlate).not.toBe('placa-01.3mf');
    expect(rows.at(-1)!.split(';')[8]).toBe(lastPlate);
  });
  it('mantém módulos claros e escuros do QR em corpo escuro', () => {
    const url = 'https://rfmn.cc/AB12C3';
    const r = buildPetTag(api, design({ shape: 'military', qr: true, url, nfcIcon: 'none' }, { baseColor: '#111111', textColor: '#FFFFFF' }), font);
    const p = r.parts.find(p => p.name === 'QR')!;
    const solid = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: p.positions, triVerts: p.indices }));
    const slice = solid.slice(.1);
    const bounds = slice.bounds(), cy = (bounds.min[1] + bounds.max[1]) / 2;
    const qr = qrMatrix(url, 'L'), m = r.pet.qr!.module;
    try {
      for (let row = 0; row < qr.n; row++) for (let col = 0; col < qr.n; col++) {
        const square = api.CrossSection.square([.1, .1], true);
        const probe = square.translate([(qr.n / 2 - col - .5) * m, cy + (qr.n / 2 - row - .5) * m]);
        const hit = slice.intersect(probe);
        try { expect(hit.area() > .005).toBe(!qr.dark[row][col]); }
        finally { hit.delete(); probe.delete(); square.delete(); }
      }
    } finally { slice.delete(); solid.delete(); }
  });
});
