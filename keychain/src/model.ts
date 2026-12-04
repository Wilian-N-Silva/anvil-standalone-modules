import type { NfcGuide } from '../../shared/nfc';
export type Vec2 = [number, number];
export type Polygons = Vec2[][];
export type SvgRegion = { label?: string; polygons: Polygons; color: string; clips?: Polygons[][]; fillRule?: 'EvenOdd' | 'NonZero' };
export type Logo = { name: string; source: string; regions: SvgRegion[] };
export interface Design {
  text: string; font: 'nunito' | 'montserrat' | 'script'; height: number; spacing: number;
  effect: 'straight' | 'arch' | 'wave'; amplitude: number; baseline: number; lineGap: number;
  base: 'contour' | 'bubble' | 'capsule' | 'rectangle' | 'oval' | 'chamfer' | 'circle' | 'square';
  padding: number; thickness: number; relief: number; radius: number;
  textMode: 'raised' | 'engraved' | 'cut'; layer: 'none' | 'background' | 'outline';
  holder: 'auto' | 'left' | 'top' | 'right' | 'none'; holderStyle: 'round' | 'tab'; holderPosition: number; holderInset: number;
  hole: number; wall: number; baseColor: string; textColor: string; layerColor: string;
  colorMode: 'text' | 'glyph'; glyphColors: string[];
  charm: 'none' | 'heart' | 'star' | 'svg'; charmSize: number; charmPosition: 'before' | 'after' | 'both';
  charmOnly: boolean; logo: Logo | null; svgColors: boolean; whiteCutout: boolean;
  logoBody: boolean; svgHeights: Record<string, number>;
  bed: number; batch: string;
  manufacturing: 'fused' | 'kit'; clearance: number; socketDepth: number;
  holderColor: string | null;
  nfcShape:'round'|'rect'; nfcWidth:number; nfcHeight:number; nfcCorner:number;
  nfcEnabled: boolean; nfcDiameter: number; nfcThickness: number; nfcFloor: number;
  nfcX: number; nfcY: number; nfcLayerHeight: number; nfcFirstLayer: number;
  kitShoulder: boolean;
}
export const defaults: Design = {
  text: 'ANVIL', font: 'nunito', height: 18, spacing: 0.3, effect: 'straight', amplitude: 5,
  baseline: 0, lineGap: 3, base: 'contour', padding: 2.4, thickness: 2.4, relief: 1,
  radius: 0, textMode: 'raised', layer: 'none', holder: 'auto', holderStyle: 'round', holderPosition: 50, holderInset: 1.5,
  hole: 5, wall: 2.6, baseColor: '#903B28', textColor: '#E7E1DA', layerColor: '#1C2020',
  colorMode: 'text', glyphColors: ['#E7E1DA', '#903B28', '#1C2020'],
  charm: 'none', charmSize: 18, charmPosition: 'after', charmOnly: false, logo: null,
  logoBody: false, svgHeights: {}, svgColors: false, whiteCutout: true, bed: 256, batch: '',
  manufacturing:'fused',clearance:.2,socketDepth:.8,
  holderColor:null, nfcShape:'round', nfcWidth:20, nfcHeight:10, nfcCorner:0, nfcEnabled:false, nfcDiameter:25, nfcThickness:.8, nfcFloor:.8,
  nfcX:0, nfcY:0, nfcLayerHeight:.2, nfcFirstLayer:.2,
  kitShoulder:true,
};
export type MeshData = { positions: Float32Array; indices: Uint32Array };
export type Part = MeshData & { name: string; color: string };
export interface BuildResult {
  parts: Part[]; solid: MeshData; size: [number, number, number]; volume: number;
  triangles: number; components: number; warnings: string[];
  nfcGuide?:NfcGuide;
  nfc?: { firstOpenLayer: number; firstCoverLayer: number; bottom: number; top: number; instructions: string };
  kit?: { pieces: (Part & { connector: boolean })[]; clearance: number; depth: number; shoulder: boolean };
}
export const limits = {
  height: [10,28], spacing: [0,3], amplitude: [-12,12], baseline: [0,3], lineGap:[0,10],
  padding:[0,5], thickness:[1.6,4], relief:[0,3], radius:[0,0.8], holderPosition:[0,100], holderInset:[0,10],
  hole:[3,10], wall:[2.4,5], charmSize:[8,80], bed:[100,500],
  nfcWidth:[5,60], nfcHeight:[5,60], nfcCorner:[0,30],
  nfcDiameter:[8,40], nfcThickness:[.1,2], nfcFloor:[.6,2], nfcX:[-100,100], nfcY:[-100,100], nfcLayerHeight:[.08,.32], nfcFirstLayer:[.08,.4],
  clearance:[.1,.4],socketDepth:[.6,1.2],
} as const;
export function validateDesign(input: unknown): Design {
  if (!input || typeof input !== 'object') throw Error('Projeto inválido.');
  const d = { ...defaults, ...input } as Design;
  if(!['fused','kit'].includes(d.manufacturing))throw Error('Modo de impressão inválido.');
  if(typeof d.kitShoulder!=='boolean')throw Error('Opção de degrau inválida.');
  for (const [key,[min,max]] of Object.entries(limits)) {
    const value = d[key as keyof Design];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw Error(`Valor inválido: ${key}.`);
  }
  if(d.nfcShape==='rect'&&d.nfcCorner>Math.min(d.nfcWidth,d.nfcHeight)/2)throw Error('Raio NFC maior que metade do menor lado.');
  const choices = { nfcShape:['round','rect'], font:['nunito','montserrat','script'], effect:['straight','arch','wave'], base:['contour','bubble','capsule','rectangle','oval','chamfer','circle','square'], textMode:['raised','engraved','cut'], layer:['none','background','outline'], holder:['auto','left','top','right','none'], holderStyle:['round','tab'], colorMode:['text','glyph'], charm:['none','heart','star','svg'], charmPosition:['before','after','both'] };
  for (const [key,values] of Object.entries(choices)) if (!values.includes(String(d[key as keyof Design]))) throw Error(`Opção inválida: ${key}.`);
  if (typeof d.text !== 'string' || d.text.length > 100 || d.text.split('\n').length > 2) throw Error('Use até 100 caracteres em uma ou duas linhas.');
  if (typeof d.batch !== 'string' || d.batch.length > 3000) throw Error('Lista de nomes muito grande.');
  for (const key of ['svgColors','whiteCutout','charmOnly','logoBody','nfcEnabled'] as const) if (typeof d[key] !== 'boolean') throw Error('Opção de projeto inválida.');
  if(d.holderColor!==null && (typeof d.holderColor!=='string'||!/^#[\da-f]{6}$/i.test(d.holderColor)))throw Error('Cor da argola inválida.');
  if (!Array.isArray(d.glyphColors) || d.glyphColors.length < 1 || d.glyphColors.length > 8) throw Error('Paleta inválida.');
  for (const c of [d.baseColor,d.textColor,d.layerColor,...d.glyphColors]) if (!/^#[\da-f]{6}$/i.test(c)) throw Error('Cor inválida.');
  if (d.logo && (typeof d.logo.source !== 'string' || new TextEncoder().encode(d.logo.source).length > 500000 || typeof d.logo.name !== 'string')) throw Error('SVG inválido.');
  if (!d.svgHeights || typeof d.svgHeights !== 'object' || Array.isArray(d.svgHeights) || Object.entries(d.svgHeights).some(([key,value])=>!/^\d{1,4}$/.test(key)||typeof value!=='number'||!Number.isFinite(value)||value<0||value>6)) throw Error('Alturas SVG inválidas.');
  d.text = d.text.normalize('NFC');
  return d;
}
