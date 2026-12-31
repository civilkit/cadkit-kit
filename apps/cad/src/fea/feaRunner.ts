// Runs one analysis at a time. The app's runner starts a worker per run; tests give the store a fake.
import type { FeaRefusal, FeaResult, FeaSetup, FeaSurface } from './types';

export interface FeaRunner {
  run(surface: FeaSurface, setup: FeaSetup): Promise<FeaResult | FeaRefusal>;
  /** End the run in progress; its promise answers the refusal `cancelled`. */
  cancel(): void;
}

export interface FeaWorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage(m: unknown): void;
  terminate(): void;
}

const refuse = (code: string, message = ''): FeaRefusal => ({ ok: false, error: { code, message, faces: [] } });
const defaultWorker = (): FeaWorkerLike => new Worker(new URL('./fea.worker.ts', import.meta.url), { type: 'module' }) as unknown as FeaWorkerLike;

export function workerRunner(wasmUrl: () => string, make: () => FeaWorkerLike = defaultWorker): FeaRunner {
  let stop: (() => void) | null = null;
  return {
    cancel: () => stop?.(),
    run(surface, setup) {
      stop?.();
      return new Promise((resolve) => {
        let w: FeaWorkerLike;
        try { w = make(); } catch (e) { resolve(refuse('engine_failure', (e as Error).message)); return; }
        const done = (r: FeaResult | FeaRefusal) => { stop = null; w.terminate(); resolve(r); };
        stop = () => done(refuse('cancelled'));
        w.onmessage = (e: MessageEvent) => {
          const m = e.data as { reply?: FeaResult | FeaRefusal; missing?: string; failed?: string };
          done(m.reply ?? (m.missing !== undefined ? refuse('module_missing', m.missing) : refuse('engine_failure', m.failed)));
        };
        w.onerror = (e) => done(refuse('engine_failure', (e as { message?: string }).message ?? 'worker error'));
        w.postMessage({ url: wasmUrl(), surface, setup });
      });
    },
  };
}
