import type { Design } from './model';
/** Layer boundaries shared by the printable cavity and its visual guide. */
export function nfcLayout(d:Design){
  const layerAt=(z:number)=>Math.max(1,Math.ceil((z-d.nfcFirstLayer)/d.nfcLayerHeight-1e-7)+1);
  const up=(z:number)=>d.nfcFirstLayer+(layerAt(z)-1)*d.nfcLayerHeight;
  const bottom=up(d.nfcFloor),top=up(bottom+d.nfcThickness+.2);
  return {shape:d.nfcShape,width:d.nfcWidth+.4,height:d.nfcHeight+.4,corner:d.nfcCorner+.2,x:d.nfcX,y:d.nfcY,radius:d.nfcDiameter/2+.2,margin:1.2,bottom,top,
    firstOpenLayer:layerAt(bottom)+1,firstCoverLayer:layerAt(top)+1};
}
