import type { PetDesign } from './model';
import type { PetBuildResult } from './geometry';
import { getFont } from '../../shared/fonts';
/** Worker dedicado do Pet ID Studio. Fonte padrão: Nunito ExtraBold (especificação). */
export class PetEngine {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private next = 0;
  private pending = new Map<number, { resolve: (r: PetBuildResult) => void; reject: (e: Error) => void }>();
  constructor() {
    this.worker.onmessage = ({ data }) => { const job = this.pending.get(data.id); this.pending.delete(data.id); if (data.error) job?.reject(Object.assign(Error(data.error),{preview:data.preview})); else job?.resolve(data.result); };
    this.worker.onerror = e => { for (const p of this.pending.values()) p.reject(Error(e.message)); this.pending.clear(); };
  }
  async build(design: PetDesign): Promise<PetBuildResult> {
    const font = await getFont(design.font ?? 'nunito'), id = ++this.next;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.worker.postMessage({ id, design, font }); });
  }
}
