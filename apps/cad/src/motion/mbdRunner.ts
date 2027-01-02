// One run, one worker: ended when the answer is in (which frees its memory) or when the run is cancelled.
import { t } from '../i18n';
import type { DynamicsRequest, RunReply } from './dynamics';

export interface MbdWorker {
  onmessage: ((ev: MessageEvent<{ ok: true; reply: RunReply } | { ok: false; error: string }>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage(m: unknown): void;
  terminate(): void;
}
const defaultWorker = (): MbdWorker => new Worker(new URL('./mbd.worker.ts', import.meta.url), { type: 'module' }) as unknown as MbdWorker;

export function mbdInWorker(request: DynamicsRequest, url: string, signal?: AbortSignal, make = defaultWorker): Promise<RunReply> {
  const worker = make();
  return new Promise<RunReply>((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new Error('aborted')));
    worker.onmessage = (ev) => (ev.data.ok ? resolve(ev.data.reply) : reject(new Error(ev.data.error)));
    worker.onerror = (ev) => reject(new Error(ev.message || t('motion.dynamics.noWorker')));
    worker.postMessage({ url: new URL(url, location.href).href, request });
  }).finally(() => worker.terminate());
}
