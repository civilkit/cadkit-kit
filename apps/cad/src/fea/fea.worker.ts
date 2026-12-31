// The stress analysis in its own worker: it blocks and can use hundreds of megabytes. The runner ends the worker after
// each run (or to cancel one), which gives the memory back.
import { analyse } from './solver';
import type { FeaSetup, FeaSurface } from './types';

const scope = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown): void };
scope.onmessage = async (e: MessageEvent<{ url: string; surface: FeaSurface; setup: FeaSetup }>) => {
  let wasm;
  try {
    const got = await fetch(e.data.url);
    if (!got.ok) throw new Error(`${got.status} ${e.data.url}`);
    wasm = (await WebAssembly.instantiate(await got.arrayBuffer(), {})).instance;
  } catch (err) { scope.postMessage({ missing: (err as Error).message }); return; }
  try { scope.postMessage({ reply: analyse(wasm, e.data.surface, e.data.setup) }); } catch (err) { scope.postMessage({ failed: (err as Error).message }); }
};
