// Pattern / transform panel options on the real kernel (UX audit 24 Dec): the edits the forms write, applied to a part and checked by geometry.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { patchAxisChoice, patchAxisPart } from './patternRules';
import { splitFlipPatch } from './optionRules';

const WASM = process.env.CK_WASM;
type W = Record<string, unknown>;
type Kernel = Awaited<ReturnType<typeof createWorkerKernel>>;
let kernel: Kernel | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });
const pt = (id: string, x: number, y: number) => ({ id, x, y });
// a 100 x 100 plate, 10 thick (kernel y 0..10; sketch (x, y) on Top is world (x, *, -y)), a 3 mm hole at (sx, sy)
const plate = (sx: number, sy: number): W[] => [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [pt('a', 0, 0), pt('b', 100, 0), pt('c', 100, 100), pt('d', 0, 100)], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
  { type: 'sketch', id: 'F3', plane: { kind: 'std', id: 'top' }, points: [pt('c', sx, sy)], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 3 }], constraints: [] },
  { type: 'extrude', id: 'F4', op: 'cut', sketch: 'F3', end: 'through', flip: true },
];
const merge = (eff: W, p: W): W => { const o: W = { ...eff, ...p }; for (const k of Object.keys(o)) if (o[k] === null) delete o[k]; return o; };
let n = 0;
async function run(features: W[], holesAt: Array<[number, number]> = []) {
  kernel ??= await createWorkerKernel(WASM!);
  const tag = 'pp' + n++;
  const r = await kernel.request({ type: 'regen', tag, part: { format: 'ck-part', version: 1, name: 'p', features } });
  const m = await kernel.request({ type: 'massProps', tag, bodies: true });
  const pr = holesAt.length ? await kernel.request({ type: 'probe', tag, points: holesAt.map(([x, y]) => [x, 5, -y]) }) : null;
  const inside = (((pr?.result as { points?: unknown[] } | null)?.points ?? []) as Array<{ inside: unknown }>).map((p) => p.inside);
  return {
    errors: (r.result as { errors: Array<[string, { code: string }]> }).errors.map(([id, e]) => `${id}:${e.code}`),
    bodies: ((m.result as { bodies: Array<{ name: string | null; volume: number }> }).bodies).map((b) => [b.name, Math.round(b.volume)]),
    holes: holesAt.filter((_, i) => inside[i] === false),
  };
}

describe.skipIf(!WASM)('pattern and transform panels on the real kernel', () => {
  it('Split, Swap the sides: the plane stays 4 mm up and the halves swap names (a bare flip moved the plane off the part: cutNoEffect)', async () => {
    const split: W = { type: 'split', id: 'F5', plane: { kind: 'std', id: 'top' }, offset: 4, names: ['Base', 'Lid'] };
    const plain = await run([...plate(10, 10), split]);
    expect(plain.errors).toEqual([]);
    const bare = await run([...plate(10, 10), { ...split, flip: true }]);
    expect(bare.errors).toEqual(['F5:cutNoEffect']);   // what the old checkbox wrote
    const swapped = await run([...plate(10, 10), merge(split, splitFlipPatch(split, true))]);
    expect(swapped.errors).toEqual([]);
    const vol = (r: typeof plain, name: string) => r.bodies.find(([b]) => b === name)?.[1];
    expect(vol(swapped, 'Base')).toBe(vol(plain, 'Lid'));
    expect(vol(swapped, 'Lid')).toBe(vol(plain, 'Base'));
  }, 120_000);
  it('Circular pattern, Direction and point: a typed -Y turns the copies the other way from the Y axis', async () => {
    const c0: W = { type: 'cpattern', id: 'F5', seeds: ['F4'], count: 2, angle: 90, equal: false };
    let c = merge(c0, patchAxisChoice(c0, 'y'));
    c = merge(c, patchAxisPart(c, 'point', 0, 50));
    c = merge(c, patchAxisPart(c, 'point', 2, -50));
    const probe: Array<[number, number]> = [[50, 20], [80, 50], [20, 50]];
    expect((await run([...plate(50, 20), c], probe)).holes).toEqual([[50, 20], [80, 50]]);
    const typed = merge(c, patchAxisPart(merge(c, patchAxisChoice(c, 'custom')), 'dir', 1, -1, true));
    expect((await run([...plate(50, 20), typed], probe)).holes).toEqual([[50, 20], [20, 50]]);
  }, 120_000);
});
