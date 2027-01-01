import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Queue, TOO_LONG } from './queue';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** `took[name]` = seconds for the history, and for the solid alone. */
function setup(took: Record<string, [number, number] | 'throws'>, lanes: number) {
  const log: string[] = [], done: Record<string, unknown> = {};
  let restarts = 0;
  const q = new Queue<string, string>({
    worker: () => ({
      open: (job, noHistory) => new Promise((ok, no) => { const t = took[job]; if (t === 'throws') no(new Error('broken')); else setTimeout(() => ok(noHistory ? `solid: ${noHistory}` : 'full'), t[noHistory ? 1 : 0] * 1000); }),
      restart: () => { restarts++; },
    }),
    started: (j) => log.push(j), done: (j, r) => { done[j] = r; }, postponed: (j) => log.push(`later ${j}`), limits: { first: 8, history: 30, solid: 20 },
  }, lanes);
  return { q, log, done, restarts: () => restarts };
}

describe('files in the queue', () => {
  it('a file that takes long lets the others go first, then becomes its exact solid with the reason', async () => {
    const s = setup({ slow: [500, 2], quick: [1, 1], last: [1, 1] }, 1);
    s.q.add(['slow', 'quick', 'last']);
    await vi.advanceTimersByTimeAsync(10_500);
    expect(s.done).toEqual({ quick: 'full', last: 'full' });
    expect(s.log).toEqual(['slow', 'later slow', 'quick', 'last', 'slow']);
    await vi.advanceTimersByTimeAsync(33_000);
    expect(s.done.slow).toBe(`solid: ${TOO_LONG(30)}`); expect(s.restarts()).toBe(2);
  });
  it('one that needs more than the first try and less than the limit still gets its history', async () => {
    const s = setup({ slow: [20, 2], slower: [25, 2], quick: [1, 1] }, 1);
    s.q.add(['slow', 'slower', 'quick']);
    await vi.advanceTimersByTimeAsync(80_000);
    expect(s.done).toEqual({ slow: 'full', slower: 'full', quick: 'full' });
  });
  it('with a second place the others do not wait at all', async () => {
    const s = setup({ slow: [500, 500], a: [1, 1], b: [1, 1] }, 2);
    s.q.add(['slow', 'a', 'b']);
    expect(s.log).toEqual(['slow', 'a']);
    await vi.advanceTimersByTimeAsync(2_500);
    expect(s.done).toEqual({ a: 'full', b: 'full' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.done.slow).toEqual({ failed: 'it was not opened within 50 seconds' });
  });
  it('a file that breaks its worker does not stop the queue', async () => {
    const s = setup({ bad: 'throws', a: [1, 1] }, 1);
    s.q.add(['bad']); s.q.add(['a']);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(s.done).toEqual({ bad: { failed: 'broken' }, a: 'full' });
  });
});
