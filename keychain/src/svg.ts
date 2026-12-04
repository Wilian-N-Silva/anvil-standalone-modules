import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { Color } from 'three';
import type { Logo, Polygons, SvgRegion } from './model';
import type { Shape } from 'three';

function shapePolygons(shape: Shape): Polygons {
  return [shape.getPoints(16), ...shape.holes.map(h=>h.getPoints(16))].map((ring,index)=>{
    const points: Polygons[number]=ring.map(p=>[p.x,-p.y]);
    const area=points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0);
    if((area>0)!==(index===0))points.reverse();
    return points;
  });
}

export function parseLogo(source: string, name: string): Logo {
  if (new TextEncoder().encode(source).length > 500000) throw Error('O SVG deve ter no máximo 500 KB.');
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') throw Error('Arquivo SVG inválido.');
  if (doc.querySelector('script,foreignObject,iframe,object,embed,image,use,mask,filter,pattern,linearGradient,radialGradient')) throw Error('Use um SVG vetorial sem imagens, máscaras, filtros ou gradientes. Converta os efeitos em curvas.');
  if (doc.querySelector('text')) throw Error('Converta o texto do SVG em curvas antes de importar.');
  const withoutLocalClips=source.replace(/clip-path\s*=\s*(["'])url\(#[\w.-]+\)\1/g,'');
  if (/url\s*\(|@import|javascript:|<!DOCTYPE|<!ENTITY/i.test(withoutLocalClips)) throw Error('O SVG não pode conter referências externas.');
  for (const node of doc.querySelectorAll('*')) for (const a of node.attributes) if (/^on|href$/i.test(a.name)) throw Error('Referência ou evento não permitido no SVG.');
  if (doc.querySelectorAll('path,circle,ellipse,rect,polygon,polyline,line').length > 300) throw Error('Simplifique o SVG para até 300 formas.');
  const data = new SVGLoader().parse(source);
  const regions: SvgRegion[] = [];
  let points = 0;
  for (const path of data.paths) {
    const clips: Polygons[][]=[];
    for(let node=path.userData?.node as Element|null;node;node=node.parentElement){
      const reference=node.getAttribute('clip-path');if(!reference)continue;
      const id=/^url\(#([\w.-]+)\)$/.exec(reference)?.[1];
      const clip=id?doc.getElementById(id):null;
      if(!clip||clip.localName!=='clipPath')throw Error('Recorte SVG inválido.');
      if(clip.getAttribute('clipPathUnits')==='objectBoundingBox')throw Error('Converta o recorte SVG para coordenadas userSpaceOnUse.');
      if(clip.querySelector('[clip-path]'))throw Error('Recortes aninhados precisam ser convertidos em curvas.');
      // Clip paths inherit the coordinate system of the referencing element.
      let markup=`<g${clip.hasAttribute('transform')?` transform="${clip.getAttribute('transform')}"`:''}>${clip.innerHTML}</g>`;
      for(let ancestor:Element|null=node;ancestor;ancestor=ancestor.parentElement)if(ancestor.hasAttribute('transform'))markup=`<g transform="${ancestor.getAttribute('transform')}">${markup}</g>`;
      const clipped=new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`);
      const areas:Polygons[]=clipped.paths.flatMap(p=>SVGLoader.createShapes(p).map(shapePolygons));
      if(!areas.length)throw Error('Recorte SVG vazio.');
      points+=areas.flat(2).length;
      clips.push(areas);
    }
    const node=path.userData?.node as Element|undefined;
    const label=node?.getAttribute('id') || `Região ${regions.length+1}`;
    const style = path.userData?.style;
    if (Number(style?.opacity ?? 1) === 0 || style?.visibility === 'hidden' || style?.display === 'none') continue;
    if (style?.fill !== 'none' && Number(style?.fillOpacity ?? 1) > 0) {
      // Let the polygon kernel evaluate the original fill rule. Classifying
      // subpaths by bounding-box scanlines can misidentify concave PNG holes.
      const polygons:Polygons=path.subPaths.map(p=>p.getPoints(16).map(v=>[v.x,-v.y]));
      points += polygons.reduce((n,r)=>n+r.length,0);
      regions.push({label,polygons, color:'#'+path.color.getHexString(),clips,fillRule:style?.fillRule==='evenodd'?'EvenOdd':'NonZero'});
    }
    if (style?.stroke && style.stroke !== 'none' && Number(style.strokeOpacity ?? 1) > 0) {
      for (const sub of path.subPaths) {
        const geometry = SVGLoader.pointsToStroke(sub.getPoints(16),style,8,0.001);
        if (!geometry) continue;
        const pos = geometry.getAttribute('position');
        const polygons: Polygons=[];
        for(let i=0;i<pos.count;i+=3) polygons.push([0,1,2].map(j=>[pos.getX(i+j),-pos.getY(i+j)]));
        points += pos.count;
        regions.push({label,polygons,color:'#'+new Color(style.stroke).getHexString(),clips});
        geometry.dispose();
      }
    }
    if (points > 24000) throw Error('SVG muito complexo: simplifique para até 24.000 pontos.');
  }
  if (!regions.length) throw Error('Nenhuma forma imprimível encontrada no SVG.');
  return {name: name.slice(0,120),source,regions};
}
