// The kernel that serves the frames, in the page itself. A frame takes it well under a millisecond, but a reply from a worker has to wait until
// the page has finished painting (13 ms in the middle, measured), so the picture always came a refresh late. Here a frame is asked for and
// answered within the refresh that read the pointer. It never builds a part: that stays in the workers. What else it has to do (taking a
// sample in, saying where the next one helps) waits its turn, one piece after a refresh, so that it does not hold a frame up.
import { linkImports, u32 } from '@ck/kernel-client/host';
import { decodeReply, encodeRequest, toKernelReply } from '@ck/kernel-client/protocol';
import type { KernelReply, LiveKernel } from './types';

interface Exports { memory: WebAssembly.Memory; ck_alloc(n: number): number; ck_request(p: number, n: number): number; ck_reply(): number; ck_attach?(p: number, n: number): void }

/** Runs `fn` once the page has drawn, or after a moment when it does not draw (a tab in the background). */
export function afterRefresh(fn: () => void): void {
  let done = false;
  const go = () => { if (!done) { done = true; clearTimeout(late); fn(); } };
  const late = setTimeout(go, 60);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(go, 0));
}

/** No frame may take longer than this, ms: the page stands still meanwhile. It is cut off at the next moment the kernel looks at the clock, which
 *  its long loops do or they have a limit of their own; a loop that does neither cannot be stopped from here. */
const LONGEST_MS = 4000;

export class PageKernel implements LiveKernel {
  /** How often it had to be started again: what it had taken in is gone then. */
  life = 0;
  /** Resolves when it is there (again). */
  up: Promise<void> = Promise.resolve();
  private until = Infinity;
  private x: Exports | null = null;
  private next = 1;
  private readonly jobs: Array<{ msg: Record<string, unknown>; done: (r: KernelReply) => void }> = [];
  private due = false;
  private panic = '';
  private constructor(private readonly module: WebAssembly.Module, private readonly later: (fn: () => void) => void) {}

  static async start(module: WebAssembly.Module, later: (fn: () => void) => void = afterRefresh): Promise<PageKernel> {
    const k = new PageKernel(module, later);
    await k.boot();
    return k;
  }
  private async boot(): Promise<void> {
    this.x = null;
    const env = {
      ck_now: () => { const t = performance.now(); if (t > this.until) throw new Error('took too long'); return t; }, ck_unix_ms: () => Date.now(), ck_host: () => 0,
      ck_panic: (p: number, n: number) => { this.panic = new TextDecoder().decode(new Uint8Array(this.x!.memory.buffer, u32(p), u32(n))); },
    };
    // not `new WebAssembly.Instance`: browsers refuse that for a module of this size in a page
    this.x = (await WebAssembly.instantiate(this.module, linkImports(this.module, { env }).imports)).exports as unknown as Exports;
  }

  /** The answer at once: for frames, inside a refresh. */
  /** `block`: the bytes of a sample, for a `liveImport`. */
  answer(msg: Record<string, unknown>, block?: Uint8Array): KernelReply {
    const x = this.x, at = performance.now();
    if (!x) return { ok: false, trap: 'no kernel' };
    if (msg.type === 'liveFrame') this.until = at + LONGEST_MS;
    try {
      if (block) { const p = u32(x.ck_alloc(block.length)); new Uint8Array(x.memory.buffer, p, block.length).set(block); x.ck_attach?.(p, block.length); }
      const b = new TextEncoder().encode(encodeRequest(this.next++, msg)), p = u32(x.ck_alloc(b.length));
      new Uint8Array(x.memory.buffer, p, b.length).set(b);
      const n = u32(x.ck_request(p, b.length)), o = u32(x.ck_reply());
      const r: KernelReply = toKernelReply(decodeReply(new Uint8Array(x.memory.buffer).slice(o, o + n)).value as { ok?: unknown });
      r.ms = performance.now() - at;
      return r;
    } catch (e) {
      this.life++; this.until = Infinity;
      this.up = this.boot().catch(() => { /* stays without: every answer says so */ });
      return { ok: false, trap: `${(e as Error).message} ${this.panic}` };
    } finally { this.until = Infinity; }
  }

  /** The answer when it is this request's turn. */
  request(msg: Record<string, unknown>): Promise<KernelReply> {
    return new Promise((done) => { this.jobs.push({ msg, done }); this.wake(); });
  }
  get load(): number { return this.jobs.length; }
  private wake(): void {
    if (this.due || !this.jobs.length) return;
    this.due = true;
    this.later(() => {
      this.due = false;
      // small ones together, but never far into the next refresh
      const t0 = performance.now();
      do { const j = this.jobs.shift()!; j.done(this.answer(j.msg)); } while (this.jobs.length && performance.now() - t0 < 2);
      this.wake();
    });
  }
}
