// Every kernel has the sample of the part as it lies there, so what is built later comes as the difference to it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { servePort, workerPort } from './browser';
import { WasmKernel } from './host';
import { Pool } from './pool';
import { LivePull, type Port } from './live';
import type { Doc, Feat, Plan } from './types';

/** Both ends of a worker, in this thread. */
function pair(mod: WebAssembly.Module) {
  const page: any = { onmessage: null }, worker: any = { onmessage: null };
  page.postMessage = (m: unknown) => queueMicrotask(() => worker.onmessage({ data: structuredClone(m) }));
  worker.postMessage = (m: unknown) => queueMicrotask(() => page.onmessage({ data: structuredClone(m) }));
  servePort(worker);
  return workerPort(page, mod);
}

describe('the sample of the part as it lies there', { skip: !process.env.CK_WASM }, () => {
  it('makes later samples small, and the showing kernel reads them after it', async () => {
    const mod = new WebAssembly.Module(readFileSync(process.env.CK_WASM!));
    const part = JSON.parse(readFileSync(new URL('../../../apps/cad/public/samples/bench-heat_sink.ckpart', import.meta.url), 'utf8')) as Doc;
    const at = (d: number): Doc => ({ ...part, features: part.features.map((f: Feat) => (f.type === 'extrude' && typeof f.depth === 'number' && f.id === deep ? { ...f, depth: f.depth + d } : f)) });
    const deep = part.features.find((f: Feat) => f.type === 'extrude' && typeof f.depth === 'number')!.id;
    const pool = new Pool([pair(mod), pair(mod)]), front = new WasmKernel(mod);
    expect((await pool.warm(part)).ok).toBe(true);
    const zero = pool.sampleOf(part)!, parts = [at(1), at(2)];
    await Promise.all(parts.map((p) => pool.call({ type: 'regen', tag: 'pull', part: p })));
    expect(front.call({ type: 'liveImport', path: 'p', s: 0 }, zero.data).ok).toBe(true);
    for (const [i, p] of parts.entries()) {
      const x = pool.sampleOf(p)!;
      expect(x.topo).toBe(zero.topo);
      expect(x.data.length).toBeLessThan(zero.data.length / 4);
      expect(front.call({ type: 'liveImport', path: 'p', s: i + 1 }, x.data).ok).toBe(true);
    }
    expect(front.call({ type: 'liveFrame', path: 'p', s: 1.4 }).result?.kind).toBe('replay');

    // a kernel without the first sample refuses the small block: it does not count as there
    const worker: Port = { call: () => new Promise(() => {}), make: () => new Promise(() => {}) };
    const plan = { face: 'f', range: [-9, 9], can: () => true, docAt: () => parts[0] } as unknown as Plan;
    const live = new LivePull({ front: new WasmKernel(mod), workers: [worker], plan, reach: 5, seeds: [{ ...pool.sampleOf(parts[0])!, s: 1 }] });
    void live.grab();
    await new Promise((r) => setTimeout(r, 60));
    expect(live.samples).not.toContain(1);
    live.close();
  }, 30000);
});
