import { nfcPoints, type NfcGuide } from '../../shared/nfc';
import opentype from 'opentype.js';
import { ShapePath } from 'three';
import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { BuildResult, MeshData } from '../../keychain/src/model';
import { nfcLayerInstructions, petCatalog, petLimits, validatePetDesign, type PetDesign, type PetParams, type PetReport, type PetCheck } from './model';
import { Ctx, petOutline } from './shapes';
import { rectSlack, circleSlack, rectAt, centroid, type P2 } from './fit';
import { qrMatrix, ndefBytes } from './qr';

export type PetBuildResult = BuildResult & { pet: PetReport };
const fmt = (n: number, d = 2) => n.toFixed(d).replace('.', ',');

/** Envelope efetivo do preset (catálogo M, P = 85 % do contorno, ou personalizado). */
export function petEnvelope(p: PetParams): [number, number] {
  if (p.customW > 0 && p.customH > 0) return [p.customW, p.customH];
  const { w, h } = petCatalog[p.shape], k = p.size === 'P' ? p.scaleP : 1;
  return [w * k, h * k];
}

function cavitySize(p: PetParams) {
  return p.tagShape === 'round' ? { w: p.tagW + 2 * p.clearXY, h: p.tagW + 2 * p.clearXY } : { w: p.tagW + 2 * p.clearXY, h: p.tagH + 2 * p.clearXY };
}

/** Procura a posição da cavidade NFC com maior folga. Retorna null se não couber. */
function placeCavity(c: Ctx, p: PetParams, w: number, h: number) {
  const o = petOutline(c, p.shape, w, h, { hole: p.hole, ligament: p.ligament, ring: p.mount === 'ring', minBar: Math.min(cavitySize(p).w, cavitySize(p).h) + 2 * p.cavityMargin + .6 });
  let allowed = c.offset(o.body, -p.cavityMargin);
  if (o.hole) allowed = c.own(allowed.subtract(c.circle(p.hole / 2 + p.ligament, ...o.hole)));
  const polys = allowed.toPolygons() as P2[][], cs = cavitySize(p);
  // Centro óptico: centroide da face sem o olhal. A cavidade fica o mais perto possível dele (atrás do nome).
  let face = o.body;
  if (o.hole) face = c.own(face.subtract(c.circle(p.hole / 2 + p.ligament, ...o.hole)));
  const yc = centroid(face.toPolygons() as P2[][])[1];
  let attempted:{x:number;y:number;rotated:boolean;slack:number}|null=null;
  const cands: { x: number; y: number; rotated: boolean; slack: number }[] = [];
  for (const rotated of p.tagShape === 'round' ? [false] : [false, true]) {
    const cw = rotated ? cs.h : cs.w, ch = rotated ? cs.w : cs.h;
    for (let y = -h / 2; y <= h / 2; y += .25) {
      const slack = p.tagShape === 'round' ? circleSlack(polys, [0, y], cs.w / 2) : rectSlack(polys, rectAt(0, y, cw, ch));
      if(!attempted||slack>attempted.slack)attempted={x:0,y,rotated,slack};
      if (slack >= 0) cands.push({ x: 0, y, rotated, slack });
    }
  }
  let best: { x: number; y: number; rotated: boolean; slack: number } | null = null;
  if (cands.length) {
    // Folga é o critério principal até ~0,8 mm; acima disso vale mais ficar centralizado e na horizontal.
    const score = (k: typeof cands[0]) => Math.min(k.slack, .8) * 4 - Math.abs(k.y - yc) * .5 - (k.rotated ? .6 : 0);
    best = cands.reduce((a, b) => score(b) > score(a) ? b : a);
  }
  return { outline: o, cavity: best, attempted, yc };
}

/** Faixa vertical onde o passante (largura total) assenta inteiro no verso. */
/**
 * Passante no referencial local: a fita corre ao longo de Y local.
 * Vertical: local = global. Horizontal: o contorno é girado 90° (x,y → −y,x) e o passante volta girado −90°.
 */
function strapLocal(c: Ctx, p: PetParams, body: CrossSection) {
  return p.strapDir === 'horizontal' ? c.own(body.rotate(90)) : body;
}
/** Faixa onde o passante (largura total) assenta inteiro no verso; procura a posição transversal u perto de u0. */
function strapSpan(c: Ctx, p: PetParams, body: CrossSection, u0 = 0) {
  const local = strapLocal(c, p, body), b = local.bounds();
  const Wo = p.strapW + p.strapClearSide + 2 * p.loopWall;
  const seat = c.offset(local, -Math.max(p.edgeRadius, .6)).toPolygons() as P2[][];
  const scan = (u: number) => {
    let v0 = NaN, v1 = NaN;
    for (let v = b.min[1]; v <= b.max[1]; v += .1) if (rectSlack(seat, rectAt(u, v, Wo, .1)) >= 0) { if (Number.isNaN(v0)) v0 = v; v1 = v; }
    return Number.isNaN(v0) ? 0 : v1 - v0 + .1 > 0 ? { v0, v1, len: v1 - v0 } : 0;
  };
  let best: { u: number; v0: number; v1: number; len: number } | null = null;
  for (const du of [0, .5, -.5, 1, -1, 1.5, -1.5, 2, -2, 3, -3, 4, -4]) {
    const u = u0 + du, s = scan(u);
    if (s && s.len >= 8 && (!best || s.len > best.len + 1)) best = { u, ...s };
  }
  return best ? { ...best, Wo, local } : null;
}
const strapU0 = (p: PetParams, yc: number) => p.strapDir === 'horizontal' ? -yc : 0;

/** Menor envelope (mesma proporção) em que cavidade, furo e margens cabem. Para revisão técnica. */
export function minimumEnvelope(api: ManifoldToplevel, p: PetParams, w: number, h: number): [number, number] | null {
  for (let k = .5; k <= 2; k += .01) {
    const c = new Ctx(api);
    try { const r = placeCavity(c, p, w * k, h * k); if (r.cavity && (p.mount === 'ring' || p.strapFit === 'rails' || strapSpan(c, p, r.outline.body, strapU0(p, r.yc)))) return [w * k, h * k]; }
    catch { /* contorno degenerado em escalas pequenas */ }
    finally { c.dispose(); }
  }
  return null;
}

type Item = { polys: P2[][]; glyph: number; icon?: boolean; nfc?: boolean };

/** Glifos em escala de referência (letra H = 10 mm). Linhas centralizadas, entrelinha 0,4 H; arco opcional (% da altura H). */
function textItems(font: opentype.Font, lines: string[], spacing: number, arch: number): Item[] {
  const ref = font.charToGlyph('H').getBoundingBox(), scale = 10 / (ref.y2 - ref.y1), em = font.unitsPerEm * scale;
  const items: Item[] = [];
  let glyphIndex = 0;
  lines.forEach((line, row) => {
    const glyphs = font.stringToGlyphs(line);
    if (glyphs.some(g => g.index === 0)) throw Error('A fonte não possui todos os caracteres do nome. Tente outra fonte.');
    const adv = glyphs.map((g, i) => (g.advanceWidth ?? font.unitsPerEm) * scale + (i < glyphs.length - 1 ? spacing * 2 + font.getKerningValue(g, glyphs[i + 1]) * scale : 0));
    const width = adv.reduce((a, b) => a + b, 0);
    let x = -width / 2;
    glyphs.forEach((g, i) => {
      const u = width ? (x + adv[i] / 2) / (width / 2) : 0;
      const y = -row * 14 + (arch ? arch / 10 * (1 - u * u) : 0);
      const path = g.getPath(x, 0, em), shape = new ShapePath();
      for (const cmd of path.commands) {
        if (cmd.type === 'M') shape.moveTo(cmd.x, -cmd.y + y);
        else if (cmd.type === 'L') shape.lineTo(cmd.x, -cmd.y + y);
        else if (cmd.type === 'Q') shape.quadraticCurveTo(cmd.x1, -cmd.y1 + y, cmd.x, -cmd.y + y);
        else if (cmd.type === 'C') shape.bezierCurveTo(cmd.x1, -cmd.y1 + y, cmd.x2, -cmd.y2 + y, cmd.x, -cmd.y + y);
        else shape.currentPath?.closePath();
      }
      const polys = shape.subPaths.map(sp => sp.getPoints(10).map(v => [v.x, v.y] as P2)).filter(p => p.length > 2);
      if (polys.length) items.push({ polys, glyph: glyphIndex++ });
      x += adv[i];
    });
  });
  return items;
}

const ellipse = (cx: number, cy: number, rx: number, ry: number, a = 0, n = 40): P2[] =>
  Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2, x = rx * Math.cos(t), y = ry * Math.sin(t); return [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)] as P2; });

/** Ícones com altura 1, centrados na origem (todas as voltas anti-horárias). */
function iconPolys(kind: PetParams['icon']): P2[][] {
  let ps: P2[][] = [];
  if (kind === 'paw') ps = [ellipse(0, -.2, .3, .25), ellipse(-.36, .12, .12, .16, .45), ellipse(.36, .12, .12, .16, -.45), ellipse(-.13, .33, .12, .17, .12), ellipse(.13, .33, .12, .17, -.12)];
  if (kind === 'heart') ps = [Array.from({ length: 96 }, (_, i) => { const t = i / 96 * Math.PI * 2; return [16 * Math.sin(t) ** 3 / 32, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 32] as P2; })];
  if (kind === 'star') ps = [Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .22 : .5; return [r * Math.cos(a), r * Math.sin(a)] as P2; })];
  if (kind === 'bone') ps = [ellipse(-.36, .13, .15, .15), ellipse(-.36, -.13, .15, .15), ellipse(.36, .13, .15, .15), ellipse(.36, -.13, .15, .15), [[-.36, -.11], [.36, -.11], [.36, .11], [-.36, .11]]];
  const all = ps.flat(), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1])), k = 1 / (y1 - y0), my = (y0 + y1) / 2;
  return ps.map(p => p.map(([x, y]) => [x * k, (y - my) * k] as P2));
}

/**
 * Símbolo genérico de aproximação (ponto + ondas abrindo para a direita), em mm, centrado no próprio retângulo.
 * Não usa o N-Mark do NFC Forum (marca registrada). Traço de 0,8 mm e vãos de 0,5 mm (bico 0,4):
 * 3 ondas a partir de ~7 mm de altura, 2 ondas entre 5 e 7 mm.
 */
export function nfcIconPolys(size: number): P2[][] {
  const t = .8, gap = .5, a = 50 * Math.PI / 180, rd = .6;
  const radii = (n: number) => Array.from({ length: n }, (_, i) => rd + gap + t / 2 + i * (t + gap));
  const natural = (n: number) => 2 * (radii(n)[n - 1] + t / 2) * Math.sin(a) + t * .4;
  let n = 3; while (n > 1 && natural(n) > size) n--;
  const ps: P2[][] = [ellipse(0, 0, rd, rd, 0, 28)];
  for (const r of radii(n)) {
    const ro = r + t / 2, ri = r - t / 2, m = 22, pts: P2[] = [];
    for (let i = 0; i <= m; i++) { const u = -a + 2 * a * i / m; pts.push([ro * Math.cos(u), ro * Math.sin(u)]); }
    for (let i = 1; i < 10; i++) { const u = a + Math.PI * i / 10; pts.push([r * Math.cos(a) + t / 2 * Math.cos(u), r * Math.sin(a) + t / 2 * Math.sin(u)]); }
    for (let i = m; i >= 0; i--) { const u = -a + 2 * a * i / m; pts.push([ri * Math.cos(u), ri * Math.sin(u)]); }
    for (let i = 1; i < 10; i++) { const u = -a + Math.PI + Math.PI * i / 10; pts.push([r * Math.cos(-a) + t / 2 * Math.cos(u), r * Math.sin(-a) + t / 2 * Math.sin(u)]); }
    ps.push(pts);
  }
  const all = ps.flat(), x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
  const s = size / (y1 - y0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return ps.map(p => p.map(([x, y]) => [(x - mx) * s, (y - my) * s] as P2));
}
const nfcIconWidth = (size: number) => { const all = nfcIconPolys(size).flat(); return Math.max(...all.map(p => p[0])) - Math.min(...all.map(p => p[0])); };

export function buildPetTag(api: ManifoldToplevel, input: PetDesign, fontBytes: ArrayBuffer): PetBuildResult {
  const d = validatePetDesign(input), p = d.pet, c = new Ctx(api), M = api.Manifold;
  const cat = petCatalog[p.shape], ring = p.mount === 'ring', faceDown = !ring;
  let [w, h] = petEnvelope(p);
  const warnings: string[] = [], checks: PetCheck[] = [];
  const name = (p.uppercase ? d.name.toLocaleUpperCase('pt-BR') : d.name).trim();
  try {
    if (!name) throw Error('Digite o nome do pet.');
    // ---------- Grade de camadas ----------
    const lh = p.layerHeight, z0 = p.firstLayer;
    const up = (z: number) => z <= z0 + 1e-6 ? z0 : z0 + Math.ceil((z - z0) / lh - 1e-6) * lh;
    const near = (z: number) => z <= z0 ? z0 : z0 + Math.round((z - z0) / lh) * lh;
    const layerOf = (zTop: number) => Math.round((zTop - z0) / lh) + 1;

    // ---------- Contorno + cavidade ----------
    let placed = placeCavity(c, p, w, h);
    if (!ring && p.strapFit === 'grow' && (!placed.cavity || !strapSpan(c, p, placed.outline.body, strapU0(p, placed.yc)))) {
      const min = minimumEnvelope(api, p, w, h);
      if (min && min[0] > w) {
        warnings.push(`Envelope ampliado de ${fmt(w, 1)} × ${fmt(h, 1)} para ${fmt(min[0], 1)} × ${fmt(min[1], 1)} mm para acomodar ${placed.cavity ? `a fita de ${fmt(p.strapW, 0)} mm` : 'o inlay'}.`);
        [w, h] = min; placed = placeCavity(c, p, w, h);
      }
    }
    const o = placed.outline;
    if (!placed.cavity) {
      const min = minimumEnvelope(api, p, w, h);
      const inlay = p.tagShape === 'round' ? `Ø${fmt(p.tagW, 0)} mm` : `${fmt(p.tagW, 0)} × ${fmt(p.tagH, 0)} mm`;
      throw Error(`${cat.code} ${cat.label} (${p.size}, ${fmt(w, 1)} × ${fmt(h, 1)} mm, ${ring ? 'argola' : 'passante'}) não comporta o inlay ${inlay} com as margens atuais.${min ? ` Envelope mínimo estimado: ${fmt(min[0], 1)} × ${fmt(min[1], 1)} mm.` : ''}`);
    }
    const cav = placed.cavity, cs = cavitySize(p);
    checks.push({ ok: true, label: `Cavidade NFC ${p.tagShape === 'round' ? 'redonda' : cav.rotated ? 'vertical' : 'horizontal'} com margem ≥ ${fmt(p.cavityMargin, 1)} mm (+${fmt(cav.slack, 1)} mm de sobra)` });
    const holeCS = o.hole ? c.circle(p.hole / 2, ...o.hole) : c.empty();
    if (o.hole) {
      const lig = c.own(c.circle(p.hole / 2 + p.ligament, ...o.hole).subtract(o.body));
      const ok = lig.area() < .05;
      checks.push({ ok, label: `Ligamento do furo ≥ ${fmt(p.ligament, 1)} mm` });
      if (!ok) throw Error('O furo não mantém o ligamento mínimo neste contorno.');
    }
    const plan = c.own(o.body.subtract(holeCS));

    // ---------- Pilha de camadas (coordenadas de impressão, z = 0 na mesa) ----------
    const textMode = faceDown && p.textMode === 'raised' ? 'flush' : p.textMode;
    const border = faceDown && p.border === 'raised' ? 'inlay' : p.border;
    if (textMode !== p.textMode) warnings.push('Passante imprime com a face na mesa: o nome em relevo virou embutido (nivelado).');
    if (border !== p.border) warnings.push('Passante imprime com a face na mesa: a borda em relevo virou borda embutida.');
    const tD = up(p.textDepth);
    const faceCut = textMode !== 'raised' || (border !== 'none' && border !== 'raised') ? tD : 0;   // rebaixo máximo na face
    let cavBot: number, cavTop: number, T: number;
    if (ring) {
      cavBot = up(p.floor);
      cavTop = up(cavBot + p.tagT + p.clearZ);
      T = Math.max(near(p.thickness), up(cavTop + p.cover + faceCut));
      if (T > near(p.thickness) + 1e-6) warnings.push(`Espessura aumentada para ${fmt(T)} mm para manter a cobertura sobre o inlay.`);
    } else {
      cavBot = up(faceCut + p.cover);
      cavTop = up(cavBot + p.tagT + p.clearZ);
      T = up(cavTop + p.floor);
    }
    const pauseZ = cavTop + lh;
    const coverAll = ring ? T - cavTop : cavBot;
    checks.push({ ok: true, label: `Fundo ${fmt(ring ? cavBot : T - cavTop)} mm · cobertura ${fmt(coverAll)} mm${faceCut ? ` (${fmt(coverAll - faceCut)} mm sob o nome/borda)` : ''}` });

    // ---------- Corpo ----------
    type Edge = { r: number; style: 'round' | 'chamfer' | 'flat' };
    const inset = (e: Edge, q: number) => e.style === 'round' ? e.r * (1 - Math.sqrt(1 - q * q)) : e.r * q;
    const slab = (s: CrossSection, height: number, topE: Edge, botE: Edge) => {
      const parts: Manifold[] = [], N = 8;
      const rt = topE.style === 'flat' ? 0 : Math.min(topE.r, height * .3), rb = botE.style === 'flat' ? 0 : Math.min(botE.r, height * .3);
      for (let i = 0; i < (rb > .01 ? N : 0); i++) parts.push(c.extrude(c.offset(s, -inset({ ...botE, r: rb }, 1 - (i + .5) / N)), rb / N + .001, i * rb / N));
      parts.push(c.extrude(s, height - rt - rb + .002, rb - .001));
      for (let i = 0; i < (rt > .01 ? N : 0); i++) parts.push(c.extrude(c.offset(s, -inset({ ...topE, r: rt }, (i + .5) / N)), rt / N + .001, height - rt + i * rt / N - .001));
      return c.own(M.union(parts));
    };
    let body = ring
      ? slab(plan, T, { r: p.edgeRadius, style: p.edgeStyle }, { r: 0, style: 'flat' })
      : slab(plan, T, { r: Math.min(p.edgeRadius, .6), style: 'round' }, { r: p.edgeStyle === 'flat' ? 0 : p.frontChamfer, style: 'chamfer' });
    if (!ring && p.edgeStyle === 'round') warnings.push('Face na mesa: a borda frontal usa chanfro (arredondado exigiria suporte).');
    const guide:NfcGuide={shape:p.tagShape,width:cav.rotated?cs.h:cs.w,height:cav.rotated?cs.w:cs.h,corner:p.tagCorner+p.clearXY,radius:cs.w/2,x:cav.x,y:cav.y,margin:p.cavityMargin,bottom:cavBot,top:cavTop,valid:true};
    const cavCS = c.poly([nfcPoints(guide)]);
    body = c.own(body.subtract(c.extrude(cavCS, cavTop - cavBot, cavBot)));

    // ---------- Borda decorativa ----------
    let borderCS: CrossSection | null = null;
    if (border !== 'none') {
      const bi = Math.max(p.borderInset, (ring && p.edgeStyle !== 'flat' ? p.edgeRadius : p.frontChamfer) + .2);
      borderCS = c.own(c.offset(o.body, -bi).subtract(c.offset(o.body, -bi - p.borderWidth)));
      if (o.hole) borderCS = c.own(borderCS.subtract(c.circle(p.hole / 2 + .8, ...o.hole)));
      if (borderCS.area() < 1) borderCS = null;
    }
    const textMargin = border === 'none' ? p.textMargin : Math.max(p.textMargin, p.borderInset + p.borderWidth + .8);

    // ---------- Nome + ícone ----------
    const font = opentype.parse(fontBytes);
    const lines = name.split('/').map(s => s.trim()).filter(Boolean).slice(0, 2);
    if (!lines.length) throw Error('Digite o nome do pet.');
    const items = textItems(font, lines, p.textSpacing, p.effect === 'arch' ? p.arch : 0);
    if (p.icon !== 'none') {
      const tb = c.poly(items.flatMap(i => i.polys)).bounds(), ip = iconPolys(p.icon);
      const place = (size: number, x: number, y: number) => items.push({ polys: ip.map(q => q.map(([a, b]) => [x + a * size, y + b * size] as P2)), glyph: -1, icon: true });
      const firstMid = 5;   // meio da altura H da 1ª linha
      if (p.iconPosition === 'above') place(13, 0, tb.max[1] + 3 + 6.5);
      else {
        const s = 11, gap = 3, w2 = s * .95;
        if (p.iconPosition !== 'after') place(s, tb.min[0] - gap - w2 / 2, firstMid);
        if (p.iconPosition !== 'before') place(s, tb.max[0] + gap + w2 / 2, firstMid);
      }
    }
    // Símbolo NFC na frente com posição fixa: entra no bloco do nome, que encolhe para abrir espaço.
    const nfcWhere = p.nfcIcon === 'back' && !ring ? 'front' : p.nfcIcon;
    if (p.nfcIcon === 'back' && !ring) warnings.push('Símbolo NFC movido para a frente: no passante o verso fica coberto pela fita.');
    const nfcInBlock = nfcWhere === 'front' && p.nfcFrontPos !== 'auto';
    if (nfcInBlock) {
      const k = 10 / p.textMax, ip = nfcIconPolys(p.nfcIconSize).map(q => q.map(([x, y]) => [x * k, y * k] as P2));
      const all = ip.flat(), iw = Math.max(...all.map(q => q[0])) - Math.min(...all.map(q => q[0])), ih = p.nfcIconSize * k, tb = c.poly(items.flatMap(i => i.polys)).bounds(), gap = 3;
      const [ox, oy] = p.nfcFrontPos === 'above' ? [0, tb.max[1] + gap + ih / 2] : p.nfcFrontPos === 'below' ? [0, tb.min[1] - gap - ih / 2] : [tb.max[0] + gap + iw / 2, 5];
      items.push({ polys: ip.map(q => q.map(([x, y]) => [x + ox, y + oy] as P2)), glyph: -1, icon: true, nfc: true });
    }
    const flat = c.poly(items.flatMap(i => i.polys));
    let safe = c.offset(o.body, -textMargin);
    if (o.hole) safe = c.own(safe.subtract(c.circle(p.hole / 2 + p.ligament + .6, ...o.hole)));
    const safePolys = safe.toPolygons() as P2[][];
    let best = { s: 0, y: 0, rot: 0 };
    let rb = flat.bounds();
    const minScale = p.textMin / 10;
    // Formatos altos (militar): testa também o nome na vertical, lendo de baixo para cima; só troca se ganhar ≥ 12 %.
    const rotations = p.textOrientation === 'vertical' ? [90] : p.textOrientation === 'horizontal' ? [0] : h >= w * 1.15 ? [0, 90] : [0];
    for (const rot of rotations) {
      const cand = rot ? c.own(flat.rotate(rot)) : flat, cb = cand.bounds();
      const cw = cb.max[0] - cb.min[0], chh = cb.max[1] - cb.min[1];
      const cands: { s: number; y: number }[] = [];
      for (let y = -h / 2; y <= h / 2; y += .25) {
        let lo = 0, hi = p.textMax / 10;
        if (rectSlack(safePolys, rectAt(0, y, .02, .02)) < 0) continue;
        const fits = (scale: number) => rectSlack(safePolys, rectAt(0, y, cw * scale, chh * scale)) >= 0;
        if (fits(hi)) lo = hi;
        else {
          if (fits(minScale)) lo = minScale;
          else hi = minScale;
          for (let i = 0; i < 14; i++) {
            const mid = (lo + hi) / 2;
            if (fits(mid)) lo = mid;
            else hi = mid;
          }
        }
        cands.push({ s: lo, y });
      }
      // Entre as posições com ≥ 97 % da maior letra possível, fica a mais próxima do centro óptico (+ deslocamento manual).
      const top = Math.max(0, ...cands.map(k => k.s)), target = placed.yc + p.textOffset;
      const threshold = Math.max(top * .97, Math.min(top, minScale));
      const pick = cands.filter(k => k.s >= threshold).sort((a, b) => Math.abs(a.y - target) - Math.abs(b.y - target))[0] ?? { s: 0, y: 0 };
      if (rot === 0 || pick.s > best.s * 1.12 || (best.s < minScale && pick.s >= minScale)) { best = { ...pick, rot }; rb = cb; }
    }
    const textH = best.s * 10;
    if (best.s < minScale) {
      const shrink = p.textMin > petLimits.textMin[0] ? ' Na aba Nome, experimente “Reduzir para caber”.' : '';
      throw Error(`O nome “${name}” não cabe em ${cat.code} ${p.size} com letra de ${fmt(p.textMin, 1)} mm.${shrink} Você também pode usar “/” para dividir o nome ou escolher um formato maior.`);
    }
    const place = (s: CrossSection) => {
      let t = best.rot ? c.own(s.rotate(best.rot)) : s;
      t = c.own(c.own(c.own(t.translate([-(rb.min[0] + rb.max[0]) / 2, -(rb.min[1] + rb.max[1]) / 2])).scale(best.s)).translate([0, best.y]));
      return faceDown ? c.own(t.mirror([1, 0])) : t;
    };
    // Grupos de cor: texto inteiro, por letra (paleta) e ícone.
    const groups = new Map<string, { color: string; label: string; polys: P2[][] }>();
    for (const it of items) {
      const color = it.icon ? (p.iconColor === 'border' ? d.borderColor : d.textColor) : d.colorMode === 'glyph' ? d.glyphColors[it.glyph % d.glyphColors.length] : d.textColor;
      const key = it.nfc ? `nfc:${color}` : it.icon ? `icon:${color}` : color;
      if (!groups.has(key)) groups.set(key, { color, label: it.nfc ? 'NFC' : it.icon ? 'Ícone' : d.colorMode === 'glyph' ? `Nome · ${color.toUpperCase()}` : 'Nome', polys: [] });
      groups.get(key)!.polys.push(...it.polys);
    }
    const text = place(flat);
    if (c.own(text.subtract(faceDown ? c.own(safe.mirror([1, 0])) : safe)).area() > 1e-3) warnings.push('Revise o nome no fatiador: parte do texto toca a margem de segurança.');
    checks.push({ ok: true, label: `Nome “${lines.join(' / ')}” com letra de ${fmt(textH, 1)} mm${lines.length > 1 ? ', 2 linhas' : ''}${best.rot ? ', na vertical' : ''}${p.icon !== 'none' ? ', com ícone' : ''}${textH < 4 ? ' (pequena; confira a legibilidade)' : ''}` });

    // ---------- Regiões da face ----------
    const parts: { solid: Manifold; color: string; name: string }[] = [];
    const faceZ = ring ? T - tD : 0;
    const applyFace = (region: CrossSection, mode: 'flush' | 'raised' | 'engraved', color: string, label: string) => {
      if (region.isEmpty()) return;
      if (mode === 'raised') { parts.push({ solid: c.extrude(region, tD, T), color, name: label }); return; }
      const cut = c.own(c.extrude(region, tD + .01, ring ? faceZ : -.01).intersect(body));
      body = c.own(body.subtract(cut));
      if (mode === 'flush' && color.toLowerCase() !== d.baseColor.toLowerCase()) parts.push({ solid: c.own(c.extrude(region, tD, faceZ).intersect(cut)), color, name: label });
      else if (mode === 'flush') body = c.own(M.union([body, cut]));
    };
    if (borderCS) {
      const bRegion = c.own(borderCS.subtract(text));
      applyFace(faceDown ? c.own(bRegion.mirror([1, 0])) : bRegion, border === 'inlay' ? 'flush' : border === 'raised' ? 'raised' : 'engraved', d.borderColor, 'Borda');
      checks.push({ ok: true, label: `Borda ${border === 'inlay' ? 'embutida' : border === 'raised' ? 'em relevo' : 'gravada'} de ${fmt(p.borderWidth, 1)} mm` });
    }
    let occupied: CrossSection | null = null;   // pintor: grupos posteriores não duplicam volume
    for (const gp of groups.values()) {
      const region = place(c.poly(gp.polys)), free = occupied ? c.own(region.subtract(occupied)) : region;
      applyFace(free, textMode, gp.color, gp.label);
      occupied = occupied ? c.union([occupied, region]) : region;
    }
    // ---------- Símbolo NFC na frente (opcional; automático no passante, cujo verso fica coberto) ----------
    if (nfcInBlock) {
      const finalSize = p.nfcIconSize * best.s * 10 / p.textMax;
      checks.push({ ok: true, label: `Símbolo NFC na frente (${{ above: 'acima do nome', side: 'ao lado do nome', below: 'abaixo do nome' }[p.nfcFrontPos as 'above']}), ${fmt(finalSize, 1)} mm` });
      if (finalSize < 4.5) warnings.push(`Símbolo NFC com ${fmt(finalSize, 1)} mm: as ondas podem fundir; prefira o automático ou um nome menor.`);
    }
    if (nfcWhere === 'front' && !nfcInBlock) {
      const tb = text.bounds(), gap = 1.2;
      const free = c.own(safe.subtract(c.rect(tb.max[0] - tb.min[0] + 2 * gap, tb.max[1] - tb.min[1] + 2 * gap, (tb.min[0] + tb.max[0]) / 2 * (faceDown ? -1 : 1), (tb.min[1] + tb.max[1]) / 2)));
      const fp = free.toPolygons() as P2[][];
      let spot: { x: number; y: number; s: number; pos: string } | null = null;
      // Posição tem prioridade sobre tamanho: acima (menor) vence ao lado (maior) no modo automático.
      const order = ['above', 'side', 'below'] as const;
      const my = (tb.min[1] + tb.max[1]) / 2, right = faceDown ? -tb.min[0] : tb.max[0];
      for (const pos of order) {
        for (let s = p.nfcIconSize; s >= 5 - 1e-6 && !spot; s -= .5) {
          const iw = nfcIconWidth(s);
          const [ix, iy] = pos === 'above' ? [0, tb.max[1] + gap + s / 2] : pos === 'side' ? [right + gap + iw / 2, my] : [0, tb.min[1] - gap - s / 2];
          let pick: { x: number; y: number; d: number } | null = null;
          for (let y = iy - 2.5; y <= iy + 2.5; y += .25) for (let x = ix - 2.5; x <= ix + 2.5; x += .25) {
            const dd = Math.hypot(x - ix, y - iy);
            if (dd > 2.5 || (pick && dd >= pick.d)) continue;
            if (rectSlack(fp, rectAt(x, y, iw, s)) >= 0) pick = { x, y, d: dd };
          }
          if (pick) spot = { x: pick.x, y: pick.y, s, pos };
        }
        if (spot) break;
      }
      if (!spot) warnings.push('Símbolo NFC omitido: sem espaço livre acima, ao lado ou abaixo do nome. Escolha uma posição fixa (o nome diminui para abrir espaço).');
      else {
        let ic = c.poly(nfcIconPolys(spot.s).map(q => q.map(([x, y]) => [x + spot!.x, y + spot!.y] as P2)));
        if (faceDown) ic = c.own(ic.mirror([1, 0]));
        applyFace(ic, textMode, p.iconColor === 'border' ? d.borderColor : d.textColor, 'NFC');
        checks.push({ ok: true, label: `Símbolo NFC na frente (${{ above: 'acima do nome', side: 'ao lado do nome', below: 'abaixo do nome' }[spot.pos]}), ${fmt(spot.s, 1)} mm` });
      }
    }
    const colors = new Set([d.baseColor, ...parts.map(x => x.color)].map(x => x.toLowerCase()));
    if (colors.size > 4) warnings.push(`${colors.size} cores: acima das 4 posições do AMS Lite.`);

    // ---------- Verso: QR e símbolo NFC lado a lado (somente argola) ----------
    let qrInfo: PetReport['qr'] = null;
    if (p.qr && !ring) warnings.push('QR desativado no passante: o verso fica coberto pela fita.');
    const backIcon = ring && p.nfcIcon === 'back';
    if ((p.qr && ring) || backIcon) {
      let qAllowed = c.offset(o.body, -.6);
      if (o.hole) qAllowed = c.own(qAllowed.subtract(c.circle(p.hole / 2 + p.ligament, ...o.hole)));
      const qPolys = qAllowed.toPolygons() as P2[][];
      /** Procura y para um bloco w × h centrado em x = 0, perto do centro óptico. */
      const findY = (bw: number, bh: number) => {
        let bestY: number | null = null, bestScore = -Infinity;
        for (let y = -h / 2; y <= h / 2; y += .25) { const s = rectSlack(qPolys, rectAt(0, y, bw, bh)); if (s >= 0 && Math.min(s, .6) * 4 - Math.abs(y - placed.yc) * .3 > bestScore) { bestScore = Math.min(s, .6) * 4 - Math.abs(y - placed.yc) * .3; bestY = y; } }
        return bestY;
      };
      const qd = up(p.qrDepth), backCS: CrossSection[] = [];
      const qr = p.qr && ring ? (p.url ? qrMatrix(p.url, p.qrEcc) : (() => { throw Error('Informe a URL do perfil para gerar o QR (a mesma gravada no NFC).'); })()) : null;
      // Layout em coordenadas de leitura (verso visto de frente); espelhado em X ao gerar.
      type Lay = { m: number; qx: number; qy: number; ix: number; iy: number; is: number; mode: string };
      let lay: Lay | null = null;
      /** Melhor lugar livre para o símbolo fora do QR (zona livre + 0,6 mm), preferindo à direita e depois abaixo. */
      const iconSpot = (qx: number, qy: number, side: number) => {
        const free = c.own(qAllowed.subtract(c.rect(side + 1.2, side + 1.2, qx, qy))).toPolygons() as P2[][];
        // Tamanhos do maior para o menor; um símbolo colado ao QR vence um maior porém solto.
        const found: { ix: number; iy: number; is: number; mode: string; score: number; adjacent: boolean }[] = [];
        for (const is of [...new Set([p.nfcIconSize, 7, 6, 5].filter(v => v <= p.nfcIconSize))]) {
          const iw = nfcIconWidth(is), ideal: [number, number, number, string][] = [
            [qx + side / 2 + .6 + iw / 2, qy, 0, 'lado a lado'], [qx, qy - side / 2 - .6 - is / 2, 1, 'abaixo do QR'], [qx, qy + side / 2 + .6 + is / 2, 2, 'acima do QR'],
          ];
          let best: { x: number; y: number; score: number; dist: number; mode: string } | null = null;
          for (const [ix, iy, pen, mode] of ideal) for (let y = iy - 2.5; y <= iy + 2.5; y += .25) for (let x = ix - 2.5; x <= ix + 2.5; x += .25) {
            const dist = Math.hypot(x - ix, y - iy), score = dist + pen;
            if (dist > 2.5 || (best && score >= best.score)) continue;
            if (rectSlack(free, rectAt(x, y, iw, is)) >= 0) best = { x, y, score, dist, mode };
          }
          if (best) found.push({ ix: best.x, iy: best.y, is, mode: best.dist < 2.5 ? best.mode : 'no espaço livre', score: best.score, adjacent: best.dist < 2.5 });
        }
        return found.sort((a, b) => (a.score - a.is * .8) - (b.score - b.is * .8))[0] ?? null;
      };
      if (qr) {
        // Com o símbolo no verso, ele tem lugar garantido: o módulo do QR diminui (até o mínimo) para abrir espaço.
        let qrOnly: Lay | null = null;
        for (let m = p.qrModule; m >= p.qrMinModule - 1e-6 && !lay; m -= .05) {
          const side = (qr.n + 8) * m;
          const cands: { qx: number; qy: number; score: number }[] = [];
          for (const qx of backIcon ? [0, -(.6 + nfcIconWidth(Math.min(p.nfcIconSize, 6))) / 2, -2] : [0]) for (let y = -h / 2; y <= h / 2; y += .25) {
            const sl = rectSlack(qPolys, rectAt(qx, y, side, side));
            if (sl >= 0) cands.push({ qx, qy: y, score: Math.min(sl, .6) * 4 - Math.abs(y - placed.yc) * .3 - Math.abs(qx) * .2 });
          }
          if (!cands.length) continue;
          cands.sort((a, b) => b.score - a.score);
          const k0 = cands.find(q => q.qx === 0) ?? cands[0];
          qrOnly ??= { m, qx: k0.qx, qy: k0.qy, ix: NaN, iy: NaN, is: 0, mode: 'sem espaço ao lado do QR' };
          if (!backIcon) { lay = qrOnly; break; }
          let bestTotal = Infinity;
          for (const k of cands.filter((_, i) => i % 2 === 0).slice(0, 16)) {
            const spot = iconSpot(k.qx, k.qy, side);
            if (!spot) continue;
            const total = spot.score - spot.is * .8 - k.score;
            if (total < bestTotal) { bestTotal = total; lay = { m, qx: k.qx, qy: k.qy, ix: spot.ix, iy: spot.iy, is: spot.is, mode: spot.mode }; }
          }
        }
        lay ??= qrOnly;
        if (!lay) {
          warnings.push(`QR omitido: a versão ${qr.version} (${qr.n} módulos) não cabe com módulo ≥ ${fmt(p.qrMinModule, 1)} mm e zona livre de 4 módulos. Encurte a URL (domínio curto e ID em maiúsculas) ou use um formato maior.`);
          checks.push({ ok: false, label: 'QR não coube; mantido somente NFC' });
        } else {
          const lum = (hex: string) => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
          const inverted = lum(d.textColor) > lum(d.baseColor);   // cor do texto é a clara → pinta módulos claros + zona livre
          const rects: P2[][] = [], m = lay.m, half = qr.n / 2;
          for (let r = 0; r < qr.n; r++) for (let col = 0; col < qr.n; col++) {
            if (!qr.dark[r][col]) continue;
            // Espelhado em X: o verso é lido com a peça virada.
            const x0 = -(lay.qx + (col - half) * m), y0 = lay.qy + (half - r) * m;
            rects.push([[x0 - m, y0 - m], [x0, y0 - m], [x0, y0], [x0 - m, y0]]);
          }
          let qrCS = c.poly(rects);
          if (inverted) qrCS = c.own(c.rect((qr.n + 8) * m, (qr.n + 8) * m, -lay.qx, lay.qy).subtract(qrCS));
          const qrSolid = c.own(c.extrude(qrCS, qd, 0).intersect(body));
          body = c.own(body.subtract(qrSolid));
          parts.push({ solid: qrSolid, color: d.textColor, name: 'QR' });
          qrInfo = { version: qr.version, module: m, side: (qr.n + 8) * m, inverted };
          checks.push({ ok: true, label: `QR v${qr.version} (${qr.mode === 'Alphanumeric' ? 'alfanumérico' : 'byte'}), módulo ${fmt(m)} mm, ${fmt((qr.n + 8) * m, 1)} mm com zona livre${inverted ? ', polaridade invertida para manter módulos escuros' : ''}` });
          if (m < .8) warnings.push(`QR com módulo de ${fmt(m)} mm: teste a leitura antes de vender.`);
        }
      }
      if (backIcon) {
        let ix = lay?.ix ?? NaN, iy = lay?.iy ?? NaN, is = lay?.is ?? 0, mode = lay?.mode ?? 'sozinho';
        if (!lay || Number.isNaN(ix)) {
          // Sem QR (desligado, omitido ou sem espaço ao lado): símbolo sozinho, maior, no centro óptico.
          is = 0; mode = lay ? 'sem espaço ao lado do QR' : 'sozinho';
          if (!lay) for (let s = p.nfcIconSize; s >= 5 - 1e-6; s -= .5) { const y = findY(nfcIconWidth(s), s); if (y !== null) { is = s; ix = 0; iy = y; break; } }
        }
        if (is > 0) {
          backCS.push(c.poly(nfcIconPolys(is).map(q => q.map(([x, y]) => [-(x + ix), y + iy] as P2))));
          checks.push({ ok: true, label: `Símbolo NFC no verso (${mode}), ${fmt(is, 1)} mm` });
        } else warnings.push(`Símbolo NFC omitido no verso (${mode}). Escolha “Frente” para mostrá-lo junto ao nome.`);
      }
      for (const cs of backCS) {
        const engraved = p.textMode === 'engraved';
        const solid = c.own(c.extrude(cs, qd + (engraved ? .01 : 0), engraved ? -.01 : 0).intersect(body));
        body = c.own(body.subtract(solid));
        if (!engraved) parts.push({ solid, color: d.textColor, name: 'NFC' });
      }
    }
    if (p.url) {
      const bytes = ndefBytes(p.url);
      checks.push({ ok: bytes <= 144, label: `NDEF ≈ ${bytes} de 144 bytes (NTAG213)` });
      if (bytes > 144) warnings.push('A URL não cabe na memória do NTAG213.');
    }

    // ---------- Passante (vertical ou horizontal) ----------
    let total = T;
    if (!ring) {
      const horiz = p.strapDir === 'horizontal', dirLabel = horiz ? 'horizontal' : 'vertical';
      const Bc = p.strapW + p.strapClearSide, Ec = p.strapT + p.strapClearV, Wo = Bc + 2 * p.loopWall;
      const top = up(T + Ec), roof = up(top + p.bridgeT);
      const back = (m: Manifold) => horiz ? c.own(m.rotate([0, 0, -90])) : m;      // local → global
      const span = strapSpan(c, p, o.body, strapU0(p, placed.yc));
      if (span) {
        const { v0, v1, u } = span, len = v1 - v0, cv = (v0 + v1) / 2;
        const foot = c.roundRect(Wo, len, Math.min(2, len / 4), u, cv);
        const loop = c.own(c.extrude(foot, roof - T + .001, T - .001).subtract(c.extrude(c.rect(Bc, len + 2, u, cv), top - T + .001, T - .001)));
        body = c.own(M.union([body, back(loop)]));
        checks.push({ ok: true, label: `Passante ${dirLabel}: canal ${fmt(Bc, 1)} × ${fmt(top - T)} mm (fita ${fmt(p.strapW, 0)} × ${fmt(p.strapT, 1)} mm), ${fmt(len, 1)} mm de comprimento, ponte ${fmt(roof - top)} mm` });
      } else if (p.strapFit === 'rails') {
        // Fita mais larga que a tag: moldura com trilhos apoiados na mesa (laterais no vertical; acima/abaixo no horizontal).
        const local = strapLocal(c, p, o.body), lb = local.bounds(), along = lb.max[1] - lb.min[1];
        const u = strapU0(p, placed.yc), len = Math.max(12, Math.min(along * .6, 30)), cv = horiz ? cav.x : cav.y;
        const foot = c.roundRect(Wo, len, Math.min(2, len / 4), u, cv), channel = c.rect(Bc, len + 2, u, cv);
        // Placa frontal fora da tag (0..T) liga a tag aos trilhos; paredes (T..topo) e ponte (topo..teto) fecham o canal.
        const plate = c.extrude(c.own(foot.subtract(local)), T, 0);
        const walls = c.extrude(c.own(foot.subtract(channel)), top - T + .002, T - .001);
        const bridge = c.extrude(foot, roof - top + .001, top - .001);
        body = c.own(M.union([body, back(c.own(M.union([plate, walls, bridge])))]));
        checks.push({ ok: true, label: `Passante ${dirLabel} com trilhos: fita ${fmt(p.strapW, 0)} mm maior que a tag; moldura de ${fmt(Wo, 1)} × ${fmt(len, 1)} mm, canal ${fmt(Bc, 1)} × ${fmt(top - T)} mm` });
        warnings.push('Trilhos: a moldura fora da tag imprime direto da mesa e a ponte fecha o canal; confira no fatiador.');
      } else {
        const min = minimumEnvelope(api, p, w, h);
        throw Error(`A fita de ${fmt(p.strapW, 0)} mm não cabe atrás de ${cat.code} ${p.size} (${fmt(w, 1)} × ${fmt(h, 1)} mm) no sentido ${dirLabel}: o passante precisa de ${fmt(Wo, 1)} mm de largura útil por ≥ 8 mm.${min ? ` Envelope mínimo: ${fmt(min[0], 1)} × ${fmt(min[1], 1)} mm.` : ''} Use "Ampliar" ou "Trilhos".`);
      }
      total = roof;
      warnings.push(`Passante ${dirLabel}: imprimir com a face (nome) na mesa; o canal sai em ponte, sem suporte. Teste a passagem da fita antes do lote.`);
    }

    parts.unshift({ solid: body, color: d.baseColor, name: 'Corpo' });
    let solid = c.own(c.own(M.union(parts.map(x => x.solid))).simplify(1e-5));
    if (solid.status() !== 'NoError' || solid.isEmpty()) throw Error('A geometria não pôde ser fechada.');
    const shells = solid.decompose().map(c.own).filter(s => s.volume() > 1e-7);
    checks.push({ ok: shells.length === 1, label: shells.length === 1 ? 'Sólido fechado, peça única' : `${shells.length} partes soltas` });
    if (shells.length > 1) warnings.push(`${shells.length} partes desconectadas. Revise o modelo.`);
    const layer = layerOf(pauseZ);
    const pause = { firstOpenLayer: layerOf(cavBot) + 1, layer, z: pauseZ, cavityTop: cavTop, layerHeight: lh, firstLayerHeight: z0 };
    warnings.unshift(nfcLayerInstructions(pause));
    checks.push({ ok: true, label: `Primeira camada de cobertura: ${layer} (Z ${fmt(pauseZ)} mm). Altura de camada ${fmt(lh)} mm, primeira camada ${fmt(z0)} mm.` });

    const toMesh = (m: Manifold): MeshData => {
      const mesh = m.getMesh(), positions = new Float32Array(mesh.numVert * 3);
      for (let i = 0; i < mesh.numVert; i++) for (let j = 0; j < 3; j++) positions[i * 3 + j] = mesh.vertProperties[i * mesh.numProp + j];
      return { positions, indices: new Uint32Array(mesh.triVerts) };
    };
    const box = solid.boundingBox(), size = box.max.map((n, i) => n - box.min[i]) as [number, number, number];
    if (size[0] > d.bed || size[1] > d.bed) warnings.push('O modelo ultrapassa a mesa selecionada.');
    return {
      parts: parts.filter(x => !x.solid.isEmpty()).map(x => ({ ...toMesh(x.solid), color: x.color, name: x.name })),
      solid: toMesh(solid), size, volume: solid.volume(), triangles: solid.numTri(), components: shells.length, warnings,
      nfcGuide:guide,
      pet: {
        code: cat.code, label: cat.label, size: p.size, envelope: [o.size[0], o.size[1]], thickness: total, mount: p.mount, faceDown,
        cavity: { ...cav, top: cavTop, bottom: cavBot }, pause,
        text: { height: textH, y: best.y, value: lines.join(' / '), rotation: best.rot }, qr: qrInfo, checks,
      },
    };
  } finally { c.dispose(); }
}

/** Simplified current footprint for diagnosing an invalid design; never export this. */
export function petNfcPreview(api:ManifoldToplevel,input:PetDesign):BuildResult{
  const d=validatePetDesign(input),p=d.pet,c=new Ctx(api);
  try{
    const [w,h]=petEnvelope(p),placed=placeCavity(c,p,w,h),o=placed.outline,cs=cavitySize(p);
    const cav=placed.cavity??placed.attempted??{x:0,y:placed.yc,rotated:false};
    const area=o.hole?c.own(o.body.subtract(c.circle(p.hole/2,...o.hole))):o.body;
    const solid=c.extrude(area,p.thickness),mesh=solid.getMesh(),positions=new Float32Array(mesh.numVert*3);
    for(let i=0;i<mesh.numVert;i++)for(let j=0;j<3;j++)positions[i*3+j]=mesh.vertProperties[i*mesh.numProp+j];
    const data={positions,indices:new Uint32Array(mesh.triVerts)},b=solid.boundingBox();
    return {parts:[{...data,color:d.baseColor,name:'Envelope de referência'}],solid:data,size:b.max.map((n,i)=>n-b.min[i]) as [number,number,number],volume:solid.volume(),triangles:solid.numTri(),components:1,warnings:[],
      nfcGuide:{x:cav.x,y:cav.y,shape:p.tagShape,width:cav.rotated?cs.h:cs.w,height:cav.rotated?cs.w:cs.h,corner:p.tagCorner+p.clearXY,radius:cs.w/2,margin:p.cavityMargin,bottom:p.floor,top:p.floor+p.tagT+p.clearZ,valid:false}};
  }finally{c.dispose();}
}
