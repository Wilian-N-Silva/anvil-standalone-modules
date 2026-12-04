import { validatePetDesign, type PetDesign } from './model';

export interface ProductionPreset {
  id: string;
  name: string;
  material: string;
  notes: string;
  tested: boolean;
  savedAt: string;
  design: PetDesign;
}
const key = 'anvil-petid-production-presets-v1';

export function validatePresets(input: unknown): ProductionPreset[] {
  if (!Array.isArray(input) || input.length > 100) throw Error('Arquivo de presets inválido.');
  const ids = new Set<string>();
  return input.map(p => {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id) ||
        typeof p.name !== 'string' || !p.name.trim() || p.name.length > 100 ||
        typeof p.material !== 'string' || !p.material.trim() || p.material.length > 100 ||
        typeof p.notes !== 'string' || p.notes.length > 2000 || typeof p.tested !== 'boolean' ||
        typeof p.savedAt !== 'string' || !Number.isFinite(Date.parse(p.savedAt))) throw Error('Dados do preset inválidos.');
    ids.add(p.id);
    return { id: p.id, name: p.name.trim(), material: p.material.trim(), notes: p.notes, tested: p.tested, savedAt: p.savedAt, design: validatePetDesign(p.design) };
  });
}
export function loadProductionPresets(): ProductionPreset[] {
  return validatePresets(JSON.parse(localStorage.getItem(key) || '[]'));
}
export function saveProductionPresets(presets: ProductionPreset[]) {
  localStorage.setItem(key, JSON.stringify(validatePresets(presets)));
}
export function applyProductionPreset(preset: ProductionPreset, current: PetDesign): PetDesign {
  return validatePetDesign({ ...structuredClone(preset.design), name: current.name, batch: current.batch, bed: current.bed, pet: { ...preset.design.pet, url: current.pet.url } });
}
