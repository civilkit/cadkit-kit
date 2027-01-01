// The pool on browser Workers. The worker script calls `servePort(self)`; the page makes ports with `workerPort`.
import { parse, WasmKernel } from './host';
import { factsOf } from './facts';
import { sampleBy, type Answer, type Port, type Seed } from './live';

interface Wire { postMessage(m: unknown, t?: Transferable[]): void; onmessage: ((e: { data: any }) => void) | null; terminate?(): void }

/** A kernel in a worker as a pool port. Send `{ wasm: WebAssembly.Module }` once first, or pass it here. */
export function workerPort(w: Wire, wasm?: WebAssembly.Module): Port {
  let id = 0;
  let kept: Uint8Array | undefined;
  const open = new Map<number, (a: any) => void>();
  w.onmessage = (e) => { const f = open.get(e.data.id); open.delete(e.data.id); f?.('out' in e.data ? e.data.out : e.data.bytes ? parse(e.data.bytes) : { ok: false, error: e.data.error }); };
  const ask = (m: object): Promise<any> => new Promise((r) => { open.set(++id, r); w.postMessage({ id, ...m }); });
  if (wasm) w.postMessage({ wasm });
  return {
    call: (msg, block) => ask({ body: JSON.stringify({ id: 1, msg }), ...(block && block === kept ? { kept: true } : { block }) }),
    base: (block) => { kept = block; w.postMessage({ base: block }); },
    make: async (part, like) => { const a = await ask({ make: part, like }); return a?.data ? a : null; },
    look: async (part) => { const a = await ask({ look: part }); return a?.facts !== undefined ? a : { facts: null, seed: null }; },
    close: () => { for (const f of open.values()) f({ ok: false, error: 'closed' }); open.clear(); w.terminate?.(); },
  };
}

/** Where a worker keeps the sample of the part as it lies there. */
const BASE = 'base';
/** The worker's side: takes the module, then answers bodies with the raw reply bytes. */
export function servePort(self: Wire): void {
  let k: WasmKernel | null = null, mod: WebAssembly.Module, base: Uint8Array | undefined;
  const mold = (): void => { k!.call({ type: 'liveClose', path: BASE }); k!.call({ type: 'liveImport', path: BASE, s: 0 }, base); };
  self.onmessage = (e) => {
    if (e.data.wasm) { mod = e.data.wasm; k = new WasmKernel(mod); return; }
    if (e.data.base) { base = e.data.base; mold(); return; }
    const { id, make, look, like } = e.data, call = (m: Record<string, unknown>): Answer => k!.call(m);
    const send = (out: any, seed: Seed | null): void => self.postMessage({ id, out }, seed ? [seed.data.buffer as ArrayBuffer] : []);
    if (make) { const s = sampleBy(call, make, like); send(s, s); return; }
    if (look) {                                                  // everything the planner needs, so the page never sees the reply
      const a = call({ type: 'regen', tag: 'pull', part: look });
      const seed = a.ok ? sampleBy(call, look, base ? BASE : undefined) : null;
      send({ facts: a.ok && a.result ? factsOf(a.result) : null, seed }, seed);
      return;
    }
    try { const bytes = k!.raw(e.data.body, e.data.kept ? base : e.data.block); self.postMessage({ id: e.data.id, bytes }, [bytes.buffer]); }
    catch (x) { k = new WasmKernel(mod); if (base) mold(); self.postMessage({ id: e.data.id, error: String((x as Error).message) }); }
  };
}
/** A port over an existing asynchronous request function that also returns the raw bytes. */
export const portOf = (call: (msg: Record<string, unknown>) => Promise<Answer>): Port => ({ call });
