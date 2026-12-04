import { afterEach, describe, expect, it, vi } from 'vitest';
import { onKernelProgress, progressName, withKernelProgress } from './kernelProgress';
import { progress, startProgress } from './regenProfile';

afterEach(() => { vi.useRealTimers(); progress.value = null; });

describe('kernel progress events', () => {
  it('the name is the user name, else the id', () => {
    expect(progressName({ i: 1, n: 2, id: 'F7', name: ' Upright L ' })).toBe('Upright L');
    expect(progressName({ i: 1, n: 2, id: 'F7', name: '' })).toBe('F7');
    expect(progressName({ i: 1, n: 2 })).toBe('');
  });
  it('an event moves the running line (resumed features count as done) and odd events are ignored', () => {
    vi.useFakeTimers();
    const h = startProgress(2828, 'kernel', 0, () => 0, undefined, true);
    vi.advanceTimersByTime(10);
    onKernelProgress({ i: 2400, n: 2828, reused: 2400, id: 'F2401', name: 'Bearing housing L' });
    expect(progress.value).toMatchObject({ done: 2400, total: 2828, name: 'Bearing housing L' });
    onKernelProgress({ i: Number.NaN, n: 10 });
    onKernelProgress({ i: 3, n: 0 });
    onKernelProgress({ i: -1, n: 10 });
    expect(progress.value).toMatchObject({ done: 2400 });
    onKernelProgress({ i: 9999, n: 2828 });   // never past the total
    expect(progress.value).toMatchObject({ done: 2828 });
    h.end();
  });
  it('wraps regen calls only, keeps the caller\'s own listener, and a kernel that never reports changes nothing', async () => {
    vi.useFakeTimers();
    const h = startProgress(10, 'kernel', 0, () => 0, undefined, true);
    vi.advanceTimersByTime(10);
    const seen: unknown[] = [];
    const calls: Array<{ msg: Record<string, unknown>; opts?: { onProgress?: (p: never) => void } }> = [];
    const kernel = { commit: 'x', request: async (msg: Record<string, unknown>, opts?: { onProgress?: (p: never) => void }) => { calls.push({ msg, opts }); opts?.onProgress?.({ i: 4, n: 10, name: 'A' } as never); return { ok: true }; }, close() {} };
    const k = withKernelProgress(kernel);
    expect(k.commit).toBe('x');
    await (k.request as (m: Record<string, unknown>, o?: unknown) => Promise<unknown>)({ type: 'regen' }, { onProgress: (p: unknown) => seen.push(p) });
    expect(seen).toHaveLength(1);
    expect(progress.value).toMatchObject({ done: 4, total: 10, name: 'A' });
    await k.request({ type: 'validate' });
    expect(calls[1]!.opts).toBeUndefined();   // other calls pass through untouched
    h.end();
  });
  it('a kernel that is a class instance keeps its prototype methods and live getters', async () => {
    class K { n = 1; get live() { return this.n; } async request(_m: Record<string, unknown>) { return this.live; } twice() { return this.n * 2; } }
    const inst = new K();
    const k = withKernelProgress(inst);
    inst.n = 5;
    expect(k.live).toBe(5);
    expect(k.twice()).toBe(10);
    expect(await k.request({ type: 'x' })).toBe(5);
  });
});
