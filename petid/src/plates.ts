import type { PetBuildResult } from './geometry';

export type PlateTag = { name: string; result: PetBuildResult; orderId?: string; url?: string; preset?: string; material?: string; qrRequested?: boolean };
export type Placement = { index: number; x: number; y: number; width: number; height: number; tx: number; ty: number; tz: number };
export type Plate = { file: string; placements: Placement[] };

/** Mesma disposição para a conferência e o 3MF. Coordenadas x/y indicam o canto do envelope. */
export function planPlates(tags: PlateTag[], bed: number, gap = 5): Plate[] {
  if (!tags.length || tags.length > 100) throw Error('Informe de 1 a 100 peças.');
  if (!Number.isFinite(bed) || bed < 100 || !Number.isFinite(gap) || gap < 0) throw Error('Mesa ou espaçamento inválido.');
  const groups = new Map<string, number[]>();
  tags.forEach((tag, index) => {
    const { pause, faceDown } = tag.result.pet;
    const key = JSON.stringify([pause.layer, pause.layerHeight, pause.firstLayerHeight, faceDown, tag.material ?? '']);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(index);
  });
  const plates: Plate[] = [];
  for (const indices of groups.values()) {
    let plate: Plate | undefined;
    let x = 5, y = 5, rowHeight = 0;
    for (const index of indices) {
      const mesh = tags[index].result.solid;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < mesh.positions.length; i += 3) {
        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], mesh.positions[i + axis]);
          max[axis] = Math.max(max[axis], mesh.positions[i + axis]);
        }
      }
      const width = max[0] - min[0], height = max[1] - min[1];
      if (!Number.isFinite(width + height) || width > bed - 10 || height > bed - 10) {
        throw Error(`A peça ${index + 1} (${tags[index].name}) ultrapassa a área útil da mesa.`);
      }
      if (x + width > bed - 5) { x = 5; y += rowHeight + gap; rowHeight = 0; }
      if (!plate || y + height > bed - 5) {
        plate = { file: `placa-${String(plates.length + 1).padStart(2, '0')}.3mf`, placements: [] };
        plates.push(plate);
        x = 5; y = 5; rowHeight = 0;
      }
      plate.placements.push({ index, x, y, width, height, tx: x - min[0], ty: y - min[1], tz: -min[2] });
      x += width + gap;
      rowHeight = Math.max(rowHeight, height);
    }
  }
  return plates;
}
