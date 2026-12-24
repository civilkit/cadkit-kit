// Every choice the Sheet metal and Frame panels offer, against the real kernel: each one changes the part the way its label says
// (bounding box, volume, flat size, bend list, cut list). Plate 100 x 60, steel 2 mm, k 0.44, bend radius 2 (panel audit, Dec 2026).
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';
import { lastFlat } from './model';
import { cutList, readFrames } from '../frame/frameLib';

type W = Record<string, unknown>;
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const part = (features: W[]): PartDoc => ({ ...emptyPart('Sheet'), features, seq: 99 }) as unknown as PartDoc;
const lines = (ids: string[][]) => ids.map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b }));
const rect = (id: string, x0: number, y0: number, x1: number, y1: number): W => ({ type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'p1', x: x0, y: y0 }, { id: 'p2', x: x1, y: y0 }, { id: 'p3', x: x1, y: y1 }, { id: 'p4', x: x0, y: y1 }],
  entities: lines([['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']]), constraints: [] });
const chain = (id: string, pts: Array<[number, number]>): W => ({ type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: pts.map(([x, y], i) => ({ id: 'q' + i, x, y })), entities: pts.slice(1).map((_, i) => ({ id: 'l' + (i + 1), type: 'line', p1: 'q' + i, p2: 'q' + (i + 1) })), constraints: [] });
const STEEL: W = { type: 'sheetRules', id: 'R1', name: 'Steel2', thickness: 2, kFactor: 0.44, bendRadius: 2, active: true };
const base = (rule: W = {}): W[] => [rect('S1', 0, 0, 100, 60), { ...STEEL, ...rule }, { type: 'baseFlange', id: 'B1', sketch: 'S1' }];
const flange = (extra: W = {}): W => ({ type: 'edgeFlange', id: 'E1', edges: [[50, 0, 2]], height: 20, ...extra });
const twoFlanges = (extra: W = {}): W => ({ type: 'edgeFlange', id: 'E1', edges: [[50, 0, 2], [100, 30, 2]], height: 20, ...extra });

async function build(features: W[]) {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(part(features));
  const s = sessions.at(-1)!;
  const rep = await s.regenReport();
  const facts = await s.facts();
  const volume = facts.solids ? (await s.massProps()).volume ?? null : null;
  const fp = lastFlat(await c.sheetMetal())?.flatPattern as { flatSize?: number[]; bends?: Array<{ direction: string; angleDeg: number; radius: number; length: number }> } | undefined;
  const frames = cutList(readFrames(await c.frameReports()));
  const sheet = await c.sheetMetal();
  return { errors: rep.errors.map(([id, e]) => `${id}:${e.code}`), box: facts.box!, volume: volume!, solids: facts.solids, flat: fp?.flatSize ?? null, bends: fp?.bends ?? [], frames, sheet };
}
const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;   // + 0 turns -0 into 0
const zRange = (b: { box: { min: number[]; max: number[] } }) => [r3(b.box.min[2]), r3(b.box.max[2])];

describe('Sheet metal options on the real kernel', { skip: !process.env.CK_WASM, timeout: 300000 }, () => {
  it('Base flange: Build on the other side puts the plate below the sketch', async () => {
    expect(zRange(await build(base()))).toEqual([0, 2]);
    expect(zRange(await build([rect('S1', 0, 0, 100, 60), STEEL, { type: 'baseFlange', id: 'B1', sketch: 'S1', flip: true }]))).toEqual([-2, 0]);
  });

  it('Edge flange: Height measured to the outer sharp, the inner sharp (+ thickness) and the end of the bend (differs past 90 degrees)', async () => {
    expect(zRange(await build([...base(), flange({ heightFrom: 'outer' })]))[1]).toBe(20);
    expect(zRange(await build([...base(), flange({ heightFrom: 'inner' })]))[1]).toBe(22);
    expect(zRange(await build([...base(), flange({ heightFrom: 'tangent' })]))[1]).toBe(20);   // at 90 degrees the bend ends at the outer sharp
    const outer135 = await build([...base(), flange({ heightFrom: 'outer', angle: 135 })]);
    const tangent135 = await build([...base(), flange({ heightFrom: 'tangent', angle: 135 })]);
    expect(Math.abs(tangent135.volume - outer135.volume)).toBeGreaterThan(1);
  });

  it('Edge flange: Flange position inside / outside / middle moves the bend by 0, t + r and half of it', async () => {
    const y = async (position: string) => r3((await build([...base(), flange({ position })])).box.min[1]);
    expect(await y('inside')).toBe(0);
    expect(await y('outside')).toBe(-4);
    expect(await y('middle')).toBe(-2);
  });

  it('Edge flange: the angle, Flip direction, the bend radius and a chained bend', async () => {
    const a45 = await build([...base(), flange({ angle: 45 })]);
    expect(a45.bends[0]).toMatchObject({ direction: 'up', angleDeg: 45 });
    expect(r3(a45.box.max[2])).toBe(15.556);
    const flip = await build([...base(), flange({ flip: true })]);
    expect(flip.bends[0]).toMatchObject({ direction: 'down' });
    expect(zRange(flip)).toEqual([-18, 2]);
    expect((await build([...base(), flange({ radius: 5 })])).bends[0].radius).toBe(5);
    const then = await build([...base(), flange({ then: [{ angle: 90, height: 10 }] })]);
    expect(then.bends).toHaveLength(2);
  });

  it('Edge flange width: a partial flange is as long as its length; relief none, rectangular (rule size) and a custom size cut more each time', async () => {
    const part40 = (relief?: unknown) => build([...base(), flange({ start: 20, length: 40, ...(relief !== undefined ? { relief } : {}) })]);
    const none = await part40('none');
    expect(none.bends[0].length).toBeCloseTo(40, 6);
    const rectangular = await part40('rectangular');
    const custom = await part40({ width: 4, depth: 6 });
    expect(none.volume - rectangular.volume).toBeGreaterThan(1);
    expect(rectangular.volume - custom.volume).toBeGreaterThan(1);
  });

  it('Rules: each corner relief shape gives a different corner; the gap between flanges and the k-factor count', async () => {
    const vols = new Set<number>();
    for (const cornerReliefShape of ['notch', 'round', 'rectangular', 'tear']) vols.add(r3((await build([...base({ cornerReliefShape }), twoFlanges()])).volume));
    expect(vols.size).toBe(4);
    const g05 = await build([...base({ gap: 0.5 }), twoFlanges()]);
    const g3 = await build([...base({ gap: 3 }), twoFlanges()]);
    expect(g05.volume - g3.volume).toBeGreaterThan(50);
    const k3 = await build([...base({ kFactor: 0.3 }), flange()]);
    const k5 = await build([...base({ kFactor: 0.5 }), flange()]);
    expect(k5.flat![1] - k3.flat![1]).toBeCloseTo((Math.PI / 2) * 0.2 * 2, 3);   // the allowance grows by pi/2 x dk x t
  });

  it('Hem: the gap (or the rule hem gap) is the inside radius, Flip folds it the other way', async () => {
    const hem = (extra: W = {}, rule: W = {}) => build([...base(rule), { type: 'hem', id: 'H', edges: [[50, 0, 2]], length: 10, ...extra }]);
    const closed = await hem();
    expect(closed.bends[0]).toMatchObject({ direction: 'down', angleDeg: 180 });
    expect((await hem({ gap: 4 })).bends[0].radius).toBe(4);
    expect((await hem({}, { hemGap: 4 })).bends[0].radius).toBe(4);
    const flip = await hem({ flip: true });
    expect(flip.bends[0].direction).toBe('up');
    expect(zRange(flip)[1]).toBeGreaterThan(2);
  });

  it('Fold: each line position moves the bend; Flip folds down; the fixed side chooses which part moves', async () => {
    const fold = (extra: W = {}) => build([...base(), chain('S2', [[40, -5], [40, 65]]), { type: 'fold', id: 'FO', line: { sketch: 'S2', curve: 'l1' }, angle: 90, ...extra }]);
    const xs = new Set<number>();
    for (const position of ['centerline', 'start', 'end', 'mould']) xs.add(r3((await fold({ position })).box.min[0]));
    expect(xs.size).toBe(4);
    expect((await fold({ flip: true })).bends[0].direction).toBe('down');
    const left = await fold({ fixed: [10, 30, 1] });
    expect(left.box.min[0]).toBe(0);   // the left part stays flat, the right part turns up
    expect(r3(left.box.max[0])).toBeLessThan(50);
  });

  it('Corner: a round removes (1 - pi/4) r^2 t, a chamfer d^2 t / 2', async () => {
    const plate = (await build(base())).volume;
    expect(plate - (await build([...base(), { type: 'sheetCorner', id: 'C', corners: [[100, 60, 2]], mode: 'round', radius: 6 }])).volume).toBeCloseTo(2 * 36 * (1 - Math.PI / 4), 3);
    expect(plate - (await build([...base(), { type: 'sheetCorner', id: 'C', corners: [[100, 60, 2]], mode: 'chamfer', distance: 6 }])).volume).toBeCloseTo(36, 3);
  });

  it('Contour flange: the lines used, Material on the other side and Extrude against the normal', async () => {
    const cf = (extra: W = {}) => build([chain('S1', [[0, 0], [0, 20], [30, 20]]), STEEL, { type: 'contourFlange', id: 'CF', sketch: 'S1', distance: 40, ...extra }]);
    expect(zRange(await cf())).toEqual([0, 40]);
    expect(zRange(await cf({ reverse: true }))).toEqual([-40, 0]);
    expect((await cf({ flip: true })).bends[0].direction).toBe('down');
    const one = await cf({ curves: ['l2'] });
    expect(one.bends).toHaveLength(0);
    expect(one.volume).toBeCloseTo(30 * 40 * 2, 3);
  });

  it('Printed hinge: valley and mountain fold opposite ways, the web position moves the fold, a round web has a radius', async () => {
    const H: W = { type: 'sheetRules', id: 'R1', name: 'Print', kind: 'printedHinge', thickness: 2, layerHeight: 0.2, active: true };
    const hinge = (extra: W = {}, rule: W = {}) => build([rect('S1', 0, 0, 100, 60), { ...H, ...rule }, { type: 'baseFlange', id: 'B1', sketch: 'S1' }, { type: 'hingeLine', id: 'HL', line: [[40, 0], [40, 60]], angle: 90, ...extra }]);
    expect((await hinge({ direction: 'valley' })).bends[0].direction).toBe('up');
    expect((await hinge({ direction: 'mountain' })).bends[0].direction).toBe('down');
    const xs = new Set<number>();
    for (const position of ['start', 'centerline', 'end']) xs.add(r3((await hinge({ position })).box.min[0]));
    expect(xs.size).toBe(3);
    expect((await hinge({}, { hingeShape: 'round' })).bends[0].radius).toBeGreaterThan(1);
  });
});

describe('Frame options on the real kernel', { skip: !process.env.CK_WASM, timeout: 300000 }, () => {
  const RECT = rect('F1', 0, 0, 600, 400);
  const frame = (profile: W, extra: W = {}) => build([RECT, { type: 'frame', id: 'FR', sketch: 'F1', profile, corner: 'mitre', ...extra }]);
  it('every section kind builds four members; a mitred tube is its section area times the centre line', async () => {
    const kinds: W[] = [{ kind: 'rectTube', w: 40, h: 20, t: 2 }, { kind: 'rect', w: 40, h: 20 }, { kind: 'roundTube', d: 40, t: 2 }, { kind: 'roundBar', d: 20 }, { kind: 'angle', w: 40, h: 30, t: 4 }, { kind: 'channel', w: 40, h: 60, tf: 4, tw: 3 }, { kind: 'ibeam', w: 50, h: 80, tf: 5, tw: 4 }];
    for (const k of kinds) { const b = await frame(k); expect(b.errors, String(k.kind)).toEqual([]); expect(b.solids).toBe(4); }
    expect((await frame(kinds[0])).volume).toBeCloseTo((40 * 20 - 36 * 16) * 2000, 1);
  });
  it('Corners: mitre cuts 45 degree ends, butt runs one member through; cope cuts the end to a round or open section it meets', async () => {
    const tube = { kind: 'rectTube', w: 40, h: 20, t: 2 };
    expect((await frame(tube)).frames.map((l) => [l.length, l.angles])).toEqual([[640, [45, 45]], [440, [45, 45]]]);
    expect((await frame(tube, { corner: 'butt' })).frames.map((l) => l.length)).toEqual([640, 600, 400, 360]);
    const ib = { kind: 'ibeam', w: 50, h: 80, tf: 5, tw: 4 };
    const butt = await frame(ib, { corner: 'butt' });
    const cope = await frame(ib, { corner: 'cope' });
    expect(cope.volume - butt.volume).toBeGreaterThan(1000);
  });
  it('Turn section: 90 degrees swaps the width and the height of a 40 x 20 bar', async () => {
    expect(zRange(await frame({ kind: 'rect', w: 40, h: 20 }))).toEqual([-10, 10]);
    expect(zRange(await frame({ kind: 'rect', w: 40, h: 20 }, { rotate: 90 }))).toEqual([-20, 20]);
  });
});
