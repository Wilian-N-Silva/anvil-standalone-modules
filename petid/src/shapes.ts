import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { PetShape } from './model';
import type { P2 } from './fit';

/** Helpers de CrossSection com liberação de memória WASM centralizada. */
export class Ctx {
  private owned = new Set<{ delete(): void }>();
  constructor(public api: ManifoldToplevel) {}
  own = <T extends { delete(): void }>(v: T): T => { this.owned.add(v); return v; };
  empty = () => this.own(this.api.CrossSection.square([0, 0]));
  circle = (r: number, x = 0, y = 0) => this.own(this.own(this.api.CrossSection.circle(r, 64)).translate([x, y]));
  ellipse = (rx: number, ry: number, x = 0, y = 0) => this.own(this.own(this.circle(1).scale([rx, ry])).translate([x, y]));
  rect = (w: number, h: number, x = 0, y = 0) => this.own(this.own(this.api.CrossSection.square([w, h], true)).translate([x, y]));
  roundRect = (w: number, h: number, r: number, x = 0, y = 0) => this.offset(this.rect(w - 2 * r, h - 2 * r, x, y), r);
  poly = (ps: P2[][]) => ps.length ? this.own(new this.api.CrossSection(ps, 'NonZero')) : this.empty();
  union = (rs: CrossSection[]) => rs.length ? this.own(this.api.CrossSection.union(rs)) : this.empty();
  hull = (rs: CrossSection[]) => this.own(this.api.CrossSection.hull(rs));
  offset = (s: CrossSection, n: number) => this.own(this.own(s.offset(n, 'Round', 2, 64)).simplify(.004));
  /** Fechamento morfológico: arredonda cantos côncavos (filete). */
  close = (s: CrossSection, f: number) => this.offset(this.offset(s, f), -f);
  /** Abertura morfológica: arredonda cantos convexos. */
  open = (s: CrossSection, r: number) => this.offset(this.offset(s, -r), r);
  extrude = (s: CrossSection, h: number, z = 0): Manifold => this.own(this.own(s.extrude(h)).translate([0, 0, z]));
  dispose() { for (const v of [...this.owned].reverse()) v.delete(); this.owned.clear(); }
}

export interface Outline { body: CrossSection; hole: P2 | null; size: [number, number] }

/** Polígono convexo com cantos arredondados, reajustado para caber exatamente em w × h. */
function fitRounded(c: Ctx, pts: P2[], w: number, h: number, r: number) {
  let q = pts;
  for (let i = 0; i < 5; i++) {
    const s = c.open(c.poly([q]), r), b = s.bounds();
    const sx = w / (b.max[0] - b.min[0]), sy = h / (b.max[1] - b.min[1]);
    if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4) return s;
    q = q.map(([x, y]) => [x * sx, y * sy]);
  }
  return c.open(c.poly([q]), r);
}

/**
 * Contornos paramétricos. Origem no centro do envelope; Y para cima.
 * O envelope (w × h) inclui a aba da argola. Furo, ligamento e raios mínimos NÃO escalam com o tamanho.
 * ring=false (passante): sem aba e sem furo; a peça fica menor.
 */
export function petOutline(c: Ctx, shape: PetShape, w: number, h: number, o: { hole: number; ligament: number; ring: boolean; minBar?: number }): Outline {
  const Rb = o.hole / 2 + o.ligament;      // raio externo do olhal
  const fillet = 1.6;                       // filete côncavo padrão
  const minR = 1;                           // raio convexo mínimo (nada de pontas)
  let body: CrossSection, hole: P2 | null = null;
  /** Aba em "D": olhal + haste que mergulha no corpo até yBase. */
  const tab = (yHole: number, yBase: number) => c.hull([c.circle(Rb, 0, yHole), c.rect(2 * Rb, .01, 0, Math.min(yBase, yHole))]);

  switch (shape) {
    case 'circle': {
      const R = Math.min(w, h) / 2;
      body = c.circle(R);
      if (o.ring) hole = [0, R - Rb];
      break;
    }
    case 'military': {
      body = c.roundRect(w, h, Math.min(w, h) * .18);
      if (o.ring) hole = [0, h / 2 - Rb];
      break;
    }
    case 'hexagon': {
      const a = w * .25;
      body = fitRounded(c, [[-w / 2, 0], [-a, h / 2], [a, h / 2], [w / 2, 0], [a, -h / 2], [-a, -h / 2]], w, h, 2);
      if (o.ring) hole = [0, h / 2 - Rb];
      break;
    }
    case 'bone': {
      // Quatro lóbulos + barra central dimensionada para o inlay (barH vem de fora via h; mínimo garantido pelo validador).
      const rl = h * .27, cx = w / 2 - rl, cy = h / 2 - rl;
      const barH = Math.min(h - 2, Math.max(h * .56, o.minBar ?? 0));
      const parts = [c.rect(2 * cx, barH), ...[-1, 1].flatMap(sx => [-1, 1].map(sy => c.circle(rl, sx * cx, sy * cy)))];
      if (o.ring) { hole = [0, h / 2 - Rb]; parts.push(tab(hole[1], 0)); }
      body = c.close(c.union(parts), 2.2);
      break;
    }
    case 'heart': {
      // Dois lóbulos + ponta arredondada (sem quina aguda); aba central no vale superior.
            const rl = w * .31, dx = w / 2 - rl, top = h / 2 - (o.ring ? 1.2 : 0), cyL = top - rl; // aba sobe 1,2 mm acima dos lóbulos
      const rt = Math.max(2.4, w * .1);              // raio da ponta            // raio da ponta
      const tip = c.circle(rt, 0, -h / 2 + rt);
      const parts = [c.hull([c.circle(rl, -dx, cyL), tip]), c.hull([c.circle(rl, dx, cyL), tip])];
      if (o.ring) { hole = [0, h / 2 - Rb]; parts.push(tab(hole[1], cyL)); }
      body = c.close(c.union(parts), o.ring ? fillet : 2.4);
      break;
    }
    case 'cat': {
      // Rosto: laterais retas + queixo elíptico. Orelhas: triângulos com pontas de raio 1,8 mm.
      const earH = h * .3, faceTop = h / 2 - earH, faceH = faceTop + h / 2;
      const rTop = 3, hb = faceH * .58;
      const face = c.hull([c.circle(rTop, -(w / 2 - rTop), faceTop - rTop), c.circle(rTop, w / 2 - rTop, faceTop - rTop), c.ellipse(w / 2, hb, 0, -h / 2 + hb)]);
      const re = 1.8, rb = 1, earW = w * .42;
      const ear = (s: number) => c.hull([
        c.circle(re, s * (w / 2 - re - .3), h / 2 - re),
        c.circle(rb, s * (w / 2 - rb), faceTop - 2),
        c.circle(rb, s * (w / 2 - earW), faceTop - 2),
      ]);
      const parts = [face, ear(-1), ear(1)];
      if (o.ring) { hole = [0, h / 2 - Rb - 1]; parts.push(tab(hole[1], faceTop - 2)); }
      body = c.open(c.close(c.union(parts), fillet), minR);
      break;
    }
  }
  // Recentraliza no envelope real.
  const b = body.bounds(), mx = (b.min[0] + b.max[0]) / 2, my = (b.min[1] + b.max[1]) / 2;
  if (Math.abs(mx) > 1e-6 || Math.abs(my) > 1e-6) { body = c.own(body.translate([-mx, -my])); if (hole) hole = [hole[0] - mx, hole[1] - my]; }
  return { body, hole, size: [b.max[0] - b.min[0], b.max[1] - b.min[1]] };
}
