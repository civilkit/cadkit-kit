// The kernel posts a progress event now and then while a long `regen` runs (docs/regen-progress.md in the kernel repo; `request(msg, { onProgress })`
// of the browser kernel). This wraps the kernel the app opens so every regen's events move the running progress line (regenProfile.ts).
// A kernel without the feature never calls the listener, and its `request` ignores the second argument, so the wrapper is harmless there.
import { noteKernelProgress } from './regenProfile';

/** One event: `i` of `n` features are done (cache-resumed ones count), the feature about to run is `id` / `name`. */
export interface KernelProgressEvent { i: number; n: number; reused?: number; id?: string; name?: string; type?: string; ms?: number; phase?: string }

/** The line's feature name: the user's name when the feature has one, else its id. */
export const progressName = (p: KernelProgressEvent): string => (p.name && p.name.trim() ? p.name.trim() : p.id ?? '');

/** Hands one event to the progress line. Events with nothing usable are ignored. */
export function onKernelProgress(p: KernelProgressEvent): void {
  if (!p || !Number.isFinite(p.i) || !Number.isFinite(p.n) || p.n <= 0 || p.i < 0) return;
  noteKernelProgress(Math.min(p.i, p.n), p.n, progressName(p));
}

type Request = (msg: Record<string, unknown>, opts?: { onProgress?: (p: KernelProgressEvent) => void }) => Promise<unknown>;

/** The same kernel, whose `regen` calls also report progress to the line (the caller's own `onProgress`, if any, is kept). */
export function withKernelProgress<K extends { request(msg: Record<string, unknown>): Promise<unknown> }>(k: K): K {
  const raw = k.request as unknown as Request;
  // a Proxy, not a spread: the kernel may be a class instance (prototype methods, getters) and a copy would freeze or lose them
  const request = (msg: Record<string, unknown>, opts?: { onProgress?: (p: KernelProgressEvent) => void }) => msg.type === 'regen'
    ? raw.call(k, msg, { ...opts, onProgress: (p) => { try { opts?.onProgress?.(p); } finally { onKernelProgress(p); } } })
    : raw.call(k, msg, opts);
  return new Proxy(k, { get: (t, key) => (key === 'request' ? request : Reflect.get(t, key)) });
}
