import { zipSync, strToU8 } from 'fflate';
import { stl, threeMF, filename, sha256 } from '../../shared/export';
import type { Part } from '../../keychain/src/model';
import type { PetBuildResult } from './geometry';
import type { PetDesign } from './model';
import { nfcLayerInstructions, validatePetDesign } from './model';

const xml = (s: string) => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]!));
const mesh = (p: Part) => {
  const v: string[] = [], t: string[] = [];
  for (let j = 0; j < p.positions.length; j += 3) v.push(`<vertex x="${p.positions[j]}" y="${p.positions[j + 1]}" z="${p.positions[j + 2]}"/>`);
  for (let j = 0; j < p.indices.length; j += 3) t.push(`<triangle v1="${p.indices[j]}" v2="${p.indices[j + 1]}" v3="${p.indices[j + 2]}"/>`);
  return `<mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh>`;
};

export type PlateTag = { name: string; result: PetBuildResult };

/** Distribui as placas em grade nas mesas; cada mesa vira um 3MF com um objeto (multipeça) por plaquinha. */
export function plates(tags: PlateTag[], bed: number, gap = 5) {
  const cw = Math.max(...tags.map(t => t.result.size[0])) + gap, ch = Math.max(...tags.map(t => t.result.size[1])) + gap;
  const cols = Math.max(1, Math.floor((bed - 10) / cw)), rows = Math.max(1, Math.floor((bed - 10) / ch)), per = cols * rows;
  const out: { file: string; bytes: Uint8Array; names: string[] }[] = [];
  for (let start = 0, n = 1; start < tags.length; start += per, n++) {
    const group = tags.slice(start, start + per);
    const colors = [...new Set(group.flatMap(t => t.result.parts.map(p => p.color.toUpperCase())))];
    let id = 2; const objects: string[] = [], items: string[] = [];
    const ox = (bed - Math.min(group.length, cols) * cw) / 2 + cw / 2, oy = (bed - Math.ceil(group.length / cols) * ch) / 2 + ch / 2;
    group.forEach((t, i) => {
      const ids: number[] = [];
      for (const p of t.result.parts) { objects.push(`<object id="${id}" type="model" name="${xml(`${t.name} · ${p.name}`)}" pid="1" pindex="${colors.indexOf(p.color.toUpperCase())}">${mesh(p)}</object>`); ids.push(id++); }
      objects.push(`<object id="${id}" type="model" name="${xml(t.name)}"><components>${ids.map(k => `<component objectid="${k}"/>`).join('')}</components></object>`);
      const x = ox + (i % cols) * cw, y = oy + Math.floor(i / cols) * ch;
      items.push(`<item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${x.toFixed(3)} ${y.toFixed(3)} 0"/>`); id++;
    });
    const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Anvil Pet ID Studio</metadata><metadata name="Title">Placa ${n}</metadata><resources><basematerials id="1">${colors.map((c, i) => `<base name="Cor ${i + 1}" displaycolor="${c}FF"/>`).join('')}</basematerials>${objects.join('')}</resources><build>${items.join('')}</build></model>`;
    out.push({
      file: `placa-${String(n).padStart(2, '0')}.3mf`, names: group.map(t => t.name),
      bytes: zipSync({
        '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
        '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
        '3D/3dmodel.model': strToU8(model),
      }),
    });
  }
  return out;
}

const csv = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** ZIP de lote: placas 3MF prontas (uma pausa por placa), arquivos individuais e manifesto para o pedido. */
export function batchZip(tags: (PlateTag & { url: string })[], bed: number, individual: '3mf' | 'stl' | 'none') {
  const files: Record<string, Uint8Array> = {};
  const plateList = plates(tags, bed);
  for (const p of plateList) files[p.file] = p.bytes;
  const rows = [['nome', 'url_nfc_qr', 'formato', 'tamanho', 'fixacao', 'dimensoes_mm', 'letra_mm', 'qr', 'placa', 'pausa_camada', 'pausa_z_mm', 'arquivo', 'primeira_camada_aberta', 'ultima_camada_aberta'].join(';')];
  tags.forEach((t, i) => {
    const P = t.result.pet, base = `${String(i + 1).padStart(3, '0')}-${filename(t.name)}`;
    let file = '';
    if (individual === '3mf') { file = `individuais/${base}.3mf`; files[file] = threeMF(t.result, t.name); }
    if (individual === 'stl') { file = `individuais/${base}.stl`; files[file] = stl(t.result.solid); }
    let remaining = i;
    const plate = plateList.find(p => {
      if (remaining < p.names.length) return true;
      remaining -= p.names.length;
      return false;
    })?.file ?? '';
    rows.push([t.name, t.url, `${P.code} ${P.label}`, P.size, P.mount === 'ring' ? 'argola' : 'passante', t.result.size.map(v => v.toFixed(1)).join('x'), P.text.height.toFixed(1), P.qr ? `v${P.qr.version}` : 'não', plate, P.pause.layer, P.pause.z.toFixed(2), file, P.pause.firstOpenLayer, P.pause.layer - 1].map(csv).join(';'));
  });
  const P0 = tags[0].result.pet;
  const sharedLayers = tags.every(({ result: { pet: { pause } } }) =>
    pause.firstOpenLayer === P0.pause.firstOpenLayer && pause.layer === P0.pause.layer &&
    pause.firstLayerHeight === P0.pause.firstLayerHeight && pause.layerHeight === P0.pause.layerHeight);
  const layerGuide = sharedLayers
    ? `${nfcLayerInstructions(P0.pause)} Configure a primeira camada com ${P0.pause.firstLayerHeight.toLocaleString('pt-BR')} mm e as demais com ${P0.pause.layerHeight.toLocaleString('pt-BR')} mm.`
    : 'Confira as camadas de cada peça no manifesto. A coluna pausa_camada indica a primeira camada de cobertura. Programe a pausa antes dela.';
  files['manifesto.csv'] = strToU8('﻿' + rows.join('\r\n'));
  files['LEIA-ME.txt'] = strToU8(`RUFMANE PET ID — LOTE DE ${tags.length} PEÇAS\n\n` +
    `1. Grave e confira a URL de cada inlay ANTES de imprimir (coluna url_nfc_qr do manifesto).\n` +
    `2. Abra uma placa (placa-XX.3mf) no Bambu Studio e associe as cores aos filamentos.\n` +
    `3. ${layerGuide}\n` +
    `4. Na pausa, insira cada inlay na peça correspondente (o nome está visível na prévia de camadas), sem saliência, e retome.\n` +
    `5. Teste a leitura NFC/QR de todas as peças após a impressão.\n\n` +
    (P0.mount === 'strap' ? 'Passante: as peças imprimem com o nome na mesa; o canal da fita sai em ponte, sem suporte.\n' : '') +
    `Valores de engenharia são hipóteses de protótipo; não substitui teste físico.\n`);
  return zipSync(files);
}

export async function petProjectFile(design: PetDesign, revision: number, id: string) {
  const payload = JSON.stringify(design);
  return { schema: 'anvil.petid/v1', generatorVersion: '0.1.0', designId: id, revision, createdAt: new Date().toISOString(), units: 'mm', sha256: await sha256(strToU8(payload)), parameters: design };
}
export async function readPetProject(text: string): Promise<PetDesign> {
  const p = JSON.parse(text);
  if (p.schema !== 'anvil.petid/v1' || p.units !== 'mm' || !p.parameters) throw Error('Formato de projeto Pet ID não reconhecido.');
  if (await sha256(strToU8(JSON.stringify(p.parameters))) !== p.sha256) throw Error('O arquivo foi alterado ou está corrompido (hash não confere).');
  return validatePetDesign(p.parameters);
}
