// Worker entry of one extra kernel (pool.ts starts it): gets the compiled module, answers requests one by one. What a pull needs of a build is
// finished here, so the page never sees the large replies: `look` says what the faces are and brings the build along as a sample, `make`
// brings the sample alone.
import { decodeReply, toKernelReply, transferList } from '@ck/kernel-client/protocol';
import { factsOf } from '../../live-pull/src/facts';
import { WasmKernel } from '../../live-pull/src/host';
import { sampleBy, type Seed } from '../../live-pull/src/live';
import { Base, BASE } from './base';
import type { KernelReply, PartJson } from './types';

export type ToWorker =
  | { kind: 'init'; module: WebAssembly.Module }
  | { id: number; msg: Record<string, unknown>; block?: Uint8Array; /** The block is the one of `base`. */ kept?: boolean }
  | { base: Uint8Array }
  | { id: number; look: PartJson }
  | { id: number; make: PartJson; like?: string };

/** A kernel remembers what it built, up to about 6 MB a build for a gear: past this it starts afresh, which costs one full build. */
const MOST = 256e6;

let k: WasmKernel | null = null, module: WebAssembly.Module;
const base = new Base();
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
const call = (m: Record<string, unknown>) => k!.call(m);
const bytesOf = (s: Seed | null): Transferable[] => (s ? [s.data.buffer as ArrayBuffer] : []);

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  if ('kind' in m) {
    try { k = new WasmKernel(module = m.module); post({ kind: 'ready' }); } catch (e) { post({ kind: 'fail', error: String((e as Error).message ?? e) }); }
    return;
  }
  if ('base' in m) { if (k) base.set(k, m.base); return; }
  const t0 = performance.now(), at = performance.timeOrigin + t0;
  if (k && ('make' in m || 'look' in m) && k.memory > MOST) { k.restart(); base.again(k); }
  // a kernel that stopped is not used again; without an answer the page would wait for this request for ever
  const again = () => { k = new WasmKernel(module); base.again(k); };
  if ('make' in m) {
    let s: Seed | null = null;
    try { s = k ? sampleBy(call, m.make as never, m.like) : null; } catch { again(); }
    post({ kind: 'done', id: m.id, reply: s }, bytesOf(s));
    return;
  }
  if ('look' in m) {
    let facts = null, seed: Seed | null = null;
    try {
      const a = call({ type: 'regen', tag: 'pull', part: m.look });
      facts = a.ok && a.result ? factsOf(a.result) : null;
      seed = a.ok ? sampleBy(call, m.look as never, base.like) : null;
    } catch { again(); }
    post({ kind: 'done', id: m.id, reply: { facts, seed } }, bytesOf(seed));
    return;
  }
  let reply: KernelReply;
  if (!k) reply = { ok: false, trap: 'no kernel' };
  else if (m.msg.type === 'liveClose' && m.msg.path === BASE) { base.drop(k); reply = { ok: true }; }
  else try { reply = toKernelReply(decodeReply(k.raw(JSON.stringify({ id: m.id, msg: m.msg }), m.kept ? base.block : m.block)).value as { ok?: unknown }); } catch (e) { reply = { ok: false, trap: String((e as Error).message ?? e) }; again(); }
  reply.ms = performance.now() - t0; reply.at = at;
  post({ kind: 'done', id: m.id, reply }, transferList(reply));
};
