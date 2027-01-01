// Extra kernels for a pull, each in a worker of its own. The wasm is fetched and compiled once and the compiled module handed to every
// worker, so three kernels cost one download and one compile.
import { transferList } from '@ck/kernel-client/protocol';
import { Pool, type Answer, type Facts, type Port } from '@kit/live-pull';
import { PageKernel } from './pageKernel';
import type { Seed } from '../../live-pull/src/live';
import { hasLiveFrames } from './pullSource';
import type { KernelReply, LiveKernel, PartJson } from './types';
import type { ToWorker } from './worker';

type FromWorker = { kind: 'ready' } | { kind: 'fail'; error: string } | { kind: 'done'; id: number; reply: unknown };
interface Waiting { done(r: never): void; failed: unknown }

export class WorkerKernel implements LiveKernel {
  private next = 1;
  private readonly waiting = new Map<number, Waiting>();
  private dead: string | null = null;
  readonly ready: Promise<void>;
  constructor(private readonly worker: Worker, module: WebAssembly.Module) {
    this.ready = new Promise((resolve, reject) => {
      worker.onmessage = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data;
        if (m.kind === 'ready') resolve();
        else if (m.kind === 'fail') { this.fail(m.error); reject(new Error(m.error)); }
        else { const w = this.waiting.get(m.id); this.waiting.delete(m.id); w?.done(m.reply as never); }
      };
      worker.onerror = (e) => { this.fail(e.message || 'the worker stopped'); reject(new Error(e.message || 'the worker did not start')); };
    });
    this.ready.catch(() => { /* reported by whoever awaits it */ });
    worker.postMessage({ kind: 'init', module } satisfies ToWorker);
  }
  private fail(why: string): void {
    this.dead = why;
    for (const w of this.waiting.values()) w.done(w.failed as never);
    this.waiting.clear();
  }
  /** Requests waiting or running. */
  get load(): number { return this.waiting.size; }
  private send<T>(m: (id: number) => ToWorker, failed: T, moved: Transferable[] = []): Promise<T> {
    if (this.dead !== null) return Promise.resolve(failed);
    const id = this.next++;
    return new Promise((done) => { this.waiting.set(id, { done, failed }); this.worker.postMessage(m(id), moved); });
  }
  request(msg: Record<string, unknown>, block?: Uint8Array): Promise<KernelReply> {
    return this.send<KernelReply>((id) => ({ id, msg, ...(block ? (block === this.kept ? { kept: true } : { block }) : {}) }), { ok: false, trap: this.dead ?? 'the worker stopped' }, transferList(msg));
  }
  private kept: Uint8Array | undefined;
  /** The same kernel as the pull solver's pool wants it. */
  readonly port: Port = {
    call: async (msg, block): Promise<Answer> => { const r = await this.request(msg, block); return { ok: r.ok, result: r.result, error: r.error ?? r.trap }; },
    look: (part) => this.send<{ facts: Facts | null; seed: Seed | null }>((id) => ({ id, look: part as PartJson }), { facts: null, seed: null }),
    make: (part, like) => this.send<Seed | null>((id) => ({ id, make: part as PartJson, ...(like ? { like } : {}) }), null),
    base: (block) => { this.kept = block; if (this.dead === null) this.worker.postMessage({ base: block } satisfies ToWorker); },
    close: () => this.close(),
  };
  close(): void { this.fail('closed'); this.worker.terminate(); }
}

/** The kernels of a pull: `front` in the page only answers with frames, the workers build, `pool` shares their time out. */
export interface PullKernels { front: PageKernel; workers: WorkerKernel[]; pool: Pool; /** The kernel file knows the live requests. */ live: boolean }
export async function startKernels(module: WebAssembly.Module, workers: Worker[]): Promise<PullKernels> {
  const ws = workers.map((w) => new WorkerKernel(w, module)), [front] = await Promise.all([PageKernel.start(module), ...ws.map((k) => k.ready)]);
  return { front, workers: ws, pool: new Pool(ws.map((w) => w.port)), live: await hasLiveFrames(front) };
}

/** Fetch and compile the kernel, saying how much has arrived (bytes, and the total when the server says). */
export async function loadKernelModule(url: string, onBytes?: (got: number, total: number | null) => void): Promise<WebAssembly.Module> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The kernel file did not load (${res.status}).`);
  const total = Number(res.headers.get('content-length')) || null;
  if (!res.body || !onBytes) return WebAssembly.compile(await res.arrayBuffer());
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onBytes(got, total); }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return WebAssembly.compile(all);
}
