import { zipSync, strToU8 } from 'fflate';
/** Individual pieces grouped by filament; each STL is flat on Z=0. */
export function kitZip(result:BuildResult,name:string):Uint8Array {
  if(!result.kit)throw Error('Ative o modo sem AMS para gerar encaixes.');
  const files:Record<string,Uint8Array>={};
  const pieces=result.kit.pieces.map((piece,i)=>{
    const file=`cor-${piece.color.slice(1).toUpperCase()}/${String(i).padStart(3,'0')}-${filename(piece.name)}.stl`;
    files[file]=stl(piece);
    return {file,color:piece.color,name:piece.name,assemblyPart:i,connector:piece.connector};
  });
  files['referencia-montada.3mf']=threeMF(result,name);
  files['montagem.json']=strToU8(JSON.stringify({units:'mm',clearancePerSide:result.kit.clearance,socketDepth:result.kit.depth,shoulder:result.kit.shoulder,pieces,warnings:result.warnings},null,2));
  files['LEIA-ME.txt']=strToU8(`KIT SEM AMS — ${name}\n\nCada pasta corresponde a uma cor de filamento. Importe os STL dessa pasta no fatiador como objetos separados e organize na mesa. Cada peça já está apoiada em Z=0; os insertos estão com a face decorativa para baixo e o encaixe para cima. A base fica com as cavidades para cima.\n\nUse referencia-montada.3mf apenas como guia de montagem; não imprima esse arquivo inteiro em uma cor. A ordem das partes corresponde a assemblyPart em montagem.json. Não redimensione peças individualmente.\n\nFormato: ${result.kit.shoulder?'com degrau de acabamento':'paredes retas, sem degrau'}.\n\nFolga lateral: ${result.kit.clearance} mm por lado. Profundidade das cavidades: ${result.kit.depth} mm; ${result.kit.shoulder?'há 0,1 mm de folga no fundo.':'o inserto apoia no fundo da cavidade.'} São encaixes de posicionamento, sem trava de pressão garantida. Teste uma peça e ajuste a folga conforme material e impressora. Use cola quando necessário. Detalhes sem conector são indicados no JSON e devem ser colados.\n\n${result.warnings.join('\n')}\n`);
  return zipSync(files);
}
import type { BuildResult, MeshData, Design } from '../keychain/src/model';
const xml=(s:string)=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]!));
export const filename=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'chaveiro';
export async function sha256(bytes:Uint8Array){const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes));return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');}
export function stl(mesh:MeshData):Uint8Array{
  const count=mesh.indices.length/3,bytes=new Uint8Array(84+count*50),v=new DataView(bytes.buffer);
  bytes.set(strToU8('Anvil Keychain Studio | millimeters'));v.setUint32(80,count,true);
  let at=84;
  for(let i=0;i<mesh.indices.length;i+=3){
    const p=[0,1,2].map(j=>Array.from(mesh.positions.slice(mesh.indices[i+j]*3,mesh.indices[i+j]*3+3)));
    const a=p[1].map((x,j)=>x-p[0][j]),b=p[2].map((x,j)=>x-p[0][j]);
    const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=Math.hypot(...n)||1;
    for(const x of [...n.map(x=>x/len),...p.flat()]){v.setFloat32(at,x,true);at+=4;}at+=2;
  }
  return bytes;
}
export function threeMF(result:BuildResult,name:string):Uint8Array{
  const colors=[...new Set(result.parts.map(p=>p.color.toUpperCase()))];
  const objects=result.parts.map((part,i)=>{
    const vertices=[];for(let j=0;j<part.positions.length;j+=3)vertices.push(`<vertex x="${part.positions[j]}" y="${part.positions[j+1]}" z="${part.positions[j+2]}"/>`);
    const triangles=[];for(let j=0;j<part.indices.length;j+=3)triangles.push(`<triangle v1="${part.indices[j]}" v2="${part.indices[j+1]}" v3="${part.indices[j+2]}"/>`);
    return `<object id="${i+2}" type="model" name="${xml(part.name)}" pid="1" pindex="${colors.indexOf(part.color.toUpperCase())}"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
  });
  const assemblyId=result.parts.length+2;
  const model=`<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Anvil Keychain Studio</metadata><metadata name="Title">${xml(name)}</metadata><resources><basematerials id="1">${colors.map((c,i)=>`<base name="Cor ${i+1}" displaycolor="${c}FF"/>`).join('')}</basematerials>${objects.join('')}<object id="${assemblyId}" type="model" name="${xml(name)}"><components>${result.parts.map((_,i)=>`<component objectid="${i+2}"/>`).join('')}</components></object></resources><build><item objectid="${assemblyId}"/></build></model>`;
  return zipSync({
    '[Content_Types].xml':strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels':strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model':strToU8(model),
    ...(result.nfc?{'NFC-instrucoes.txt':strToU8(result.nfc.instructions)}:{}),
  });
}
export function download(bytes:Uint8Array,name:string,type='application/octet-stream'){
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
export async function projectFile(design:Design,revision:number,id:string){
  const payload=JSON.stringify(design);
  return {schema:'anvil.keychain/v1',generatorVersion:'0.1.0',designId:id,revision,createdAt:new Date().toISOString(),units:'mm',sha256:await sha256(strToU8(payload)),parameters:design};
}
export async function readProject(text:string):Promise<Design>{
  const p=JSON.parse(text);
  if(p.schema!=='anvil.keychain/v1'||p.units!=='mm'||!p.parameters)throw Error('Formato de projeto não reconhecido.');
  if(await sha256(strToU8(JSON.stringify(p.parameters)))!==p.sha256)throw Error('O arquivo foi alterado ou está corrompido (hash não confere).');
  return p.parameters;
}

