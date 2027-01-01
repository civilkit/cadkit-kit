// One wasm kernel in this thread, answering at once. Used as the front kernel and inside the pool's workers.
import type { Answer } from './live';

export class WasmKernel {
  private x: any;
  private trap = '';
  constructor(private readonly mod: WebAssembly.Module) { this.boot(); }
  private boot(): void {
    const env: Record<string, unknown> = {
      ck_now: () => performance.now(), ck_unix_ms: () => Date.now(), ck_host: () => 0,
      ck_panic: (p: number, l: number) => { this.trap = new TextDecoder().decode(new Uint8Array(this.x.memory.buffer, p >>> 0, l >>> 0)); },
    };
    for (const i of WebAssembly.Module.imports(this.mod)) if (i.kind === 'function' && !(i.name in env)) env[i.name] = () => 0;
    this.x = new WebAssembly.Instance(this.mod, { env } as WebAssembly.Imports).exports;
  }
  /** Memory in use, bytes. It never shrinks: a kernel that remembers too many builds has to be started again. */
  get memory(): number { return this.x.memory.buffer.byteLength; }
  restart(): void { this.boot(); }
  /** `block`: the bytes of a sample for a `liveImport`. */
  raw(body: string, block?: Uint8Array): Uint8Array {
    if (block) { const p = this.x.ck_alloc(block.length) >>> 0; new Uint8Array(this.x.memory.buffer, p, block.length).set(block); this.x.ck_attach(p, block.length); }
    const b = new TextEncoder().encode(body), p = this.x.ck_alloc(b.length) >>> 0;
    new Uint8Array(this.x.memory.buffer, p, b.length).set(b);
    const n = this.x.ck_request(p, b.length) >>> 0, o = this.x.ck_reply() >>> 0;
    return new Uint8Array(this.x.memory.buffer).slice(o, o + n);
  }
  call(msg: Record<string, unknown>, block?: Uint8Array): Answer {
    this.trap = '';
    try { return parse(this.raw(JSON.stringify({ id: 1, msg }), block)); }
    catch (e) { const error = `${(e as Error).message} ${this.trap}`; this.boot(); return { ok: false, error }; }
  }
}
export function parse(bytes: Uint8Array): Answer {
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), j = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)));
  return j.ok ? { ok: true, result: j.result, bytes } : { ok: false, error: String(j.error ?? 'failed') };
}
