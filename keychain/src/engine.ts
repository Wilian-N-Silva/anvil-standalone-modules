import type { BuildResult, Design } from './model';
import { getFont } from '../../shared/fonts';
export class Engine {
  private worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
  private next=0;
  private pending=new Map<number,{resolve:(r:BuildResult)=>void;reject:(e:Error)=>void}>();
  constructor(){this.worker.onmessage=({data})=>{const job=this.pending.get(data.id);this.pending.delete(data.id);if(data.error)job?.reject(Error(data.error));else job?.resolve(data.result);};this.worker.onerror=e=>{for(const p of this.pending.values())p.reject(Error(e.message));this.pending.clear();};}
  async build(design:Design):Promise<BuildResult>{const font=await getFont(design.font),id=++this.next;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});this.worker.postMessage({id,design,font});});}
}
