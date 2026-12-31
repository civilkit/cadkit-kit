// The stress solver in its own worker: its memory is given back when the worker is ended, and a crash cannot take the kernel with it.
import type { Answer } from './store';
import type { StressRequest } from './request';

interface Exports { memory: WebAssembly.Memory; alloc(n: number): number; analyse(p: number, n: number): number; result_len(): number; release(p: number, n: number): void }

self.onmessage = async (ev: MessageEvent<{ url: string; request: StressRequest }>) => {
  try {
    const x = (await WebAssembly.instantiate(await (await fetch(ev.data.url)).arrayBuffer(), {})).instance.exports as unknown as Exports;
    const body = new TextEncoder().encode(JSON.stringify(ev.data.request)), p = x.alloc(body.length);
    new Uint8Array(x.memory.buffer, p, body.length).set(body);
    const r = x.analyse(p, body.length);
    self.postMessage(JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, r, x.result_len()))) as Answer);
  } catch (e) {
    self.postMessage({ ok: false, error: { code: 'crashed', message: e instanceof Error ? e.message : String(e) } } satisfies Answer);
  }
};
