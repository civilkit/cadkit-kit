// One analysis, one worker: ended when the answer is in, which is what frees the solver's memory.
import type { Answer } from './store';
import type { StressRequest } from './request';

export function analyseInWorker(request: StressRequest, url: string): Promise<Answer> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Answer>((resolve, reject) => {
    worker.onmessage = (ev: MessageEvent<Answer>) => resolve(ev.data);
    worker.onerror = (ev) => reject(new Error(ev.message));
    worker.postMessage({ url: new URL(url, location.href).href, request });
  }).finally(() => worker.terminate());
}
