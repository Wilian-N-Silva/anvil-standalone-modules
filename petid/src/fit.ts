/** Testes 2D puros (sem Manifold): contenção e folga de retângulos/círculos em regiões poligonais. */
export type P2 = [number, number];
export type Rect = { x0: number; y0: number; x1: number; y1: number };

export function pointInPolys(p: P2, polys: P2[][]): boolean {
  let inside = false;
  for (const poly of polys) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pointSeg(p: P2, a: P2, b: P2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const inRect = (p: P2, r: Rect) => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;
function cross(a: P2, b: P2, c: P2, d: P2) {
  const o = (p: P2, q: P2, r: P2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
const corners = (r: Rect): P2[] => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
function segRect(a: P2, b: P2, r: Rect) {
  if (inRect(a, r) || inRect(b, r)) return 0;
  const c = corners(r);
  for (let i = 0; i < 4; i++) if (cross(a, b, c[i], c[(i + 1) % 4])) return 0;
  const dp = (p: P2) => Math.hypot(Math.max(r.x0 - p[0], 0, p[0] - r.x1), Math.max(r.y0 - p[1], 0, p[1] - r.y1));
  return Math.min(dp(a), dp(b), ...c.map(q => pointSeg(q, a, b)));
}
/** Menor distância entre o retângulo e a borda da região; negativo se não estiver contido. */
export function rectSlack(polys: P2[][], r: Rect): number {
  if (!corners(r).every(c => pointInPolys(c, polys))) return -1;
  let d = Infinity;
  for (const poly of polys) for (let i = 0; i < poly.length; i++) {
    const s = segRect(poly[i], poly[(i + 1) % poly.length], r);
    if (s === 0) return -1;
    d = Math.min(d, s);
  }
  return d;
}
export function circleSlack(polys: P2[][], c: P2, radius: number): number {
  if (!pointInPolys(c, polys)) return -1;
  let d = Infinity;
  for (const poly of polys) for (let i = 0; i < poly.length; i++) d = Math.min(d, pointSeg(c, poly[i], poly[(i + 1) % poly.length]));
  return d - radius;
}
export const rectAt = (cx: number, cy: number, w: number, h: number): Rect => ({ x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 });
/** Centroide de área (contornos com furos; sinal pela orientação). */
export function centroid(polys: P2[][]): P2 {
  let a = 0, cx = 0, cy = 0;
  for (const p of polys) for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], k = x0 * y1 - x1 * y0;
    a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
  }
  return a ? [cx / (3 * a), cy / (3 * a)] : [0, 0];
}
