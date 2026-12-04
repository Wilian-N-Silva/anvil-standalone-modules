import { petCatalog, petShapes, validatePetDesign, type PetDesign } from './model';
import type { ProductionPreset } from './presets';

export interface BatchRow {
  design: PetDesign;
  orderId: string;
  preset: string;
  material: string;
}
export function batchRow(design: PetDesign): BatchRow {
  return { design: structuredClone(design), orderId: '', preset: '', material: '' };
}
export function batchDesign(row: BatchRow, palette: PetDesign): PetDesign {
  return validatePetDesign({ ...row.design, baseColor: palette.baseColor, textColor: palette.textColor,
    borderColor: palette.borderColor, colorMode: palette.colorMode, glyphColors: [...palette.glyphColors], bed: palette.bed });
}
export function useBatchPreset(row: BatchRow, preset: ProductionPreset): BatchRow {
  return { ...row, design: { ...structuredClone(preset.design), name: row.design.name, pet: { ...preset.design.pet, url: row.design.pet.url } }, preset: preset.name, material: preset.material };
}

/** TXT antigo e CSV com aspas, delimitado por ponto e vírgula ou tabulação. */
export function parseBatch(text: string, base: PetDesign): BatchRow[] {
  if (text.length > 50000) throw Error('Lista maior que 50 mil caracteres.');
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === ';' || char === '\t')) { row.push(field.trim()); field = ''; }
    else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
      row = []; field = '';
    } else field += char;
  }
  if (quoted) throw Error('Aspas abertas na lista.');
  row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
  if (rows[0]?.[0].toLowerCase() === 'nome' && rows[0]?.[1]?.toLowerCase() === 'url') rows.shift();
  if (!rows.length || rows.length > 100) throw Error('Informe de 1 a 100 peças.');
  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return rows.map((fields, index) => {
    const [name, url = '', shape = '', size = '', orderId = ''] = fields;
    if (fields.length > 5) throw Error(`Linha ${index + 1} tem mais de cinco colunas.`);
    const item = batchRow(base); item.design.name = name; item.design.pet.url = url; item.orderId = orderId;
    if (shape) {
      const match = petShapes.find(k => [k, petCatalog[k].label, petCatalog[k].code].some(v => normalize(v) === normalize(shape)));
      if (!match) throw Error(`Formato desconhecido na linha ${index + 1}.`);
      item.design.pet.shape = match; item.design.pet.customW = 0; item.design.pet.customH = 0;
    }
    if (size) {
      if (!['P', 'M'].includes(size.toUpperCase())) throw Error(`Tamanho inválido na linha ${index + 1}.`);
      item.design.pet.size = size.toUpperCase() as 'P' | 'M'; item.design.pet.customW = 0; item.design.pet.customH = 0;
    }
    return item;
  });
}
