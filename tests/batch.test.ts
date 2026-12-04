import { describe, it, expect } from 'vitest';
import { batchDesign, batchRow, parseBatch, useBatchPreset } from '../petid/src/batch';
import { petDesignDefaults } from '../petid/src/model';
import { planPlates, type PlateTag } from '../petid/src/plates';
import { applyProductionPreset, validatePresets, type ProductionPreset } from '../petid/src/presets';
import type { PetBuildResult } from '../petid/src/geometry';
import { plates, batchZip } from '../petid/src/export';
import { unzipSync, strFromU8 } from 'fflate';

function tag(name: string, width = 30, height = 25, layer = 12): PlateTag & { url: string } {
  const solid = { positions: new Float32Array([-3, -8, 0, width - 3, -8, 0, width - 3, height - 8, 3, -3, height - 8, 3]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) };
  const result = { solid, parts: [{ ...solid, color: '#FFFFFF', name: 'Corpo' }], size: [width, height, 3], components: 1, warnings: [],
    pet: { code: 'PET-01', label: 'Circular', size: 'M', mount: 'ring', faceDown: false,
      pause: { firstOpenLayer: 7, layer, z: .2 + (layer - 1) * .16, cavityTop: 1.8, layerHeight: .16, firstLayerHeight: .2 },
      text: { height: 5, y: 0, value: name, rotation: 0 }, qr: null, checks: [] },
  } as unknown as PetBuildResult;
  return { name, url: '', result };
}
const preset: ProductionPreset = { id: 'test', name: 'Osso PETG', material: 'PETG rosa', tested: true, notes: 'Amostra aprovada', savedAt: '2026-12-03T12:00:00Z', design: { ...structuredClone(petDesignDefaults), pet: { ...petDesignDefaults.pet, shape: 'bone', textOrientation: 'vertical' } } };

describe('Lotes com formatos diferentes', () => {
  it('importa os formatos, tamanhos, pedidos e URLs sem herdar a URL do editor', () => {
    const base = structuredClone(petDesignDefaults); base.pet.url = 'https://example.com/OLD';
    const rows = parseBatch('NOME;URL;FORMATO;TAMANHO;PEDIDO\nTHOR;;Osso;M;A\nLUNA;https://example.com/LUNA;Coração;P;B', base);
    expect(rows.map(r => [r.design.name, r.design.pet.shape, r.design.pet.size, r.orderId, r.design.pet.url])).toEqual([
      ['THOR', 'bone', 'M', 'A', ''], ['LUNA', 'heart', 'P', 'B', 'https://example.com/LUNA'],
    ]);
    expect(parseBatch('"THOR; JR";;PET-06;M;"PED;01"', base)[0].orderId).toBe('PED;01');
    expect(() => parseBatch('THOR;;triangulo', base)).toThrow(/Formato/);
    expect(() => parseBatch('"THOR', base)).toThrow(/Aspas/);
  });
  it('usa as mesmas cores em peças que vieram de presets diferentes', () => {
    const current = structuredClone(petDesignDefaults); current.name = 'LUNA'; current.pet.url = 'https://example.com/LUNA';
    const row = useBatchPreset(batchRow(current), preset);
    current.baseColor = '#FFAAAA'; current.textColor = '#111111';
    const d = batchDesign(row, current);
    expect(d).toMatchObject({ name: 'LUNA', baseColor: '#FFAAAA', textColor: '#111111', pet: { shape: 'bone', url: 'https://example.com/LUNA' } });
    expect(preset.design.baseColor).toBe(petDesignDefaults.baseColor);
  });
  it('mantém envelopes diferentes dentro da mesa e sem sobreposição', () => {
    const tags = Array.from({ length: 20 }, (_, i) => tag(`PET${i}`, 20 + i % 3 * 17, 15 + i % 4 * 11));
    const plans = planPlates(tags, 100);
    expect(plans.length).toBeGreaterThan(1);
    expect(plans.flatMap(p => p.placements.map(x => x.index))).toEqual(tags.map((_, i) => i));
    for (const p of plans) for (const [i, a] of p.placements.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(5); expect(a.y).toBeGreaterThanOrEqual(5);
      expect(a.x + a.width).toBeLessThanOrEqual(95); expect(a.y + a.height).toBeLessThanOrEqual(95);
      expect(a.tx - 3).toBe(a.x); expect(a.ty - 8).toBe(a.y);
      for (const b of p.placements.slice(i + 1)) expect(a.x + a.width + 5 <= b.x || b.x + b.width + 5 <= a.x || a.y + a.height + 5 <= b.y || b.y + b.height + 5 <= a.y).toBe(true);
    }
    expect(() => planPlates([tag('Grande', 96)], 100)).toThrow(/área útil/);
    expect(() => planPlates([], 100)).toThrow(/1 a 100/);
  });
  it('separa pausas e mantém o manifesto correto quando reordena nomes iguais', () => {
    const tags = [tag('THOR'), tag('THOR', 30, 25, 14), tag('THOR')];
    tags.forEach((t, i) => t.url = `https://example.com/${i}`);
    const plans = planPlates(tags, 180);
    expect(plans.map(p => p.placements.map(x => x.index))).toEqual([[0, 2], [1]]);
    const files = unzipSync(batchZip(tags, 180, 'none'));
    const rows = strFromU8(files['manifesto.csv']).trim().split('\r\n').slice(1).map(r => r.split(';'));
    expect(rows.map(r => r[8])).toEqual(['placa-01.3mf', 'placa-02.3mf', 'placa-01.3mf']);
    expect(strFromU8(files['placa-02-instrucoes.txt'])).toContain('camada 14');
    const xml = strFromU8(unzipSync(plates(tags, 180)[0].bytes)['3D/3dmodel.model']);
    expect(xml).toContain('003 · THOR');
    for (const p of plans[0].placements) expect(xml).toContain(`${p.tx.toFixed(5)} ${p.ty.toFixed(5)} ${p.tz.toFixed(5)}`);
  });
});

describe('Presets de produção', () => {
  it('preserva identificação do pet ao aplicar um preset e valida arquivos importados', () => {
    const current = structuredClone(petDesignDefaults); current.name = 'LUNA'; current.pet.url = 'https://example.com/LUNA';
    expect(applyProductionPreset(preset, current)).toMatchObject({ name: 'LUNA', pet: { shape: 'bone', url: 'https://example.com/LUNA' } });
    expect(validatePresets([preset])[0].tested).toBe(true);
    expect(() => validatePresets([preset, preset])).toThrow();
    expect(() => validatePresets([{ ...preset, tested: 'sim' }])).toThrow();
    expect(() => validatePresets([{ ...preset, design: { ...preset.design, pet: { ...preset.design.pet, hole: -1 } } }])).toThrow();
  });
});
