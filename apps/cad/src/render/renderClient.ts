// Start a render in a module worker and get the PNG back, or cancel it (the worker is terminated: Jolteon cannot be stopped from inside).
export interface RenderRequest { glb: ArrayBuffer; alias: string; script: string }
export type RenderReply = { ok: true; png: Uint8Array; renderMs: number; memoryMb: number } | { ok: false; message: string };
export type RenderOutcome = RenderReply | { ok: false; cancelled: true; message: string };

/** What a render needs of a worker, so a test can stand one in. */
export interface RenderWorker { postMessage(m: RenderRequest, t: Transferable[]): void; terminate(): void; onmessage: ((e: { data: RenderReply }) => void) | null; onerror: ((e: { message?: string }) => void) | null }

const defaultWorker = (): RenderWorker => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }) as unknown as RenderWorker;

export function startRender(req: { glb: Uint8Array; alias: string; script: string }, spawn: () => RenderWorker = defaultWorker): { done: Promise<RenderOutcome>; cancel(): void } {
  let finish: (r: RenderOutcome) => void = () => {};
  const done = new Promise<RenderOutcome>((res) => { finish = res; });
  const w = spawn();
  let over = false;
  const end = (r: RenderOutcome) => { if (over) return; over = true; w.terminate(); finish(r); };
  w.onmessage = (e) => end(e.data);
  w.onerror = (e) => end({ ok: false, message: e.message || 'the render worker failed (out of memory?)' });
  const glb = req.glb.slice().buffer as ArrayBuffer;
  w.postMessage({ glb, alias: req.alias, script: req.script }, [glb]);
  return { done, cancel: () => end({ ok: false, cancelled: true, message: 'cancelled' }) };
}
