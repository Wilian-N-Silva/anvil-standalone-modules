import { nfcPoints } from '../../shared/nfc';
import { nfcLayout } from './nfc';
import opentype from 'opentype.js';
import { ShapePath } from 'three';
import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { validateDesign, type Design, type Vec2, type Polygons, type BuildResult, type MeshData } from './model';

/** Pure geometry boundary. All lengths are mm; Z is the print axis. */
export function buildDesign(api: ManifoldToplevel, input: Design, fontBytes: ArrayBuffer): BuildResult {
  const d=validateDesign(input), {CrossSection:CS,Manifold:M}=api;
  const owned=new Set<{delete():void}>();
  const own=<T extends {delete():void}>(v:T):T=>{owned.add(v);return v;};
  const empty=()=>own(CS.square([0,0]));
  const union=(rs:CrossSection[])=>rs.length?own(CS.union(rs)):empty();
  const poly=(ps:Polygons)=>ps.length?own(new CS(ps,'NonZero')):empty();
  const circle=(r:number,x=0,y=0)=>own(own(CS.circle(r,48)).translate([x,y]));
  const offset=(s:CrossSection,n:number)=>own(own(s.offset(n,'Round',2,48)).simplify(0.008));
  const hull=(rs:CrossSection[])=>own(CS.hull(rs));
  const extrude=(s:CrossSection,h:number,z=0)=>own(own(s.extrude(h)).translate([0,0,z]));
  type Region={s:CrossSection;color:string;name:string;height?:number};
  const regions:Region[]=[];
  const warnings:string[]=[];
  try {
    const direct=d.logoBody&&d.charmOnly&&d.charm==='svg';
    if(direct&&d.manufacturing==='kit')throw Error('O logo sem base requer o modo peça única. Ative uma base para criar encaixes.');
    if (!d.charmOnly) {
      if (!d.text.trim()) throw Error('Digite um nome ou ative o modo somente logo.');
      const font=opentype.parse(fontBytes), ref=font.charToGlyph('H').getBoundingBox();
      const scale=d.height/(ref.y2-ref.y1), em=font.unitsPerEm*scale;
      let glyphIndex=0;
      const lines=d.text.split('\n');
      for(let row=0;row<lines.length;row++) {
        const glyphs=font.stringToGlyphs(lines[row]);
        if(glyphs.some(g=>g.index===0)) throw Error('A fonte não possui todos os caracteres digitados. Tente outra fonte.');
        const widths=glyphs.map((g,i)=>(g.advanceWidth??font.unitsPerEm)*scale+(i<glyphs.length-1?d.spacing+font.getKerningValue(g,glyphs[i+1])*scale:0));
        const width=widths.reduce((a,b)=>a+b,0);
        let x=-width/2;
        for(let i=0;i<glyphs.length;i++) {
          const path=glyphs[i].getPath(0,0,em), shape=new ShapePath();
          for(const c of path.commands) {
            if(c.type==='M')shape.moveTo(c.x,-c.y);
            else if(c.type==='L')shape.lineTo(c.x,-c.y);
            else if(c.type==='Q')shape.quadraticCurveTo(c.x1,-c.y1,c.x,-c.y);
            else if(c.type==='C')shape.bezierCurveTo(c.x1,-c.y1,c.x2,-c.y2,c.x,-c.y);
            else shape.currentPath?.closePath();
          }
          const ps:Polygons=shape.subPaths.map(p=>p.getPoints(10).map(v=>[v.x,v.y]));
          if(ps.length) {
            const center=x+widths[i]/2, u=width?center/(width/2):0;
            const y=d.effect==='arch'?d.amplitude*(1-u*u):d.effect==='wave'?d.amplitude*Math.sin(u*Math.PI):0;
            const random=(Math.sin((i+1)*127.1+row*311.7)*43758.5453)%1;
            const s=own(poly(ps).translate([x,y-row*(d.height+d.lineGap)+random*d.baseline]));
            regions.push({s,color:d.colorMode==='glyph'?d.glyphColors[glyphIndex%d.glyphColors.length]:d.textColor,name:`Letra ${++glyphIndex}`});
          }
          x+=widths[i];
        }
      }
    }
    if(d.charm!=='none') {
      let charm:Region[]=[];
      if(d.charm==='svg') {
        if(!d.logo?.regions.length) throw Error('Importe um SVG para usar o logo personalizado.');
        const luminance=(hex:string)=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return .2126*c[0]+.7152*c[1]+.0722*c[2];};
        const tones=[...new Set(d.logo.regions.filter(r=>!d.whiteCutout||r.color.toLowerCase()!=='#ffffff').map(r=>r.color.toLowerCase()))].sort((a,b)=>luminance(a)-luminance(b));
        for(const [index,r] of d.logo.regions.entries()) {
          let s=r.polygons.length?own(new CS(r.polygons,r.fillRule??'NonZero')):empty();
          for(const clip of r.clips??[])s=own(s.intersect(union(clip.map(poly))));
          if(d.whiteCutout && r.color.toLowerCase()==='#ffffff') {
            charm=charm.map(p=>({...p,s:own(p.s.subtract(s))}));
          } else charm.push({s,color:d.svgColors?r.color:d.textColor,name:r.label||`Região SVG ${index+1}`,height:d.svgHeights[String(index)]??(!d.svgColors&&tones.length>1?d.relief*(.35+.65*tones.indexOf(r.color.toLowerCase())/(tones.length-1)):d.relief)});
        }
        // Painter order: later colors own overlapping areas, without double volumes.
        let covered=empty();
        for(let i=charm.length-1;i>=0;i--) {
          const original=charm[i].s;
          charm[i].s=own(original.subtract(covered));
          covered=union([covered,original]);
        }
      } else {
        const ps:Vec2[]=[];
        if(d.charm==='star')for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,r=i%2?0.43:1;ps.push([r*Math.cos(a),r*Math.sin(a)]);}
        else for(let i=0;i<96;i++){const a=i*Math.PI*2/96;ps.push([16*Math.sin(a)**3,13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a)]);}
        charm=[{s:poly([ps]),color:d.textColor,name:d.charm==='heart'?'Coração':'Estrela'}];
      }
      const all=union(charm.map(r=>r.s));
      if(all.isEmpty())throw Error('O SVG não contém regiões visíveis após os recortes.');
      const box=all.bounds(),k=d.charmSize/(box.max[1]-box.min[1]);
      const width=(box.max[0]-box.min[0])*k;
      const text=union(regions.map(r=>r.s)),tb=text.isEmpty()?{min:[0,0],max:[0,0]}:text.bounds();
      const cy=(tb.min[1]+tb.max[1])/2;
      const placements=d.charmOnly?[0]:d.charmPosition==='both'?[tb.min[0]-width/2-1,tb.max[0]+width/2+1]:[d.charmPosition==='before'?tb.min[0]-width/2-1:tb.max[0]+width/2+1];
      for(const px of placements)for(const r of charm) regions.push({...r,s:own(own(own(r.s.translate([-(box.min[0]+box.max[0])/2,-(box.min[1]+box.max[1])/2])).scale(k)).translate([px,cy]))});
    }
    if(!regions.length)throw Error('Adicione um nome ou um pingente.');
    let surface=union(regions.map(r=>r.s));
    const bounds=surface.bounds(),cx=(bounds.min[0]+bounds.max[0])/2,cy=(bounds.min[1]+bounds.max[1])/2;
    for(const r of regions)r.s=own(r.s.translate([-cx,-cy]));
    surface=union(regions.map(r=>r.s));
    const b=surface.bounds(),w=b.max[0]-b.min[0]+2*d.padding,h=b.max[1]-b.min[1]+2*d.padding;
    if(w>240||h>240)throw Error('Design maior que 240 mm. Reduza o nome, a altura ou o espaçamento.');
    let base:CrossSection;
    if(direct)base=surface;
    else if(d.base==='contour'||d.base==='bubble') {
      // Fill counters in the backing, keeping their negative space in the top lettering.
      const outlines=surface.toPolygons().filter(r=>r.reduce((sum,p,i)=>sum+p[0]*r[(i+1)%r.length][1]-r[(i+1)%r.length][0]*p[1],0)>0);
      base=offset(poly(outlines),d.padding);
      if(d.base==='bubble')base=offset(offset(base,d.padding),-d.padding);
      // Nearest-boundary bridges keep disconnected words, dots and logos on one backing.
      for(let iteration=0;iteration<100;iteration++) {
        const pieces=base.decompose().map(own);
        if(pieces.length<2)break;
        let best=Infinity,pair:[Vec2,Vec2]|null=null;
        const first=pieces[0].toPolygons().flat();
        for(const piece of pieces.slice(1))for(const a of first)for(const p of piece.toPolygons().flat()) {
          const ds=(a[0]-p[0])**2+(a[1]-p[1])**2;
          if(ds<best){best=ds;pair=[a,p];}
        }
        if(!pair)break;
        base=union([base,hull(pair.map(p=>circle(1.2,p[0],p[1])))]);
      }
    } else if(d.base==='circle')base=circle(Math.max(...surface.toPolygons().flat().map(p=>Math.hypot(...p)))+d.padding);
    else if(d.base==='square')base=offset(own(CS.square([Math.max(w,h)-2,Math.max(w,h)-2],true)),1);
    else if(d.base==='oval'){
      const factor=Math.max(1,...surface.toPolygons().flat().map(p=>Math.hypot(p[0]/(w/2-d.padding/2),p[1]/(h/2-d.padding/2))));
      base=own(circle(1).scale([w/2*factor,h/2*factor]));
    }
    else if(d.base==='capsule')base=hull([circle(Math.min(w,h)/2,-Math.max(0,w-h)/2,-Math.max(0,h-w)/2),circle(Math.min(w,h)/2,Math.max(0,w-h)/2,Math.max(0,h-w)/2)]);
    else if(d.base==='chamfer'){const c=Math.min(3,w/4,h/4);base=poly([[[-w/2+c,-h/2],[w/2-c,-h/2],[w/2,-h/2+c],[w/2,h/2-c],[w/2-c,h/2],[-w/2+c,h/2],[-w/2,h/2-c],[-w/2,-h/2+c]]]);}
    else base=offset(own(CS.square([w-2,h-2],true)),1);
    const bodyBeforeHolder=base;
    let hole=empty();
    if(d.holder!=='none') {
      const holder=d.holder==='auto'?(d.charmOnly?'top':'left'):d.holder;
      const bb=base.bounds(),r=d.hole/2+d.wall,t=d.holderPosition/100;
      const along=holder==='top'?0:1, outward=along===0?1:0;
      const position=bb.min[along]+(bb.max[along]-bb.min[along])*t;
      const crossings:number[]=[];
      for(const contour of base.toPolygons())for(let i=0;i<contour.length;i++){
        const a=contour[i],b=contour[(i+1)%contour.length];
        if(position<Math.min(a[along],b[along])-1e-7||position>Math.max(a[along],b[along])+1e-7)continue;
        const length=b[along]-a[along];
        if(Math.abs(length)<1e-9)crossings.push(a[outward],b[outward]);
        else crossings.push(a[outward]+(position-a[along])/length*(b[outward]-a[outward]));
      }
      const negative=holder==='left';
      const edge=crossings.length?(negative?Math.min(...crossings):Math.max(...crossings)):(negative?bb.min:bb.max)[outward];
      const center=edge+(negative?-1:1)*(r-d.holderInset);
      const x=along===0?position:center,y=along===0?center:position;
      const ring=d.holderStyle==='round'?circle(r,x,y):own(offset(own(CS.square([r*2-2,r*2-2],true)),1).translate([x,y]));
      let nearest:Vec2=[0,0],distance=Infinity;
      for(const contour of base.toPolygons())for(let i=0;i<contour.length;i++){
        const a=contour[i],b=contour[(i+1)%contour.length],dx=b[0]-a[0],dy=b[1]-a[1];
        const length=dx*dx+dy*dy,t=length?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/length)):0;
        const p:Vec2=[a[0]+t*dx,a[1]+t*dy],q=(p[0]-x)**2+(p[1]-y)**2;
        if(q<distance){distance=q;nearest=p;}
      }
      const bridge=hull([circle(d.wall,nearest[0],nearest[1]),circle(d.wall,x,y)]);
      base=union([base,ring,bridge]);hole=circle(d.hole/2,x,y);base=own(base.subtract(hole));
    }
    const solids:{solid:Manifold;color:string;name:string}[]=[];
    // Rounded top built from fine horizontal cross-sections, bounded to preserve wall thickness.
    const rounded=(s:CrossSection,height:number,z:number,radius:number)=>{
      const r=Math.min(radius,height*.4);
      if(r<0.01)return extrude(s,height,z);
      const slices:Manifold[]=[extrude(s,height-r,z)];
      for(let i=0;i<12;i++){
        const q=(i+.5)/12, inset=r*(1-Math.sqrt(1-q*q));
        slices.push(extrude(offset(s,-inset),r/12+.001,z+height-r+i*r/12-.001));
      }
      return own(M.union(slices));
    };
    const content=own(surface.subtract(hole));
    if(direct){
      const mount=own(base.subtract(surface));
      if(!mount.isEmpty())solids.push({solid:extrude(mount,d.thickness),color:d.holderColor??d.baseColor,name:'Argola'});
      for(const r of regions){
        const area=own(r.s.subtract(hole));
        if(!area.isEmpty())solids.push({solid:extrude(area,d.thickness+(r.height??d.relief)),color:r.color,name:r.name});
      }
    }
    let backing=rounded(base,d.thickness,0,d.radius);
    const flush=d.relief===0&&d.textMode!=='cut';
    // A flush color still needs a printable volume. In a kit the face and
    // the key share the chosen socket depth.
    const faceDepth=flush?(d.manufacturing==='kit'?d.socketDepth/2:.4):0;
    const faceBottom=d.thickness-faceDepth;
    if(d.manufacturing==='kit'&&(d.textMode!=='raised'||d.layer!=='none'||d.radius!==0))throw Error('O kit sem AMS requer relevo, nenhuma camada adicional e raio zero.');
    if(d.manufacturing==='kit'&&d.thickness-d.socketDepth<.6)throw Error('A base precisa manter pelo menos 0,6 mm abaixo dos encaixes.');
    if(!flush&&d.textMode!=='raised') {
      const depth=d.textMode==='cut'?d.thickness+1:Math.min(d.relief,d.thickness-.6);
      const cut=extrude(content,depth+0.1,d.textMode==='cut'?-.05:d.thickness-depth);
      backing=own(backing.subtract(cut));
    }
    if(!direct)solids.push({solid:backing,color:d.baseColor,name:'Base'});
    if(!direct&&(d.textMode==='raised'||flush)) {
      let z=faceBottom;
      if(!flush&&d.layer!=='none') {
        const bg=own(offset(surface,d.padding*.5).intersect(base));
        const region=d.layer==='outline'?own(bg.subtract(surface)):bg;
        solids.push({solid:extrude(region,.6,z),color:d.layerColor,name:d.layer==='outline'?'Contorno':'Fundo'});
        if(d.layer==='background')z+=.6;
      }
      let occupied=empty();
      for(let i=regions.length-1;i>=0;i--) {
        const r=regions[i],area=own(own(r.s.subtract(occupied)).subtract(hole));
        occupied=union([occupied,r.s]);
        if(area.isEmpty())continue;
        if(flush){
          if(r.color.toLowerCase()===d.baseColor.toLowerCase())continue;
          const face=own(extrude(area,faceDepth,z).intersect(backing));
          if(face.isEmpty())continue;
          const recess=d.manufacturing==='kit'?extrude(offset(area,d.clearance),faceDepth+.01,z):face;
          solids.push({solid:face,color:r.color,name:r.name});
          // Use the original backing for clipping adjacent colored faces.
          solids[0].solid=own(solids[0].solid.subtract(recess));
        }else if(r.height===0){
          const face=own(extrude(area,.4,d.thickness-.4).intersect(backing));
          solids.push({solid:face,color:r.color,name:r.name});
          solids[0].solid=own(solids[0].solid.subtract(face));
        }else solids.push({solid:rounded(area,r.height??d.relief,z,Math.min(d.radius,.2)),color:r.color,name:r.name});
      }
      backing=solids[0].solid;
    }
    const kitPieces:{solid:Manifold;color:string;name:string;connector:boolean}[]=[];
    if(d.manufacturing==='kit') {
      // Each visible island is a separate insert. Its recessed outline acts
      // as an orientation key, with radial clearance and a bottom gap.
      const sockets:Manifold[]=[];
      const supportParts=solids.slice(1).filter(p=>p.color.toLowerCase()===d.baseColor.toLowerCase());
      if(supportParts.length)backing=own(M.union([backing,...supportParts.map(p=>p.solid)]));
      const colors=[...new Set(solids.slice(1).filter(p=>p.color.toLowerCase()!==d.baseColor.toLowerCase()).map(p=>p.color.toLowerCase()))];
      const grouped=colors.map(color=>({color,solid:own(own(M.union(solids.slice(1).filter(p=>p.color.toLowerCase()===color).map(p=>p.solid))).simplify(.00001))}));
      for(const part of grouped)for(const piece of part.solid.decompose().map(own)) {
        if(piece.volume()<1e-7)continue; // zero-volume numerical shells are not printable islands
        const footprint=own(piece.slice(faceBottom+.001));
        const key=d.kitShoulder?own(offset(footprint,-.3).intersect(offset(base,-d.clearance))):footprint;
        const connector=!key.isEmpty()&&key.area()>=.6;
        let insert=piece;
        if(connector){
          sockets.push(extrude(offset(key,d.clearance),d.socketDepth+.01,d.thickness-d.socketDepth));
          // Without a shoulder, the socket floor sets the seated letter height.
          const engagement = d.socketDepth - (d.kitShoulder ? 0.1 : 0);
          insert=own(M.union([piece,extrude(key,engagement-faceDepth+.01,d.thickness-engagement)]));
        }
        kitPieces.push({solid:insert,color:part.color,name:`Inserto ${kitPieces.length+1}`,connector});
      }
      const socketBase=sockets.length?own(backing.subtract(own(M.union(sockets)))):backing;
      solids.length=0;solids.push({solid:socketBase,color:d.baseColor,name:'Base com encaixes'},...kitPieces);
      kitPieces.unshift({solid:socketBase,color:d.baseColor,name:'Base com encaixes',connector:false});
      const tiny=kitPieces.slice(1).filter(p=>!p.connector).length;
      warnings.push(`Kit sem AMS: ${kitPieces.length} peças. Folga lateral de ${d.clearance} mm; teste o encaixe antes da produção.`);
      if(tiny)warnings.push(`${tiny} detalhes pequenos sem encaixe: montar com cola. Amplie o logo para facilitar a impressão.`);
    }
    if(!direct&&d.holderColor&&d.holder!=='none'){
      if(d.manufacturing==='kit')warnings.push('No kit sem AMS, a argola faz parte da base e usa a cor da base.');
      else {
        const mount=extrude(own(base.subtract(bodyBeforeHolder)),d.thickness);
        const colored=own(solids[0].solid.intersect(mount));
        solids[0].solid=own(solids[0].solid.subtract(colored));
        if(!colored.isEmpty())solids.push({solid:colored,color:d.holderColor,name:'Argola'});
      }
    }
    let nfc:BuildResult['nfc'];
    if(d.nfcEnabled){
      if(d.manufacturing==='kit')throw Error('A cavidade NFC requer o modo peça única; os encaixes do kit ocupam o interior da base.');
      const lh=d.nfcLayerHeight, first=d.nfcFirstLayer;
      const {bottom,top,firstOpenLayer,firstCoverLayer}=nfcLayout(d);
      // Test the complete protective envelope against the actual assembled solid,
      // including SVG holes, engravings and varying region heights.
      const footprint=poly([nfcPoints(nfcLayout(d))]);
      const envelope=extrude(offset(footprint,1.2),top+.6);
      const assembled=own(M.union(solids.map(p=>p.solid)));
      const outer=offset(footprint,1.2);
      const lateral=own(outer.subtract(own(assembled.project()))).area()>.001;
      if(lateral)throw Error(`NFC fora do contorno ou sobre um recorte: o contorno externo da referência precisa ficar inteiramente dentro da peça. São necessários ${d.nfcShape==='round'?(d.nfcDiameter+2.8).toFixed(1):`${(d.nfcWidth+2.8).toFixed(1)} × ${(d.nfcHeight+2.8).toFixed(1)}`} mm livres, incluindo a parede. Use Vista superior e ajuste X/Y, reduza o diâmetro do chip ou amplie o logo/base.`);
      if(own(envelope.subtract(assembled)).volume()>.001)throw Error(`NFC sem espessura suficiente nesta região: precisa de pelo menos ${(top+.6).toFixed(2)} mm contínuos desde a mesa, incluindo fundo e cobertura de 0,6 mm. Aumente a espessura mínima da peça, reduza a espessura do chip/fundo ou mova o NFC para uma região mais espessa. Rebaixos e vazados também reduzem o espaço disponível.`);
      const cavity=extrude(footprint,top-bottom,bottom);
      for(const part of solids)part.solid=own(part.solid.subtract(cavity));
      const instructions=`NFC: a cavidade abre na camada ${firstOpenLayer} e começa a fechar na camada ${firstCoverLayer}. Pause após a camada ${firstCoverLayer-1}, antes da ${firstCoverLayer}, para inserir o chip. Fundo Z ${bottom.toFixed(2)} mm; teto Z ${top.toFixed(2)} mm. Cálculo para primeira camada ${first} mm e demais ${lh} mm. Configure a pausa manualmente no fatiador; use camadas fixas e não redimensione o modelo.`;
      nfc={firstOpenLayer,firstCoverLayer,bottom,top,instructions};warnings.unshift(instructions);
    }
    let solid=own(own(M.union(solids.map(p=>p.solid))).simplify(0.00001));
    if(solid.status()!=='NoError'||solid.isEmpty())throw Error('A geometria não pôde ser fechada. Ajuste o desenho.');
    const shells=solid.decompose().map(own),components=shells.filter(p=>Math.abs(p.volume())>1e-7);
    if(components.length!==shells.length)solid=own(M.compose(components));
    const disconnected=components.filter(p=>p.volume()>1e-7).length;

    if(disconnected>1&&d.manufacturing!=='kit')warnings.push(`${disconnected} partes desconectadas. Ajuste o corte ou a base antes de imprimir.`);
    if(d.textMode==='cut')warnings.push('Corte vazado pode soltar os centros de letras como A, B e O. Confira as ilhas no fatiador.');
    if(d.radius>0)warnings.push('Arredondamento aproximado por 12 faixas; verifique a resolução no fatiador.');
    const box=solid.boundingBox(),size=box.max.map((n,i)=>n-box.min[i]) as [number,number,number];
    if(size[0]>d.bed||size[1]>d.bed)warnings.push('O modelo ultrapassa a mesa selecionada.');
    const toMesh=(m:Manifold):MeshData=>{const mesh=m.getMesh();const positions=new Float32Array(mesh.numVert*3);for(let i=0;i<mesh.numVert;i++)for(let j=0;j<3;j++)positions[i*3+j]=mesh.vertProperties[i*mesh.numProp+j];return{positions,indices:new Uint32Array(mesh.triVerts)};};
    const kit=d.manufacturing==='kit'?{pieces:kitPieces.map((p,i)=>{
      // Decorative faces down: inserts print flat, keys grow upwards without supports.
      let printable=i?own(p.solid.rotate([180,0,0])):p.solid;
      const b=printable.boundingBox();printable=own(printable.translate([-b.min[0],-b.min[1],-b.min[2]]));
      return {...toMesh(printable),name:p.name,color:p.color,connector:p.connector};
    }),clearance:d.clearance,depth:d.socketDepth,shoulder:d.kitShoulder}:undefined;
    return {parts:solids.filter(p=>!p.solid.isEmpty()).map(p=>({...toMesh(p.solid),color:p.color,name:p.name})),solid:toMesh(solid),size,volume:solid.volume(),triangles:solid.numTri(),components:disconnected,warnings,kit,nfc};
  } finally {for(const item of [...owned].reverse())item.delete();}
}
