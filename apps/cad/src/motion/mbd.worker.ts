// A mechanism run in its own worker: modelling goes on meanwhile, and Cancel ends it.
import type { DynamicsRequest } from './dynamics';
import { solveMbd } from './mbdSolve';

self.onmessage = async (ev: MessageEvent<{ url: string; request: DynamicsRequest }>) => {
  try {
    self.postMessage({ ok: true, reply: await solveMbd(await (await fetch(ev.data.url)).arrayBuffer(), ev.data.request) });
  } catch (e) {
    self.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
