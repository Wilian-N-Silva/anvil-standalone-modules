import { beforeAll,describe,it,expect } from 'vitest';
import { readFileSync, mkdirSync, writeFileSync,existsSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { PNG } from 'pngjs';
import { tracePng } from '../keychain/src/raster';
import { unzipSync,strFromU8 } from 'fflate';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { Box3,Mesh } from 'three';
import Module,{type ManifoldToplevel} from 'manifold-3d';
import { buildDesign } from '../keychain/src/geometry';
import { defaults,type MeshData } from '../keychain/src/model';
import { parseLogo } from '../keychain/src/svg';
import { stl,threeMF,kitZip,projectFile,readProject } from '../shared/export';
let api:ManifoldToplevel;
const font=readFileSync('node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff');
const bytes=font.buffer.slice(font.byteOffset,font.byteOffset+font.byteLength) as ArrayBuffer;
beforeAll(async()=>{api=await Module();api.setup();const dom=new JSDOM();Object.assign(globalThis,{DOMParser:dom.window.DOMParser,document:dom.window.document});});
function closed(mesh:MeshData){
  const edges=new Map<string,number>();
  for(let i=0;i<mesh.indices.length;i+=3)for(let j=0;j<3;j++){const a=mesh.indices[i+j],b=mesh.indices[i+(j+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(':');edges.set(key,(edges.get(key)||0)+1);}
  expect([...edges.values()].every(n=>n===2)).toBe(true);
  expect([...mesh.positions].every(Number.isFinite)).toBe(true);
}
describe('printable geometry',()=>{
  it.each([false,true])('colors the holder without changing volume (direct %s)',logoBody=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="40" height="40" fill="#111111"/></svg>','square.svg');
    const d={...defaults,charm:'svg' as const,charmOnly:true,logo,logoBody,svgColors:true,whiteCutout:false,charmSize:40};
    const plain=buildDesign(api,d,bytes),colored=buildDesign(api,{...d,holderColor:'#123456'},bytes);
    expect(colored.volume).toBeCloseTo(plain.volume,4);expect(colored.components).toBe(1);closed(colored.solid);
    expect(colored.parts.find(p=>p.name==='Argola')?.color).toBe('#123456');
    expect(strFromU8(unzipSync(threeMF(colored,'Argola'))['3D/3dmodel.model'])).toContain('#123456FF');
  });
  it.each([.2,.16])('embeds NFC with closed walls and matching layer boundaries at %s',nfcLayerHeight=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="40" height="40" fill="#111111"/></svg>','square.svg');
    const d={...defaults,charm:'svg' as const,charmOnly:true,logo,logoBody:true,svgColors:true,whiteCutout:false,charmSize:40,nfcEnabled:true,nfcDiameter:20,nfcLayerHeight,thickness:3};
    const plain=buildDesign(api,{...d,nfcEnabled:false},bytes),r=buildDesign(api,d,bytes);
    expect(r.volume).toBeLessThan(plain.volume);expect(r.components).toBe(1);closed(r.solid);
    const m=new api.Manifold(new api.Mesh({numProp:3,vertProperties:r.solid.positions,triVerts:r.solid.indices}));
    const below=m.slice(r.nfc!.bottom-.01),inside=m.slice(r.nfc!.bottom+.01),above=m.slice(r.nfc!.top+.01);
    expect(below.area()-inside.area()).toBeGreaterThan(300);expect(above.area()).toBeCloseTo(below.area(),4);
    below.delete();inside.delete();above.delete();m.delete();
    expect(r.nfc!.firstOpenLayer).toBe(nfcLayerHeight===.2?5:6);
    expect(r.nfc!.firstCoverLayer).toBe(nfcLayerHeight===.2?10:13);
    expect(unzipSync(threeMF(r,'NFC'))['NFC-instrucoes.txt']).toBeDefined();
    expect(()=>buildDesign(api,{...d,nfcX:18},bytes)).toThrow('fora do contorno');
    expect(()=>buildDesign(api,{...d,thickness:1.6,relief:0},bytes)).toThrow('sem espessura suficiente');
  });

  it('uses SVG as a connected body, preserves holes, custom heights and saves settings',async()=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><path id="shield" fill="#111111" fill-rule="evenodd" d="M0 0H40V40H0Z M5 5V10H10V5Z"/><path id="wolf" fill="#ffffff" d="M15 15H30V30H15Z"/></svg>','shield.svg');
    const d={...defaults,charm:'svg' as const,charmOnly:true,logo,logoBody:true,svgColors:true,whiteCutout:false,charmSize:40,svgHeights:{'0':0,'1':2}};
    const r=buildDesign(api,d,bytes);
    expect(r.components).toBe(1);closed(r.solid);expect(r.parts.some(p=>p.name==='Base')).toBe(false);
    const wolf=r.parts.find(p=>p.name==='wolf')!;
    expect(Math.max(...wolf.positions.filter((_,i)=>i%3===2))).toBeCloseTo(4.4,4);
    const solid=new api.Manifold(new api.Mesh({numProp:3,vertProperties:r.solid.positions,triVerts:r.solid.indices}));
    const probe=api.Manifold.cylinder(1,1).translate([-12.5,12.5,.2]),intersection=solid.intersect(probe);
    expect(intersection.volume()).toBeCloseTo(0,6);intersection.delete();probe.delete();solid.delete();
    expect((await readProject(JSON.stringify(await projectFile(d,1,crypto.randomUUID())))).svgHeights).toEqual(d.svgHeights);
    expect(strFromU8(unzipSync(threeMF(r,'Logo'))['3D/3dmodel.model'])).toContain('FFFFFF');
    const backed=buildDesign(api,{...d,logoBody:false,padding:0},bytes);closed(backed.solid);
  });
  it('warns about floating details without a backing',()=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/><rect x="20" width="10" height="10"/></svg>','islands.svg');
    const r=buildDesign(api,{...defaults,charm:'svg',charmOnly:true,logo,logoBody:true,holder:'none'},bytes);
    expect(r.components).toBe(2);expect(r.warnings.join(' ')).toContain('desconectadas');closed(r.solid);
  });

  it.each(['left','right','top'] as const)('moves the holder inward on the %s edge',holder=>{
    const d={...defaults,base:'square' as const,text:'L',holder};
    const outer=buildDesign(api,{...d,holderInset:0},bytes);
    const inner=buildDesign(api,{...d,holderInset:4},bytes);
    const axis=holder==='top'?1:0;
    expect(outer.size[axis]-inner.size[axis]).toBeCloseTo(4,3);
    expect(inner.components).toBe(1);closed(inner.solid);
  });
  it.each(['raised','engraved'] as const)('exports flush colored text at zero %s',textMode=>{
    const r=buildDesign(api,{...defaults,relief:0,textMode,layer:'background'},bytes);
    expect(r.components).toBe(1);expect(r.size[2]).toBeCloseTo(defaults.thickness,5);
    const stlMesh=new STLLoader().parse(stl(r.solid).buffer as ArrayBuffer);stlMesh.computeBoundingBox();
    expect(stlMesh.boundingBox!.max.z).toBeCloseTo(defaults.thickness,5);stlMesh.dispose();
    const archive=unzipSync(threeMF(r,'Plano'));
    expect(strFromU8(archive['3D/3dmodel.model'])).toContain(defaults.textColor.slice(1));
    expect(r.parts.length).toBeGreaterThan(1);closed(r.solid);
  });
  it.each([true,false])('seats zero-height kit inserts flush (shoulder %s)',kitShoulder=>{
    const d={...defaults,manufacturing:'kit' as const,kitShoulder,relief:0,text:'L',holderInset:6};
    const r=buildDesign(api,d,bytes);expect(r.kit!.pieces.length).toBe(2);
    const solids=r.parts.map(p=>new api.Manifold(new api.Mesh({numProp:3,vertProperties:p.positions,triVerts:p.indices})));
    const overlap=solids[0].intersect(solids[1]);
    try{expect(overlap.volume()).toBeCloseTo(0,5);expect(solids[1].boundingBox().max[2]).toBeCloseTo(d.thickness,4);}
    finally{overlap.delete();solids.forEach(p=>p.delete());}
    r.kit!.pieces.forEach(closed);
  });
  it.each([true,false])('makes the insert shoulder optional: %s',async(kitShoulder)=>{
    const d={...defaults,text:'L',manufacturing:'kit' as const,kitShoulder};
    const r=buildDesign(api,d,bytes),insert=r.parts[1];
    const m=new api.Manifold(new api.Mesh({numProp:3,vertProperties:insert.positions,triVerts:insert.indices}));
    const lower=m.slice(defaults.thickness-.2),upper=m.slice(defaults.thickness+.2);
    try{if(kitShoulder)expect(lower.area()).toBeLessThan(upper.area());else {const diff=lower.subtract(upper),reverse=upper.subtract(lower);expect(diff.area()+reverse.area()).toBeCloseTo(0,5);diff.delete();reverse.delete();}}
    finally{lower.delete();upper.delete();m.delete();}
    for(const p of r.kit!.pieces)closed(p);
    mkdirSync('test-results',{recursive:true});
    writeFileSync(`test-results/letra-L-${kitShoulder?'com':'sem'}-degrau.zip`,kitZip(r,'Teste de encaixe L'));
    const base=r.parts[0],support=new api.Manifold(new api.Mesh({numProp:3,vertProperties:base.positions,triVerts:base.indices})),piece=new api.Manifold(new api.Mesh({numProp:3,vertProperties:insert.positions,triVerts:insert.indices}));
    const intersection=support.intersect(piece);expect(intersection.volume()).toBeCloseTo(0,5);intersection.delete();support.delete();piece.delete();
    expect(JSON.parse(strFromU8(unzipSync(kitZip(r,'L'))['montagem.json'])).shoulder).toBe(kitShoulder);
    const saved=await projectFile(d,1,crypto.randomUUID());expect((await readProject(JSON.stringify(saved))).kitShoulder).toBe(kitShoulder);
  });
  it('keeps multitone SVG details at distinct heights when recolored',()=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#111111"/><circle cx="50" cy="50" r="30" fill="#eeeeee"/></svg>','tones.svg');
    const r=buildDesign(api,{...defaults,charmOnly:true,charm:'svg',logo},bytes);
    const tops=r.parts.filter(p=>p.name!=='Base').map(p=>Math.max(...Array.from(p.positions).filter((_,i)=>i%3===2)));
    expect(Math.max(...tops)-Math.min(...tops)).toBeCloseTo(.65,3);closed(r.solid);
  });
  it('builds keyed inserts with clearance, intact base floor and flat print orientation',()=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#111111"/><rect x="25" y="25" width="50" height="50" fill="#eeeeee"/></svg>','kit.svg');
    const r=buildDesign(api,{...defaults,charmOnly:true,charm:'svg',logo,svgColors:true,manufacturing:'kit',base:'square'},bytes);
    expect(r.kit!.pieces.length).toBe(3);expect(r.kit!.pieces.slice(1).every(p=>p.connector)).toBe(true);
    const solids=r.parts.map(p=>new api.Manifold(new api.Mesh({numProp:3,vertProperties:p.positions,triVerts:p.indices})));
    try{
      for(let i=0;i<solids.length;i++){
        expect(solids[i].status()).toBe('NoError');closed(r.parts[i]);
        const pieces=solids[i].decompose();expect(pieces.length).toBe(1);pieces.forEach(p=>p.delete());
        for(let j=i+1;j<solids.length;j++){const overlap=solids[i].intersect(solids[j]);expect(overlap.volume()).toBeCloseTo(0,5);overlap.delete();}
      }
      const low=solids[0].slice(.1),floor=solids[0].slice(defaults.thickness-defaults.socketDepth-.1),pockets=solids[0].slice(defaults.thickness-.1);
      expect(low.area()).toBeCloseTo(floor.area(),3);expect(pockets.area()).toBeLessThan(floor.area());[low,floor,pockets].forEach(p=>p.delete());
    }finally{solids.forEach(p=>p.delete());}
    for(const p of r.kit!.pieces){closed(p);expect(Math.min(...Array.from(p.positions).filter((_,i)=>i%3===2))).toBeCloseTo(0,5);}
    const zip=unzipSync(kitZip(r,'kit'));expect(Object.keys(zip).filter(k=>k.endsWith('.stl')).length).toBe(3);
    expect(JSON.parse(strFromU8(zip['montagem.json'])).clearancePerSide).toBe(.2);
  });
  it('rejects incompatible kit settings and thin cavity floors',()=>{
    expect(()=>buildDesign(api,{...defaults,manufacturing:'kit',textMode:'cut'},bytes)).toThrow('relevo');
    expect(()=>buildDesign(api,{...defaults,manufacturing:'kit',thickness:1.6,socketDepth:1.2},bytes)).toThrow('0,6');
  });
  it('places automatic holders above logos and left of text',()=>{
    const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="60" height="100"/></svg>','portrait.svg');
    const d={...defaults,charm:'svg' as const,charmOnly:true,logo};
    const auto=buildDesign(api,d,bytes),top=buildDesign(api,{...d,holder:'top'},bytes);
    expect(auto.size).toEqual(top.size);expect(auto.volume).toBeCloseTo(top.volume,5);closed(auto.solid);
    expect(buildDesign(api,defaults,bytes).size).toEqual(buildDesign(api,{...defaults,holder:'left'},bytes).size);
  });
  it('preserves transparent holes in compound SVG paths',()=>{
    const source='<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M0 0H100V100H0Z M25 25H75V75H25Z"/></svg>';
    const logo=parseLogo(source,'hole.svg');
    const area=logo.regions.reduce((sum,r)=>{const s=new api.CrossSection(r.polygons,r.fillRule??'NonZero');const a=s.area();s.delete();return sum+a;},0);
    expect(area).toBeCloseTo(7500,1);
  });
  it('generates a closed connected keychain with exact height',()=>{const r=buildDesign(api,defaults,bytes);expect(r.components).toBe(1);expect(r.size[2]).toBeCloseTo(3.4,3);expect(r.volume).toBeGreaterThan(100);closed(r.solid);});
  it.each(['João','BÁRBARA','i j','Ana Maria','ANVIL\nSTUDIO'])('connects accents, dots and lines: %s',(text)=>{const r=buildDesign(api,{...defaults,text},bytes);expect(r.components).toBe(1);closed(r.solid);});
  it.each(['contour','bubble','capsule','rectangle','oval','chamfer','circle','square'] as const)('supports base %s',(base)=>{const r=buildDesign(api,{...defaults,base},bytes);expect(r.components).toBe(1);closed(r.solid);});
  it.each(['raised','engraved','cut'] as const)('exports closed mode %s',(textMode)=>{const r=buildDesign(api,{...defaults,textMode},bytes);closed(r.solid);if(textMode!=='raised')expect(r.size[2]).toBeCloseTo(defaults.thickness,4);});
  it.each(['none','background','outline'] as const)('supports layer %s',(layer)=>{const r=buildDesign(api,{...defaults,layer},bytes);expect(r.components).toBe(1);closed(r.solid);});
  it.each(['left','top','right'] as const)('connects holder at extreme position: %s',(holder)=>{const r=buildDesign(api,{...defaults,holder,holderPosition:100,effect:'wave'},bytes);expect(r.components).toBe(1);closed(r.solid);});
  it('keeps rounded geometry closed',()=>{const r=buildDesign(api,{...defaults,radius:.4},bytes);expect(r.components).toBe(1);closed(r.solid);});
  it('supports connected cursive font',()=>{const b=readFileSync('node_modules/@fontsource/lobster-two/files/lobster-two-latin-700-normal.woff');const r=buildDesign(api,{...defaults,text:'Marina',font:'script'},b.buffer.slice(b.byteOffset,b.byteOffset+b.length) as ArrayBuffer);expect(r.components).toBe(1);closed(r.solid);});
  it('rejects empty and unsupported text',()=>{expect(()=>buildDesign(api,{...defaults,text:''},bytes)).toThrow();expect(()=>buildDesign(api,{...defaults,text:'😀'},bytes)).toThrow();});
  it('imports SVG cutouts and keeps white when requested',()=>{const source='<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="red"/><circle cx="50" cy="50" r="20" fill="white"/></svg>';const logo=parseLogo(source,'logo.svg');const a=buildDesign(api,{...defaults,charm:'svg',charmOnly:true,logo,svgColors:true},bytes);const b=buildDesign(api,{...defaults,charm:'svg',charmOnly:true,logo,svgColors:true,whiteCutout:false},bytes);expect(b.volume).toBeGreaterThan(a.volume);expect(b.parts.some(p=>p.color==='#ffffff')).toBe(true);expect(a.components).toBe(1);closed(a.solid);closed(b.solid);});
  it('expands open SVG strokes',()=>{const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 100 L50 0 L100 100" stroke="black" stroke-width="10" fill="none"/></svg>','stroke.svg');const r=buildDesign(api,{...defaults,charm:'svg',logo},bytes);expect(r.components).toBe(1);closed(r.solid);});
  it('partitions overlapping SVG colors without excess volume',()=>{const logo=parseLogo('<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="red"/><rect x="50" width="100" height="100" fill="blue"/></svg>','colors.svg');const r=buildDesign(api,{...defaults,charmOnly:true,charm:'svg',logo,svgColors:true},bytes);expect(r.parts.filter(p=>p.name!=='Base')).toHaveLength(2);closed(r.solid);});
  it('rejects embedded images and text in SVG',()=>{expect(()=>parseLogo('<svg><image href="a.png"/></svg>','a.svg')).toThrow();expect(()=>parseLogo('<svg><text>ABC</text></svg>','a.svg')).toThrow();});
  it('round-trips STL and 3MF through independent Three loaders',()=>{
    const r=buildDesign(api,defaults,bytes),a=stl(r.solid),b=threeMF(r,'ANVIL');
    const geometry=new STLLoader().parse(a.buffer as ArrayBuffer);geometry.computeBoundingBox();
    expect(geometry.getAttribute('position').count/3).toBe(r.triangles);
    expect(geometry.boundingBox!.max.z-geometry.boundingBox!.min.z).toBeCloseTo(r.size[2],4);
    const model=new ThreeMFLoader().parse(b.buffer as ArrayBuffer);const bb=new Box3().setFromObject(model);
    expect(bb.max.x-bb.min.x).toBeCloseTo(r.size[0],3);
    let meshes=0;model.traverse(o=>{if(o instanceof Mesh)meshes++;});expect(meshes).toBe(r.parts.length);
    const zip=unzipSync(b);expect(strFromU8(zip['3D/3dmodel.model'])).toContain('unit="millimeter"');
    mkdirSync('test-results',{recursive:true});writeFileSync('test-results/anvil.stl',a);writeFileSync('test-results/anvil.3mf',b);
    geometry.dispose();
  });
  const pngPath=process.env.ANVIL_TEST_PNG;
  it.skipIf(!pngPath||!existsSync(pngPath))('traces a real transparent PNG onto circle and square bases',()=>{
    const png=PNG.sync.read(readFileSync(pngPath!)),source=tracePng(png.data,png.width,png.height),logo=parseLogo(source,'logo_a_marrom.png');
    const factor=Math.max(1,Math.ceil(Math.max(png.width,png.height)/700));
    let pixels=0;for(let y=0;y<png.height;y+=factor)for(let x=0;x<png.width;x+=factor)if(png.data[(y*png.width+x)*4+3]>=128)pixels++;
    const area=logo.regions.reduce((sum,r)=>{const s=new api.CrossSection(r.polygons,r.fillRule??'NonZero');const a=s.area();s.delete();return sum+a;},0);
    expect(Math.abs(area-pixels)/pixels).toBeLessThan(.015);
    mkdirSync('test-results',{recursive:true});writeFileSync('test-results/instante-ambar-symbol.svg',source);
    for(const base of ['circle','square'] as const){const r=buildDesign(api,{...defaults,text:'',charmOnly:true,charm:'svg',logo,svgColors:true,charmSize:28,base,holder:'top',baseColor:'#E7E1DA'},bytes);expect(r.components).toBe(1);closed(r.solid);writeFileSync(`test-results/instante-ambar-${base}.stl`,stl(r.solid));writeFileSync(`test-results/instante-ambar-${base}.3mf`,threeMF(r,`Instante Âmbar ${base}`));}
  });
  it.skipIf(!process.env.ANVIL_TEST_CREST)('exports the real crest without backing with independent heights',()=>{
    const logo=parseLogo(readFileSync(process.env.ANVIL_TEST_CREST!,'utf8'),'rufmane.svg');
    const svgHeights=Object.fromEntries(logo.regions.map((r,i)=>[String(i),r.color==='#1c2020'?0:2]));
    const r=buildDesign(api,{...defaults,charmOnly:true,charm:'svg',logo,logoBody:true,whiteCutout:false,svgColors:true,charmSize:40,svgHeights},bytes);
    expect(r.components).toBe(1);expect(r.size[2]).toBeCloseTo(4.4,4);closed(r.solid);
    mkdirSync('test-results',{recursive:true});writeFileSync('test-results/rufmane-sem-base.3mf',threeMF(r,'Rufmane sem base'));
  });
  const forgePath=process.env.ANVIL_TEST_FORGE;
  it.skipIf(!forgePath||!existsSync(forgePath))('exports Rufmane monochrome relief and a no-AMS keyed kit',async()=>{
    const logo=parseLogo(readFileSync(forgePath!,'utf8'),'rufmane.svg');
    const d={...defaults,charmOnly:true,charm:'svg' as const,logo,charmSize:28,whiteCutout:false};
    const mono=buildDesign(api,d,bytes);closed(mono.solid); expect(buildDesign(api,{...d,charmSize:40},bytes).components).toBe(1);
    const heights=new Set(mono.parts.filter(p=>p.name!=='Base').map(p=>Math.max(...Array.from(p.positions).filter((_,i)=>i%3===2)).toFixed(2)));
    expect(heights.size).toBeGreaterThan(1);
    const kit=buildDesign(api,{...d,charmSize:50,svgColors:true,manufacturing:'kit',baseColor:'#1C2020'},bytes);
    expect(kit.kit!.pieces.some(p=>p.connector)).toBe(true);
    expect(kit.kit!.pieces.slice(1).every(p=>p.color.toLowerCase()!=='#1c2020')).toBe(true);
    const basePart=kit.parts[0],support=new api.Manifold(new api.Mesh({numProp:3,vertProperties:basePart.positions,triVerts:basePart.indices}));
    try{const components=support.decompose();expect(components.filter(p=>p.volume()>1e-7).length).toBe(1);components.forEach(p=>p.delete());
      for(const p of kit.parts.slice(1)){const insert=new api.Manifold(new api.Mesh({numProp:3,vertProperties:p.positions,triVerts:p.indices})),overlap=support.intersect(insert);expect(overlap.volume()).toBeCloseTo(0,4);overlap.delete();insert.delete();}
    }finally{support.delete();}
    for(const p of kit.kit!.pieces){closed(p);const mesh=new STLLoader().parse(stl(p).buffer as ArrayBuffer);mesh.computeBoundingBox();expect(mesh.boundingBox!.min.z).toBeCloseTo(0,5);mesh.dispose();}
    mkdirSync('exports',{recursive:true});writeFileSync('exports/rufmane-monocromatico.3mf',threeMF(mono,'Rufmane relevo'));writeFileSync('exports/rufmane-sem-ams.zip',kitZip(kit,'Rufmane Forge'));writeFileSync('exports/rufmane-sem-ams.anvil.json',JSON.stringify(await projectFile({...d,charmSize:50,svgColors:true,manufacturing:'kit',baseColor:'#1C2020'},1,crypto.randomUUID()),null,2));
    writeFileSync('test-results/rufmane-kit.json',JSON.stringify({pieces:kit.kit!.pieces.map(p=>({name:p.name,color:p.color,connector:p.connector})),warnings:kit.warnings},null,2));
  });
  it.skipIf(!forgePath||!existsSync(forgePath))('imports Rufmane Forge and exports closed colored models',()=>{
    const logo=parseLogo(readFileSync(forgePath!,'utf8'),'rufmane.svg');
    for(const base of ['circle','square','contour'] as const){const r=buildDesign(api,{...defaults,text:'',charmOnly:true,charm:'svg',logo,svgColors:true,whiteCutout:false,charmSize:28,base,holder:'auto',baseColor:'#1C2020'},bytes);expect(r.components,base).toBe(1);closed(r.solid);const mf=threeMF(r,'Rufmane Forge');const loaded=new ThreeMFLoader().parse(mf.buffer as ArrayBuffer),bb=new Box3().setFromObject(loaded);expect(bb.max.z-bb.min.z).toBeCloseTo(r.size[2],4);mkdirSync('test-results',{recursive:true});writeFileSync(`test-results/rufmane-${base}.stl`,stl(r.solid));writeFileSync(`test-results/rufmane-${base}.3mf`,mf);writeFileSync(`test-results/rufmane-${base}.json`,JSON.stringify({size:r.size,components:r.components,triangles:r.triangles,colors:[...new Set(r.parts.map(p=>p.color))],warnings:r.warnings},null,2));}
  });
  it('restores project with hash and detects corruption',async()=>{const p=await projectFile(defaults,1,crypto.randomUUID());expect(await readProject(JSON.stringify(p))).toEqual(defaults);p.parameters={...defaults,text:'changed'};await expect(readProject(JSON.stringify(p))).rejects.toThrow('hash');});
  const realLogo=process.env.ANVIL_TEST_SVG;
  it.skipIf(!realLogo||!existsSync(realLogo))('imports real company SVG as one connected printable object',()=>{
    const logo=parseLogo(readFileSync(realLogo!,'utf8'),'instante-ambar-logo-light.svg');
    const r=buildDesign(api,{...defaults,text:'',charmOnly:true,charm:'svg',logo,svgColors:true,charmSize:28},bytes);
    expect(r.components).toBe(1);closed(r.solid);
    expect(r.parts.some(p=>p.color.toLowerCase()==='#cb8f30')).toBe(true);
    expect(r.parts.some(p=>p.color.toLowerCase()==='#f2d59c')).toBe(true);
    const mf=threeMF(r,'Instante Âmbar'),loaded=new ThreeMFLoader().parse(mf.buffer as ArrayBuffer),bb=new Box3().setFromObject(loaded);
    expect(bb.max.x-bb.min.x).toBeCloseTo(r.size[0],3);
    mkdirSync('test-results',{recursive:true});writeFileSync('test-results/instante-ambar.stl',stl(r.solid));writeFileSync('test-results/instante-ambar.3mf',mf);
    writeFileSync('test-results/instante-ambar-validation.json',JSON.stringify({sizeMm:r.size,volumeMm3:r.volume,components:r.components,triangles:r.triangles,colors:[...new Set(r.parts.map(p=>p.color))],warnings:r.warnings},null,2));
  });
});
