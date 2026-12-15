// Runs one Jolteon render off the main thread (Jolteon's wasm is single threaded and blocks the thread for the whole render).
// Cancel is the caller terminating this worker; there is no progress from inside a render.
import { JOLTEON_WASM_URL as wasmUrl } from './jolteonAsset';
import { runJolteon } from './jolteonRun';
import type { RenderReply, RenderRequest } from './renderClient';

const post = (r: RenderReply, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: RenderReply, t: Transferable[]): void }).postMessage(r, transfer);

self.onmessage = async (e: MessageEvent<RenderRequest>) => {
  try {
    const wasm = await WebAssembly.compileStreaming(fetch(wasmUrl)).catch(async () => WebAssembly.compile(await (await fetch(wasmUrl)).arrayBuffer()));
    const r = await runJolteon(wasm, new Uint8Array(e.data.glb), e.data.alias, e.data.script);
    post({ ok: true, png: r.png, renderMs: r.renderMs, memoryMb: r.memoryMb }, [r.png.buffer as ArrayBuffer]);
  } catch (err) {
    post({ ok: false, message: (err as Error).message || String(err) });
  }
};
