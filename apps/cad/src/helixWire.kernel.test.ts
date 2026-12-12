import { afterEach, describe, expect, it } from 'vitest';
import { Session, type EditOp } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from './controller';
import { DEFAULT_WIRE, defaultWireDiameter, helixData, normalPlane, wireOps, type WireOptions } from './helixWire';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
async function world(d: PartDoc) {
  const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(d);
  return c;
}
const circleSketch = (id: string, plane: unknown, r: number) => ({ type: 'sketch', id, plane, points: [{ id: 'p1', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r }], constraints: [] });
const helix = (over: Record<string, unknown> = {}) => ({ type: 'helix', id: 'H', sketch: 'S0', definedBy: 'pitchRevs', pitch: 6, revolutions: 5, height: 30, startAngle: 0, leftHand: false, ...over });
const base = (sketchPlane: unknown, hx: Record<string, unknown> = {}, pre: unknown[] = []): PartDoc => ({ ...emptyPart('Spring'), features: [...pre, circleSketch('S0', sketchPlane, 10), helix(hx)] as never, seq: 10 });
const IDS = { plane: 'W1', sketch: 'W2', sweep: 'W3' }, NAMES = { plane: 'Wire plane', sketch: 'Wire profile', sweep: 'Spring' };
const wireFor = (c: Controller, o: Partial<WireOptions>, d: number, hx: Record<string, unknown> = {}, radius = 10): EditOp[] => {
  const fr = c.lastFrameOf('S0')!;
  const h = helixData(helix(hx), fr as never, [0, 0], radius)!;
  const opt = { ...DEFAULT_WIRE, on: true, ...o };
  return wireOps(opt, 'H', d, normalPlane(h, opt.at === 'end'), IDS, NAMES);
};
const len = (pitch: number, revs: number, r: number) => revs * Math.hypot(2 * Math.PI * r, pitch);
const vol = async (c: Controller) => (await c.massProps())?.volume as number;

describe('a solid spring from the Helix editor, real kernel', { skip: !process.env.CK_WASM }, () => {
  it('the wire can be previewed with the helix before Done: the preview builds, and the model is unchanged until it is committed', async () => {
    const c = await world(base({ kind: 'std', id: 'top' }));
    const before = c.document()!.features.length;
    const r = await c.preview([{ op: 'set', id: 'H', path: 'pitch', value: 8 } as EditOp, ...wireFor(c, { result: 'solid' }, 2.4)], 0);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    await c.cancelPreview();
    expect(c.document()!.features.length).toBe(before);
  });

  for (const hand of [false, true]) for (const at of ['start', 'end'] as const) {
    it(`${hand ? 'left' : 'right'}-handed, wire at the ${at}: valid solid, volume within 1% of the wire`, async () => {
      const d = 2.4;
      const c = await world(base({ kind: 'std', id: 'top' }, { leftHand: hand }));
      const circle = await world(base({ kind: 'std', id: 'top' }, { leftHand: hand }));
      const rc = await circle.commit(wireFor(circle, { at, result: 'solid' }, d, { leftHand: hand }));
      expect(rc.ok, JSON.stringify(rc)).toBe(true);
      const wc = Math.PI * (d / 2) ** 2 * len(6, 5, 10);
      expect(Math.abs((await vol(circle)) - wc) / wc).toBeLessThan(0.01);
      const r = await c.commit(wireFor(c, { at, result: 'solid', profile: 'polygon' }, d, { leftHand: hand }));
      expect(r.ok, JSON.stringify(r)).toBe(true);
      // the hexagon (across corners d): area 3/8 sqrt 3 d^2
      const v = await vol(c);
      const want = (3 / 8) * Math.sqrt(3) * d * d * len(6, 5, 10);
      expect(Math.abs(v - want) / want).toBeLessThan(0.01);
    });
  }
  it('profile only leaves a sketch on the plane and no solid', async () => {
    const c = await world(base({ kind: 'std', id: 'top' }));
    const r = await c.commit(wireFor(c, { result: 'profile' }, 2.4));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect((c.document()!.features as Array<{ type: string }>).map((f) => f.type)).toEqual(['sketch', 'helix', 'plane', 'sketch']);
  });
  it('editing the helix afterwards moves the spring with it', async () => {
    const c = await world(base({ kind: 'std', id: 'top' }));
    expect((await c.commit(wireFor(c, {}, 2.4))).ok).toBe(true);
    const e = await c.edit([{ op: 'set', id: 'H', path: 'pitch', value: 8 }, { op: 'set', id: 'H', path: 'revolutions', value: 4 }]);
    expect(e.ok, JSON.stringify(e)).toBe(true);
    const want = Math.PI * 1.2 ** 2 * len(8, 4, 10);
    expect(Math.abs((await vol(c)) - want) / want).toBeLessThan(0.01);
    const e2 = await c.edit([{ op: 'set', id: 'H', path: 'leftHand', value: true }]);
    expect(e2.ok).toBe(true);
    expect(Math.abs((await vol(c)) - want) / want).toBeLessThan(0.01);
  });
  it('a helix wound on a tilted plane (the owner case, a sketch on a tilted face) gives a valid spring', async () => {
    const tilt = { type: 'plane', id: 'T', mode: 'angle', base: { kind: 'std', id: 'top' }, axis: { kind: 'axis', axis: 'x' }, angle: 35 };
    const c = await world(base({ kind: 'feature', id: 'T' }, {}, [tilt]));
    const r = await c.commit(wireFor(c, {}, 2.4));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const want = Math.PI * 1.2 ** 2 * len(6, 5, 10);
    expect(Math.abs((await vol(c)) - want) / want).toBeLessThan(0.01);
  });
  it('a hexagon sweep on a tilted plane, and what a later change of pitch does to a placed profile', async () => {
    const tilt = { type: 'plane', id: 'T', mode: 'angle', base: { kind: 'std', id: 'top' }, axis: { kind: 'axis', axis: 'x' }, angle: 35 };
    const c = await world(base({ kind: 'feature', id: 'T' }, {}, [tilt]));
    const r = await c.commit(wireFor(c, { profile: 'polygon' }, 2.4));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const want = (3 / 8) * Math.sqrt(3) * 2.4 * 2.4 * len(6, 5, 10);
    expect(Math.abs((await vol(c)) - want) / want).toBeLessThan(0.01);
    // turns and height do not move the start: the sweep follows
    expect((await c.edit([{ op: 'set', id: 'H', path: 'revolutions', value: 3 }])).ok).toBe(true);
    // a new pitch tilts the helix at its start: the placed plane is no longer square to it and the kernel says so (the profile does not follow)
    const e = await c.edit([{ op: 'set', id: 'H', path: 'pitch', value: 7 }]);
    expect(e.ok).toBe(false);
    expect(JSON.stringify((e as { errors?: unknown }).errors)).toContain('sweepProfileNotNormal');
  });
  it('a helix sketched on a slanted face of a block (a bracket face): the circle wire and the sweep both build', async () => {
    const tri = { type: 'sketch', id: 'B1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 60, y: 0 }, { id: 'c', x: 0, y: 40 }],
      entities: [{ type: 'line', id: 'l1', p1: 'a', p2: 'b' }, { type: 'line', id: 'l2', p1: 'b', p2: 'c' }, { type: 'line', id: 'l3', p1: 'c', p2: 'a' }], constraints: [] };
    const wedge = { type: 'extrude', id: 'B2', op: 'add', sketch: 'B1', end: 'blind', depth: 50 };
    const c0 = await world({ ...emptyPart('Wedge'), features: [tri, wedge] as never, seq: 5 });
    const m = c0.bodyFaces()!;
    // the slanted face: the one whose normal is neither along x, y nor z
    let slanted = '';
    for (let t = 0; t < m.triFace.length && !slanted; t++) {
      const i = t * 9, n = [m.normals[i], m.normals[i + 1], m.normals[i + 2]];
      if (n.every((v) => Math.abs(v) > 0.2 || Math.abs(v) < 0.01) && n.filter((v) => Math.abs(v) > 0.2).length === 2) slanted = m.faceIds[m.triFace[t]];
    }
    expect(slanted).not.toBe('');
    for (const profile of ['circle', 'polygon'] as const) {
      const c = await world({ ...emptyPart('Wedge'), features: [tri, wedge, circleSketch('S0', { kind: 'face', id: slanted }, 6), helix({ pitch: 4, revolutions: 3 })] as never, seq: 9 });
      const before = await vol(c);
      const r = await c.commit(wireFor(c, { profile, result: 'solid', body: 'new' }, 1.4, { pitch: 4, revolutions: 3 }, 6));
      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(await vol(c)).toBeGreaterThan(0);
      expect(before).toBeGreaterThan(0);
    }
  });
  it('the default diameter makes a spring whose coils do not touch', () => {
    expect(defaultWireDiameter(6, 10)).toBeCloseTo(2.4, 5);
  });
});


describe('the Helix curve-only preview, real kernel', { skip: !process.env.CK_WASM }, () => {
  it('in a part with no solid the live preview draws the edited coil: pitch and revolutions change the curve, and Cancel goes back', async () => {
    const shown: Array<{ curves?: Array<{ id: string; pts: number[][] }> } | null> = [];
    const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view: { setBody(b: never) { shown.push(b); }, setHighlight() {}, setSketchEdit() {} }, kernel });
    await c.load(base({ kind: 'std', id: 'top' }));
    const last = () => shown.at(-1)?.curves?.find((k) => k.id === 'H')?.pts ?? [];
    const committed = last().length;
    expect(committed).toBeGreaterThan(0);
    const r1 = await c.preview([{ op: 'set', id: 'H', path: 'revolutions', value: 2 } as EditOp], 0);
    expect(r1.ok, JSON.stringify(r1)).toBe(true);
    const few = last().length;
    expect(few).toBeLessThan(committed);                       // 2 coils, not 5
    await c.preview([{ op: 'set', id: 'H', path: 'revolutions', value: 8 } as EditOp], 0);
    expect(last().length).toBeGreaterThan(committed);
    await c.preview([{ op: 'set', id: 'H', path: 'pitch', value: 12 } as EditOp], 0);
    const top = (pts: number[][]) => Math.max(...[0, 1, 2].map((a) => Math.max(...pts.map((p) => p[a]!)) - Math.min(...pts.map((p) => p[a]!))));   // the longest side of the curve's box: the coil's height
    expect(top(last())).toBeGreaterThan(50);                    // pitch 12 over the saved 5 coils is 60 high, the saved helix 30 (each preview starts from the saved model)
    await c.cancelPreview();
    expect(last().length).toBe(committed);
  });
});
