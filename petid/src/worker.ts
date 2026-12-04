import Module from 'manifold-3d';
import wasm from 'manifold-3d/manifold.wasm?url';
import { buildPetTag, petNfcPreview } from './geometry';
import type { PetDesign } from './model';
const api = Module({ locateFile: () => wasm }).then(m => { m.setup(); return m; });
onmessage = async (event: MessageEvent<{ id: number; design: PetDesign; font: ArrayBuffer }>) => {
  const { id, design, font } = event.data;
  try { const result = buildPetTag(await api, design, font); postMessage({ id, result }); }
  catch (error) { let preview;try{preview=petNfcPreview(await api,design);}catch{} postMessage({ id, preview, error: error instanceof Error ? error.message : String(error) }); }
};
