// The skip list of a pattern against the real kernel (on kernel main since 553dd0af): runs with the wasm of CK_WASM, or the one named by CK_WASM_PATSKIP.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { toggleSkipPatch } from './patternRules';

const WASM = process.env.CK_WASM_PATSKIP ?? process.env.CK_WASM;
type Kernel = Awaited<ReturnType<typeof createWorkerKernel>>;
let kernel: Kernel | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });
const pt = (id: string, x: number, y: number) => ({ id, x, y });

// a 100 x 20 x 10 plate with a 4 mm pocket at the seed, patterned along x (spacing 10, 5 copies)
const part = (skip?: number[]) => ({ format: 'ck-part', version: 1, name: 'p', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [pt('a', 0, 0), pt('b', 100, 0), pt('c', 100, 20), pt('d', 0, 20)], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
  { type: 'sketch', id: 'F3', plane: { kind: 'std', id: 'front' }, points: [pt('c', 10, 10)], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 2 }], constraints: [] },
  { type: 'extrude', id: 'F4', op: 'cut', sketch: 'F3', end: 'through', flip: true },
  { type: 'lpattern', id: 'F5', seeds: ['F4'], dir: { kind: 'axis', axis: 'x' }, spacing: 10, count: 5, ...(skip ? { skip } : {}) },
] });

describe.skipIf(!WASM)('pattern skip against the real kernel', () => {
  const run = async (skip: number[] | undefined, tag: string) => {
    kernel ??= await createWorkerKernel(WASM!);
    const r = await kernel.request({ type: 'regen', tag, part: part(skip) });
    const m = await kernel.request({ type: 'massProps', tag });
    return { errors: (r.result as { errors: Array<[string, { code: string; params?: Record<string, unknown> }]> }).errors, volume: (m.result as { volume: number }).volume };
  };
  it('leaving copy 2 out leaves one hole fewer: the volume goes up by one hole, and the toggled list is what the kernel reads', async () => {
    const all = await run(undefined, 'sk-all'), one = await run([2], 'sk-one');
    expect(all.errors).toEqual([]); expect(one.errors).toEqual([]);
    const hole = Math.PI * 4 * 10;
    expect(one.volume - all.volume).toBeCloseTo(hole, 3);
    const patch = toggleSkipPatch({ type: 'lpattern', count: 5 }, 2) as { skip: number[] };
    expect(patch.skip).toEqual([2]);
  }, 120_000);
  it('a number out of range, the seed, a duplicate: the kernel refuses with invalidValue on skip (the app keeps numbers in range itself)', async () => {
    for (const [i, skip] of [[0, [0]], [1, [7]], [2, [1, 1]]] as Array<[number, number[]]>) {
      const r = await run(skip, `sk-bad${i}`);
      expect(r.errors.find(([id]) => id === 'F5')?.[1].code).toBe('invalidValue');
    }
  }, 120_000);
});
