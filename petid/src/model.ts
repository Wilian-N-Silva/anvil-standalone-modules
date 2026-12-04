/**
 * Rufmane Pet ID — parâmetros da linha de plaquinhas com NFC.
 * Referência: Rufmane_Pet_ID_Especificacao_Parametrica v0.1.
 * Todos os comprimentos em mm. Valores de engenharia são hipóteses de protótipo.
 */
export type PetShape = 'circle' | 'bone' | 'hexagon' | 'heart' | 'military' | 'cat';
export type PetSize = 'P' | 'M';

export const petCatalog: Record<PetShape, { code: string; label: string; w: number; h: number }> = {
  circle:   { code: 'PET-01', label: 'Circular',  w: 32, h: 32 },
  bone:     { code: 'PET-02', label: 'Osso',      w: 40, h: 28 },
  hexagon:  { code: 'PET-03', label: 'Hexagonal', w: 34, h: 32 },
  heart:    { code: 'PET-04', label: 'Coração',   w: 34, h: 32 },
  military: { code: 'PET-05', label: 'Militar',   w: 28, h: 40 },
  cat:      { code: 'PET-06', label: 'Felino',    w: 32, h: 34 },
};
export const petShapes = Object.keys(petCatalog) as PetShape[];

export interface PetParams {
  // Entradas públicas
  shape: PetShape; size: PetSize; qr: boolean; url: string; uppercase: boolean;
  /** ring = furo para argola; strap = passante nas costas (vertical ou horizontal). */
  mount: 'ring' | 'strap';
  /** Fita medida: largura (B) e espessura (E). */
  strapW: number; strapT: number;
  /** Sentido da fita: vertical (peitoral) ou horizontal (coleira). */
  strapDir: 'vertical' | 'horizontal';
  /** Quando a fita não cabe atrás da tag: ampliar a tag, criar trilhos laterais ou bloquear. */
  strapFit: 'grow' | 'rails' | 'block';
  /** Símbolo de aproximação NFC: frente (padrão), verso (ao lado do QR) ou nenhum. */
  nfcIcon: 'none' | 'back' | 'front'; nfcIconSize: number;
  /** Posição do símbolo na frente: auto tenta acima, ao lado e abaixo do nome. */
  nfcFrontPos: 'auto' | 'above' | 'side' | 'below';
  textOrientation: 'auto' | 'horizontal' | 'vertical';
  /** Envelope personalizado (0 = usar catálogo). Útil para revisão técnica. */
  customW: number; customH: number;
  // Entradas internas
  scaleP: number;
  thickness: number; edgeRadius: number;
  hole: number; ligament: number;
  tagCorner:number; tagShape: 'rect' | 'round'; tagW: number; tagH: number; tagT: number;
  clearXY: number; clearZ: number; floor: number; cover: number; cavityMargin: number;
  /** flush = embutido em 2ª cor; raised = relevo; engraved = gravado (rebaixo sem cor). */
  textMode: 'flush' | 'raised' | 'engraved';
  effect: 'straight' | 'arch'; arch: number;
  icon: 'none' | 'paw' | 'heart' | 'star' | 'bone'; iconPosition: 'before' | 'after' | 'both' | 'above'; iconColor: 'text' | 'border';
  border: 'none' | 'inlay' | 'raised' | 'groove'; borderWidth: number; borderInset: number;
  edgeStyle: 'round' | 'chamfer' | 'flat'; textOffset: number; textMax: number; textMin: number; textDepth: number; textMargin: number; textSpacing: number;
  qrModule: number; qrMinModule: number; qrDepth: number; qrEcc: 'L' | 'M' | 'Q';
  strapClearSide: number; strapClearV: number; loopWall: number; bridgeT: number; frontChamfer: number;
  firstLayer: number; layerHeight: number;
}

export const petDefaults: PetParams = {
  shape: 'circle', size: 'M', qr: false, url: '', uppercase: true,
  mount: 'ring', strapW: 15, strapT: 2, strapDir: 'vertical', strapFit: 'grow',
  nfcIcon: 'front', nfcIconSize: 7, nfcFrontPos: 'auto',
  textOrientation: 'auto',
  customW: 0, customH: 0,
  scaleP: .85,
  thickness: 3.6, edgeRadius: .8,
  hole: 4, ligament: 2.5,
  tagCorner:0, tagShape: 'rect', tagW: 20, tagH: 10, tagT: .5,
  clearXY: .25, clearZ: .2, floor: 1, cover: .8, cavityMargin: 2,
  effect: 'straight', arch: 40, icon: 'none', iconPosition: 'before', iconColor: 'text',
  border: 'none', borderWidth: 1, borderInset: 1.2, edgeStyle: 'round',
  textMode: 'flush', textOffset: 0, textMax: 5, textMin: 3, textDepth: .48, textMargin: 1.5, textSpacing: .2,
  qrModule: .8, qrMinModule: .8, qrDepth: .36, qrEcc: 'L',
  strapClearSide: .6, strapClearV: .5, loopWall: 2, bridgeT: 2, frontChamfer: .4,
  firstLayer: .2, layerHeight: .16,
};

export const petLimits = {
  nfcIconSize: [5, 14], customW: [0, 80], customH: [0, 80], scaleP: [.6, 1],
  thickness: [2.4, 6], edgeRadius: [0, 1.2],
  hole: [2.5, 8], ligament: [1.5, 5],
  tagCorner:[0,15], tagW: [8, 40], tagH: [5, 30], tagT: [.1, 2],
  clearXY: [0, 1], clearZ: [0, 1], floor: [.4, 3], cover: [.4, 3], cavityMargin: [1, 5],
  arch: [-150, 150], borderWidth: [.6, 3], borderInset: [.6, 4], textOffset: [-15, 15], textMax: [1.5, 12], textMin: [1.5, 10], textDepth: [.16, 1.2], textMargin: [.8, 4], textSpacing: [0, 2],
  qrModule: [.4, 1.5], qrMinModule: [.4, 1.5], qrDepth: [.16, 1],
  strapW: [6, 50], strapT: [.5, 6], strapClearSide: [0, 2], strapClearV: [0, 2], loopWall: [1.2, 4], bridgeT: [1.2, 4], frontChamfer: [0, 1],
  firstLayer: [.08, .4], layerHeight: [.04, .32],
} as const;

export function validatePet(input: unknown): PetParams {
  const p = { ...petDefaults, nfcIcon: 'none', ...(input && typeof input === 'object' ? input : {}) } as PetParams;
  if (!petShapes.includes(p.shape)) throw Error('Formato de Pet ID inválido.');
  if (!['P', 'M'].includes(p.size)) throw Error('Tamanho de Pet ID inválido.');
  if(p.tagShape==='rect'&&p.tagCorner>Math.min(p.tagW,p.tagH)/2)throw Error('Raio NFC maior que metade do menor lado.');
  if (!['rect', 'round'].includes(p.tagShape)) throw Error('Formato de inlay inválido.');
  const choices: Record<string, string[]> = {
    textOrientation: ['auto', 'horizontal', 'vertical'],
    nfcIcon: ['none', 'back', 'front'], nfcFrontPos: ['auto', 'above', 'side', 'below'], textMode: ['flush', 'raised', 'engraved'], effect: ['straight', 'arch'], icon: ['none', 'paw', 'heart', 'star', 'bone'],
    iconPosition: ['before', 'after', 'both', 'above'], iconColor: ['text', 'border'], border: ['none', 'inlay', 'raised', 'groove'], edgeStyle: ['round', 'chamfer', 'flat'],
  };
  for (const [k, vs] of Object.entries(choices)) if (!vs.includes(String(p[k as keyof PetParams]))) throw Error(`Opção inválida no Pet ID: ${k}.`);
  if (!['ring', 'strap'].includes(p.mount)) throw Error('Fixação do Pet ID inválida.');
  if (!['vertical', 'horizontal'].includes(p.strapDir)) throw Error('Sentido do passante inválido.');
  if (!['grow', 'rails', 'block'].includes(p.strapFit)) throw Error('Comportamento do passante inválido.');
  if (!['L', 'M', 'Q'].includes(p.qrEcc)) throw Error('Correção de erro do QR inválida.');
  for (const k of ['qr', 'uppercase'] as const) if (typeof p[k] !== 'boolean') throw Error('Opção de Pet ID inválida.');
  for (const [key, [min, max]] of Object.entries(petLimits)) {
    const v = p[key as keyof PetParams];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw Error(`Valor inválido no Pet ID: ${key}.`);
  }
  if (typeof p.url !== 'string' || p.url.length > 200) throw Error('URL do Pet ID inválida.');
  if (p.url && !/^https:\/\/[^\s]+$/i.test(p.url)) throw Error('Use uma URL HTTPS para o NFC/QR.');
  if (p.textMin > p.textMax) throw Error('Altura mínima do nome maior que a máxima.');
  return p;
}

export interface PetCheck { ok: boolean; label: string }
export interface PetReport {
  code: string; label: string; size: PetSize; envelope: [number, number]; thickness: number;
  mount: 'ring' | 'strap'; faceDown: boolean;
  cavity: { x: number; y: number; rotated: boolean; slack: number; top: number; bottom: number };
  pause: { firstOpenLayer: number; layer: number; z: number; cavityTop: number; layerHeight: number; firstLayerHeight: number };
  text: { height: number; y: number; value: string; rotation: number };
  qr: { version: number; module: number; side: number; inverted: boolean } | null;
  checks: PetCheck[];
}

export function nfcLayerInstructions(pause: PetReport['pause']) {
  return `A cavidade abre na camada ${pause.firstOpenLayer}. Pause após a camada ${pause.layer - 1} para inserir o NFC. A camada ${pause.layer} começa a cobrir o chip.`;
}

/** Projeto do Pet ID Studio (ferramenta irmã do Keychain Studio). */
export interface PetDesign {
  name: string; font: 'nunito' | 'montserrat' | 'script';
  baseColor: string; textColor: string; borderColor: string; colorMode: 'text' | 'glyph'; glyphColors: string[];
  batch: string; bed: number; pet: PetParams;
}
export const petDesignDefaults: PetDesign = { name: 'THOR', font: 'nunito', baseColor: '#E7E1DA', textColor: '#1C2020', borderColor: '#903B28', colorMode: 'text', glyphColors: ['#1C2020', '#903B28'], batch: '', bed: 180, pet: petDefaults };
export function validatePetDesign(input: unknown): PetDesign {
  if (!input || typeof input !== 'object') throw Error('Projeto inválido.');
  const d = { ...petDesignDefaults, ...input } as PetDesign;
  if (typeof d.name !== 'string' || d.name.length > 24 || /\n/.test(d.name)) throw Error('Use um nome de até 24 caracteres, em uma linha.');
  if (!['nunito', 'montserrat', 'script'].includes(d.font)) throw Error('Fonte inválida.');
  if (!['text', 'glyph'].includes(d.colorMode)) throw Error('Modo de cor inválido.');
  if (!Array.isArray(d.glyphColors) || d.glyphColors.length < 1 || d.glyphColors.length > 4) throw Error('Paleta por letra inválida.');
  for (const c of [d.baseColor, d.textColor, d.borderColor, ...d.glyphColors]) if (!/^#[\da-f]{6}$/i.test(c)) throw Error('Cor inválida.');
  if (typeof d.batch !== 'string' || d.batch.length > 6000) throw Error('Lista de nomes muito grande.');
  if (typeof d.bed !== 'number' || d.bed < 100 || d.bed > 500) throw Error('Mesa inválida.');
  d.pet = validatePet(d.pet);
  d.name = d.name.normalize('NFC');
  return d;
}
