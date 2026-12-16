// The kernel features that reached the app in 0.8.46: extend shapes on a spline sheet, variable fillet law and radius points, and their refusals.
// Synthetic parts only. Needs a kernel wasm from the kernel main that has them (CK_WASM), like the other *.kernel.test files.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';

type Wire = Record<string, unknown>;
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function build(features: Wire[]): Promise<{ errors: Array<{ id: string; code: string; params?: Wire }>; volume: number }> {
  const s = await Session.open({ ...emptyPart('T'), features, seq: features.length + 1 } as unknown as PartDoc);
  sessions.push(s);
  const errors = (await s.regenReport()).errors.map((e) => { const [id, err] = e as unknown as [string, { code: string; params?: Wire }]; return { id, code: err.code, params: err.params }; });
  const volume = errors.length ? 0 : ((await s.massProps()) as { volume: number }).volume;
  return { errors, volume };
}

/** A domed 5 x 5 bicubic sheet, 30 mm square, with its first row of control points at x = x0. */
const sheet = (id: string, x0 = 0): Wire => ({
  type: 'surfacePatch', id,
  points: [[0, 1, 2, 1, 0], [1, 3, 4, 3, 1], [2, 4, 6, 4, 2], [2, 4, 5, 4, 2], [1, 2, 3, 2, 1]].map((row, i) => row.map((z, j) => [x0 + 7.5 * i, 7.5 * j, z])),
});
const extend = (id: string, on: string, x0: number, shape: string | undefined): Wire => ({ type: 'extend', id, edges: [{ faces: [`${on}.S.top`], at: [x0, 15, 2] }], distance: 6, ...(shape ? { shape } : {}) });

/** A 40 x 20 x 20 box (sketch F1, extrude F2) whose top front edge F3 rounds as a variable fillet; the removed volume is returned. */
async function removedByVariableFillet(extra: Wire): Promise<{ errors: Array<{ id: string; code: string }>; removed: number }> {
  const box: Wire[] = [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'p0', x: 0, y: -60 }, { id: 'p1', x: 40, y: -60 }, { id: 'p2', x: 40, y: -40 }, { id: 'p3', x: 0, y: -40 }],
      entities: [{ type: 'line', id: 'e1', p1: 'p0', p2: 'p1' }, { type: 'line', id: 'e2', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e3', p1: 'p2', p2: 'p3' }, { type: 'line', id: 'e4', p1: 'p3', p2: 'p0' }], constraints: [] },
    { type: 'extrude', id: 'F2', op: 'newBody', body: 'Box', sketch: 'F1', end: 'blind', depth: 20 },
  ];
  const plain = await build(box);
  const r = await build([...box, { type: 'fillet', id: 'F3', filletType: 'variable', radius: 1, edges: [{ faces: ['F2.C1', 'F2.S.e1'], at: [2, -60, 20] }], ...extra }]);
  return { errors: r.errors, removed: plain.volume - r.volume };
}
const K90 = 1 - Math.PI / 4;

describe('extend shapes on a spline sheet', { skip: !process.env.CK_WASM }, () => {
  it.each([['same', undefined], ['linear', 'linear'], ['reflective', 'reflective']])('shape %s builds', async (_n, shape) => {
    const r = await build([sheet('F1'), extend('F2', 'F1', 0, shape)]);
    expect(r.errors).toEqual([]);
  }, 120_000);
  it('a saved soft shape still builds (the editor does not offer it)', async () => {
    expect((await build([sheet('F1'), extend('F2', 'F1', 0, 'soft')])).errors).toEqual([]);
  }, 120_000);
  it('a shape other than same on a flat sheet is refused with notImplemented, the case named in `what`', async () => {
    const r = await build([
      { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'p0', x: 0, y: 0 }, { id: 'p1', x: 40, y: 0 }, { id: 'p2', x: 40, y: 20 }, { id: 'p3', x: 0, y: 20 }],
        entities: [{ type: 'line', id: 'e1', p1: 'p0', p2: 'p1' }, { type: 'line', id: 'e2', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e3', p1: 'p2', p2: 'p3' }, { type: 'line', id: 'e4', p1: 'p3', p2: 'p0' }], constraints: [] },
      { type: 'surfacePlanar', id: 'F2', sketch: 'F1' },
      { type: 'extend', id: 'F3', edges: [{ faces: ['F2.P'], at: [20, 0, 0] }], distance: 5, shape: 'linear' },
    ]);
    expect(r.errors.map((e) => e.code)).toEqual(['notImplemented']);
    expect(String(r.errors[0].params?.what ?? '')).toMatch(/extend shape/i);   // the case is named in `what`; the app's notImplemented text reads it there
  }, 120_000);
});

describe('variable fillet law and radius points', { skip: !process.env.CK_WASM }, () => {
  it('linear radii 1 to 6 remove the closed-form volume', async () => {
    const r = await removedByVariableFillet({ radii: [1, 6] });
    expect(r.errors).toEqual([]);
    expect(r.removed).toBeCloseTo(K90 * 40 * (1 + 6 + 36) / 3, 3);
  }, 120_000);
  it('the smooth law removes a little more than linear for 1 to 6', async () => {
    const lin = await removedByVariableFillet({ radii: [1, 6] });
    const smooth = await removedByVariableFillet({ radii: [1, 6], radiusLaw: 'smooth' });
    expect(smooth.errors).toEqual([]);
    expect(smooth.removed).toBeGreaterThan(lin.removed);
  }, 240_000);
  it('an inner radius point (1 / 4 / 2) builds and removes about the piecewise-linear volume', async () => {
    const r = await removedByVariableFillet({ radii: [1, 2], points: [{ at: 0.5, radius: 4 }] });
    expect(r.errors).toEqual([]);
    expect(Math.abs(r.removed - 70.1033)).toBeLessThan(0.05);
  }, 120_000);
  it('two points closer than 0.001 of the edge are refused as invalidValue', async () => {
    const r = await removedByVariableFillet({ radii: [2, 2], points: [{ at: 0.5, radius: 3 }, { at: 0.5004, radius: 3 }] });
    expect(r.errors.map((e) => e.code)).toEqual(['invalidValue']);
  }, 120_000);
  it('a radius that changes too steeply between points is refused as blendUnsupported', async () => {
    const r = await removedByVariableFillet({ radii: [1, 1], points: [{ at: 0.45, radius: 1 }, { at: 0.5, radius: 5 }, { at: 0.55, radius: 1 }] });
    expect(r.errors.map((e) => e.code)).toEqual(['blendUnsupported']);
  }, 120_000);
});

describe('the default radius point of the editor', { skip: !process.env.CK_WASM }, () => {
  it('builds on a fillet with no points and with 1 / 4 / 2 mm points (the kernel does not refuse it)', async () => {
    const { addPoint } = await import('./optionRules');
    const none = { radii: [1, 6] as number[] };
    expect((await removedByVariableFillet({ ...none, ...addPoint(none) })).errors).toEqual([]);
    const some = { radii: [1, 2], points: [{ at: 0.5, radius: 4 }] };
    expect((await removedByVariableFillet({ ...some, ...addPoint(some) })).errors).toEqual([]);
  }, 120_000);
});
