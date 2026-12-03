type P=[number,number];
/** Trace the alpha boundary; no network, no guessed background removal. */
export function tracePng(data:Uint8Array|Uint8ClampedArray,width:number,height:number):string {
  if(width*height>16_000_000)throw Error('Use uma imagem de até 16 megapixels.');
  const factor=Math.max(1,Math.ceil(Math.max(width,height)/700));
  const w=Math.ceil(width/factor),h=Math.ceil(height/factor),mask=new Uint8Array(w*h);
  let count=0,transparent=0,r=0,g=0,b=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const at=(Math.min(height-1,y*factor)*width+Math.min(width-1,x*factor))*4;
    if(data[at+3]>=128){mask[y*w+x]=1;count++;r+=data[at];g+=data[at+1];b+=data[at+2];}else transparent++;
  }
  if(!count)throw Error('PNG sem áreas visíveis.');
  if(!transparent)throw Error('Use um PNG com fundo transparente ou importe um SVG.');
  const edges=new Map<number,number[]>(),key=(x:number,y:number)=>y*(w+1)+x;
  const add=(a:number,b:number)=>{const list=edges.get(a)||[];list.push(b);edges.set(a,list);};
  const on=(x:number,y:number)=>x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x]===1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(on(x,y)){
    if(!on(x,y-1))add(key(x,y),key(x+1,y));
    if(!on(x+1,y))add(key(x+1,y),key(x+1,y+1));
    if(!on(x,y+1))add(key(x+1,y+1),key(x,y+1));
    if(!on(x-1,y))add(key(x,y+1),key(x,y));
  }
  const simplify=(pts:P[],epsilon:number):P[]=>{
    if(pts.length<3)return pts;
    const a=pts[0],b=pts[pts.length-1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    let max=0,at=0;for(let i=1;i<pts.length-1;i++){const p=pts[i],d=len?Math.abs(dy*(p[0]-a[0])-dx*(p[1]-a[1]))/len:Math.hypot(p[0]-a[0],p[1]-a[1]);if(d>max){max=d;at=i;}}
    return max>epsilon?[...simplify(pts.slice(0,at+1),epsilon).slice(0,-1),...simplify(pts.slice(at),epsilon)]:[a,b];
  };
  const loops:P[][]=[];
  while(edges.size){
    const start=edges.keys().next().value!;let current=start;const loop:P[]=[];
    do{loop.push([current%(w+1),Math.floor(current/(w+1))]);const next=edges.get(current);if(!next?.length)break;const n=next.pop()!;if(!next.length)edges.delete(current);current=n;}while(current!==start&&loop.length<100000);
    if(loop.length<8)continue;
    const half=Math.floor(loop.length/2),simple=[...simplify(loop.slice(0,half+1),.6).slice(0,-1),...simplify([...loop.slice(half),loop[0]],.6).slice(0,-1)];
    if(simple.length>=3)loops.push(simple);
    if(loops.length>300)throw Error('A imagem possui muitos detalhes isolados. Use um logo mais simples.');
  }
  const color='#'+[r,g,b].map(n=>Math.round(n/count).toString(16).padStart(2,'0')).join('');
  const path=loops.map(l=>`M${l.map(p=>p.join(' ')).join('L')}Z`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><path fill="${color}" fill-rule="evenodd" d="${path}"/></svg>`;
}
export async function pngToSvg(file:File):Promise<string>{
  if(file.size>10_000_000)throw Error('Use um PNG de até 10 MB.');
  const bitmap=await createImageBitmap(file);
  try{if(bitmap.width*bitmap.height>16_000_000)throw Error('Use uma imagem de até 16 megapixels.');const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(bitmap,0,0);return tracePng(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);}finally{bitmap.close();}
}
