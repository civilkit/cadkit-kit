// Run a tiled render in a pool of workers, one tile each, and join the tiles on a canvas (renderCompose.stitchTiles). Cancel terminates
// every worker (Jolteon cannot be stopped from inside a render). The tile scripts come from renderScene.planTiles.
import type { RenderWorker } from './renderClient';
import { canComposePng, stitchTiles, type TilePng } from './renderCompose';

/** One tile to render: the script (with the tile's shifted camera) and where its nominal rectangle sits in the traced frame. */
export interface PoolJob { script: string; x0: number; y0: number; x1: number; y1: number; margin: number; width: number; height: number }
export interface PoolRequest { glb: Uint8Array; alias: string; width: number; height: number; jobs: PoolJob[] }
export type PoolOutcome = { ok: true; png: Uint8Array; renderMs: number; memoryMb: number } | { ok: false; cancelled: true; message: string } | { ok: false; message: string };

const defaultWorker = (): RenderWorker => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }) as unknown as RenderWorker;

/** How many workers the tile pool may use here: one fewer than the cores (one stays for the page), at most 8, and only where PNGs can be
 *  decoded and joined (canComposePng). 1 means no pool: the whole frame renders in one worker as before. */
export function tileWorkers(): number {
  if (!canComposePng()) return 1;
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 1;
  return Math.max(1, Math.min(8, cores - 1));
}

/** Start one worker per job; when every tile is back, join them into the whole frame of width x height. A failed or cancelled tile ends
 *  the whole render and stops the other workers. */
export function startPoolRender(req: PoolRequest, spawn: () => RenderWorker = defaultWorker): { done: Promise<PoolOutcome>; cancel(): void } {
  let finish: (r: PoolOutcome) => void = () => {};
  const done = new Promise<PoolOutcome>((res) => { finish = res; });
  const workers: RenderWorker[] = [];
  const pngs: Array<Uint8Array | null> = req.jobs.map(() => null);
  let over = false, left = req.jobs.length, peakMb = 0;
  const started = Date.now();
  const end = (r: PoolOutcome) => { if (over) return; over = true; for (const w of workers) w.terminate(); finish(r); };
  req.jobs.forEach((job, i) => {
    const w = spawn();
    workers.push(w);
    w.onmessage = (e) => {
      if (over) return;
      const r = e.data;
      if (!r.ok) { end({ ok: false, message: r.message }); return; }
      pngs[i] = r.png;
      peakMb = Math.max(peakMb, r.memoryMb ?? 0);
      if (--left === 0) {
        const tiles: TilePng[] = req.jobs.map((j, k) => ({ png: pngs[k]!, x0: j.x0, y0: j.y0, x1: j.x1, y1: j.y1, margin: j.margin, width: j.width, height: j.height }));
        void stitchTiles(tiles, req.width, req.height).then((png) => {
          if (over) return;
          if (!png) { end({ ok: false, message: 'the rendered tiles could not be joined into one picture' }); return; }
          end({ ok: true, png, renderMs: Date.now() - started, memoryMb: peakMb });
        });
      }
    };
    w.onerror = (e) => end({ ok: false, message: e.message || 'the render worker failed (out of memory?)' });
    const glb = req.glb.slice().buffer as ArrayBuffer;   // every worker gets its own copy of the part
    w.postMessage({ glb, alias: req.alias, script: job.script }, [glb]);
  });
  return { done, cancel: () => end({ ok: false, cancelled: true, message: 'cancelled' }) };
}
