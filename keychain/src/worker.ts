import Module from 'manifold-3d';
import wasm from 'manifold-3d/manifold.wasm?url';
import { buildDesign } from './geometry';
import type { Design } from './model';
const api=Module({locateFile:()=>wasm}).then(m=>{m.setup();return m;});
onmessage=async(event:MessageEvent<{id:number;design:Design;font:ArrayBuffer}>)=>{
  const {id,design,font}=event.data;
  try{const result=buildDesign(await api,design,font);postMessage({id,result});}
  catch(error){postMessage({id,error:error instanceof Error?error.message:String(error)});}
};
