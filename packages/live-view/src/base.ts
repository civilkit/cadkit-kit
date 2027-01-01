// The sample of the part as it lies there, in a kernel that builds: what is built after it is handed over as the difference to it, some 30 kB in place of
// megabytes. The kernel in the page must have that same sample first; one of another part does not do, so it goes when the part does.
import type { WasmKernel } from '../../live-pull/src/host';

/** Where a kernel keeps it. */
export const BASE = 'base';

export class Base {
  block: Uint8Array | undefined;
  set(k: WasmKernel, block: Uint8Array): void { this.drop(k); this.block = block; this.again(k); }
  drop(k: WasmKernel): void { this.block = undefined; k.call({ type: 'liveClose', path: BASE }); }
  /** The kernel was started again and has nothing. */
  again(k: WasmKernel): void { if (this.block) k.call({ type: 'liveImport', path: BASE, s: 0 }, this.block); }
  /** What to build against, if there is something. */
  get like(): string | undefined { return this.block && BASE; }
}
