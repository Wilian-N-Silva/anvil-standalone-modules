export type NfcGuide={x:number;y:number;radius:number;shape?:'round'|'rect';width?:number;height?:number;corner?:number;margin:number;bottom:number;top:number;valid:boolean|null};
/** Counterclockwise footprint, reused by geometry and the visual guide. */
export function nfcPoints(g:Pick<NfcGuide,'x'|'y'|'radius'|'shape'|'width'|'height'|'corner'>,padding=0):[number,number][]{
  if(g.shape!=='rect')return Array.from({length:96},(_,i)=>[g.x+(g.radius+padding)*Math.cos(i*Math.PI/48),g.y+(g.radius+padding)*Math.sin(i*Math.PI/48)]);
  const w=g.width!+padding*2,h=g.height!+padding*2,r=Math.min(g.corner??0,g.width!/2,g.height!/2)+padding;
  if(r===0)return [[g.x-w/2,g.y-h/2],[g.x+w/2,g.y-h/2],[g.x+w/2,g.y+h/2],[g.x-w/2,g.y+h/2]];
  return [0,1,2,3].flatMap(k=>Array.from({length:25},(_,i)=>{
    const a=k*Math.PI/2+i*Math.PI/48,cx=(k===0||k===3?1:-1)*(w/2-r),cy=(k<2?1:-1)*(h/2-r);
    return [g.x+cx+r*Math.cos(a),g.y+cy+r*Math.sin(a)] as [number,number];
  }));
}
