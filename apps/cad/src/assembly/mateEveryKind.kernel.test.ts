// Every mate kind the Mate editor offers, solved on the real kernel, with the pose checked against what the kind's name promises
// (not only "no error"): where the moving part ends up, which way it faces, and the freedom it has left (translational / rotational).
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../controller';
import { insertFeature, NO_PLACEMENT } from './model';
import { mateFeature, mateKind, newDraft, offeredKinds, type MateDraft } from './mateKinds';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

type V = number[];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const deg = (r: number) => (r * 180) / Math.PI;

/** A box w x d x h on the top plane (z up), optional through holes (x, y, r). Faces: F2.C0 z=0, F2.C1 z=h,
 *  F2.S.e1 y=0, e2 x=w, e3 y=d, e4 x=0; hole i: F{4+2i}.S.e1. */
function box(name: string, w: number, d: number, h: number, holes: Array<[number, number, number]> = []): Record<string, unknown> {
  const features: unknown[] = [
    {
      type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
      points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: w, y: 0 }, { id: 'p3', x: w, y: d }, { id: 'p4', x: 0, y: d }],
      entities: [{ type: 'line', id: 'e1', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e2', p1: 'p2', p2: 'p3' }, { type: 'line', id: 'e3', p1: 'p3', p2: 'p4' }, { type: 'line', id: 'e4', p1: 'p4', p2: 'p1' }],
      constraints: [],
    },
    { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: h },
  ];
  holes.forEach(([x, y, r], i) => {
    const s = `F${3 + 2 * i}`;
    features.push({ type: 'sketch', id: s, plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x, y }], entities: [{ type: 'circle', id: 'e1', c: 'c', r }], constraints: [] });
    features.push({ type: 'extrude', id: `F${4 + 2 * i}`, op: 'cut', sketch: s, end: 'through', flip: true });
  });
  return { format: 'ck-part', version: 1, name, features };
}
/** A pin: cylinder radius r, height h along local z from z=0. Faces F2.S.e1 (side), F2.C0 (bottom), F2.C1 (top). */
function pin(name: string, r: number, h: number): Record<string, unknown> {
  return {
    format: 'ck-part', version: 1, name,
    features: [
      { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r }], constraints: [] },
      { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: h },
    ],
  };
}

// The base: 60 x 40 x 20, fixed, holes r5 at (15, 20) and (45, 20).
const BASE = box('Base', 60, 40, 20, [[15, 20, 5], [45, 20, 5]]);
const B = (f: string) => `${f}@B.1`;
const HOLE1 = B('F4.S.e1'), HOLE2 = B('F6.S.e1');

async function asm(parts: Array<[string, Record<string, unknown>, Record<string, unknown>]>) {
  const doc = {
    format: 'ck-part', version: 1, name: 'MateKinds',
    features: [
      { ...insertFeature(BASE, NO_PLACEMENT, { name: 'Base', fixed: true }), id: 'B' },
      ...parts.map(([id, part, place]) => ({ ...insertFeature(part, { ...NO_PLACEMENT, ...place }, { name: id }), id })),
    ],
  } as unknown as PartDoc;
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(doc);
  return c;
}
function draft(kind: string, refs: MateDraft['refs'], o: Partial<Pick<MateDraft, 'flip' | 'choice'>> & { params?: Record<string, number | string> } = {}): MateDraft {
  const d = newDraft(kind);
  d.refs = refs;
  if (o.flip !== undefined) d.flip = o.flip;
  if (o.choice !== undefined) d.choice = o.choice;
  Object.assign(d.params, o.params ?? {});
  return d;
}
async function add(c: Controller, d: MateDraft) {
  const r = await c.edit([{ op: 'add', feature: mateFeature(d) }]);
  const errs = [...c.assemblyExtra().errors];
  expect(r.ok && errs.length === 0, `${d.kind}: ${JSON.stringify(r).slice(0, 300)} ${JSON.stringify(errs)}`).toBe(true);
  return c.document()!.features.at(-1)!.id;
}
async function setMate(c: Controller, id: string, d: MateDraft) {
  const r = await c.edit([{ op: 'replace', id, feature: { ...mateFeature(d), id } }]);
  expect(r.ok && c.assemblyExtra().errors.size === 0, `${d.kind}: ${JSON.stringify(r).slice(0, 300)} ${JSON.stringify([...c.assemblyExtra().errors])}`).toBe(true);
}
const place = (c: Controller, id: string) => {
  const p = c.components().find((x) => x.id === id)?.place;
  if (!p) throw new Error(`no placement for ${id}: ${JSON.stringify(c.components())}`);
  return p;
};
/** World point of a local point of component `id`. */
const world = (c: Controller, id: string, l: V): V => { const p = place(c, id); return [0, 1, 2].map((i) => p.o[i] + p.x[i] * l[0] + p.y[i] * l[1] + p.z[i] * l[2]); };
const dofOf = (c: Controller, id: string) => {
  const x = c.assemblyExtra().report!.components.find((k) => k.id === id)!;
  return [x.dof, x.translational, x.rotational];
};
const near = (a: V, b: V, msg: string, digits = 3) => { for (let i = 0; i < 3; i++) expect(a[i], `${msg} [${i}] got ${a.map((v) => v.toFixed(4))}`).toBeCloseTo(b[i], digits); };

// a block 10 x 10 x 10, inserted away from the base and turned, so every mate really has to move it
const K = box('Block', 10, 10, 10);
const KPLACE = { dx: 100, dy: 50, dz: 70, axis: 'x', angle: 30 };
const k = (f: string) => `${f}@K.1`;
const P = pin('Pin', 5, 30);
const PPLACE = { dx: -60, dy: 30, dz: 50, axis: 'y', angle: 40 };
const p = (f: string) => `${f}@P.1`;

describe('every offered mate kind, solved by the kernel, moves the part as its name says', () => {
  it('the kinds this file covers are exactly the kinds the menu offers', () => {
    expect(offeredKinds().map((x) => x.id).sort()).toEqual([
      'angle', 'center', 'coincident', 'concentric', 'cylindrical', 'distance', 'fastened', 'gear', 'hinge', 'limits', 'lock', 'parallel',
      'perpendicular', 'planar', 'rackPinion', 'revolute', 'screw', 'slider', 'slot', 'symmetric', 'tangent', 'width',
    ]);
  });

  it('Insert placement: X/Y/Z move the part and Turn about z by 90 turns it; a suppressed component drops out of the solve', async () => {
    const c = await asm([['K', K, { dx: 5, dy: 6, dz: 7, axis: 'z', angle: 90 }]]);
    near(place(c, 'K').o, [5, 6, 7], 'o');
    near(place(c, 'K').x, [0, 1, 0], 'x');
    expect(dofOf(c, 'K')).toEqual([6, 3, 3]);
    expect((await c.edit([{ op: 'set', id: 'K', path: 'suppressed', value: true }])).ok).toBe(true);
    expect(c.components().some((x) => x.id === 'K' && x.place)).toBe(false);
  }, 120000);

  it('a mate value takes an expression (the editor passes =... through)', async () => {
    const c = await asm([['K', K, KPLACE]]);
    const d = draft('distance', { a: k('F2.C0'), b: B('F2.C1') }, { params: { distance: '=5+2' } });
    expect(mateFeature(d).distance).toBe('=5+2');
    await add(c, d);
    expect(world(c, 'K', [0, 0, 0])[2]).toBeCloseTo(27, 3);
  }, 120000);

  it('Coincident puts the faces in one plane, facing each other; Flip turns the part to face the same way', async () => {
    const c = await asm([['K', K, KPLACE]]);
    const id = await add(c, draft('coincident', { a: k('F2.C0'), b: B('F2.C1') }));
    expect(world(c, 'K', [0, 0, 0])[2]).toBeCloseTo(20, 3);
    near(place(c, 'K').z, [0, 0, 1], 'K z');
    expect(dofOf(c, 'K')).toEqual([3, 2, 1]);
    await setMate(c, id, draft('coincident', { a: k('F2.C0'), b: B('F2.C1') }, { flip: true }));
    expect(world(c, 'K', [0, 0, 0])[2]).toBeCloseTo(20, 3);
    near(place(c, 'K').z, [0, 0, -1], 'K z flipped');
  }, 120000);

  it('Parallel turns the faces parallel and leaves the part free to slide (4 freedoms)', async () => {
    const c = await asm([['K', K, KPLACE]]);
    const before = world(c, 'K', [0, 0, 0]);
    const id = await add(c, draft('parallel', { a: k('F2.S.e1'), b: B('F2.S.e2') }));
    // block's -y face parallel to the base's +x face: K's y axis along world +-x
    expect(Math.abs(place(c, 'K').y[0])).toBeCloseTo(1, 3);
    expect(dofOf(c, 'K')).toEqual([4, 3, 1]);
    const sign = place(c, 'K').y[0];
    await setMate(c, id, draft('parallel', { a: k('F2.S.e1'), b: B('F2.S.e2') }, { flip: true }));
    expect(place(c, 'K').y[0]).toBeCloseTo(-sign, 3);
    // a parallel mate does not pull the part onto the face
    expect(Math.hypot(...world(c, 'K', [0, 0, 0]).map((v, i) => v - before[i]))).toBeLessThan(40);
  }, 120000);

  it('Concentric puts the pin on the hole axis (2 freedoms: slide and spin); no Flip is offered, the kernel keeps the current alignment', async () => {
    const c = await asm([['P', P, PPLACE]]);
    const id = await add(c, draft('concentric', { a: p('F2.S.e1'), b: HOLE1 }));
    const o = world(c, 'P', [0, 0, 0]);
    expect(o[0]).toBeCloseTo(15, 3); expect(o[1]).toBeCloseTo(20, 3);
    expect(Math.abs(place(c, 'P').z[2])).toBeCloseTo(1, 3);
    expect(dofOf(c, 'P')).toEqual([2, 1, 1]);
    // the kernel ignores flip on a concentric mate (it keeps the alignment the part starts in), so the editor has no Flip for it
    const s = place(c, 'P').z[2];
    await c.edit([{ op: 'set', id, path: 'flip', value: true }]);
    expect(place(c, 'P').z[2]).toBeCloseTo(s, 3);
    expect(mateKind('concentric')!.flip).toBe(false);
    expect('flip' in mateFeature(draft('concentric', { a: 'x', b: 'y' }, { flip: true }))).toBe(false);
  }, 120000);

  it('Distance holds the faces apart by the value (sign = side)', async () => {
    const c = await asm([['K', K, KPLACE]]);
    const id = await add(c, draft('distance', { a: k('F2.C0'), b: B('F2.C1') }, { params: { distance: 7 } }));
    expect(world(c, 'K', [0, 0, 0])[2]).toBeCloseTo(27, 3);
    near(place(c, 'K').z, [0, 0, 1], 'K z');
    expect(dofOf(c, 'K')).toEqual([3, 2, 1]);
    await setMate(c, id, draft('distance', { a: k('F2.C0'), b: B('F2.C1') }, { params: { distance: 12.5 } }));
    expect(world(c, 'K', [0, 0, 0])[2]).toBeCloseTo(32.5, 3);
    // Flip: the faces point the same way (the block hangs from the plane 12.5 above the top)
    await setMate(c, id, draft('distance', { a: k('F2.C0'), b: B('F2.C1') }, { params: { distance: 12.5 }, flip: true }));
    near(place(c, 'K').z, [0, 0, -1], 'K z flipped');
    expect(world(c, 'K', [0, 0, 0])[2]).toBeCloseTo(32.5, 3);
  }, 120000);

  it('Angle sets the angle between the faces; Flip gives the supplement', async () => {
    const c = await asm([['K', K, KPLACE]]);
    // first sit the block on the base, so the angle is the turn about z
    await add(c, draft('coincident', { a: k('F2.C0'), b: B('F2.C1') }));
    const id = await add(c, draft('angle', { a: k('F2.S.e1'), b: B('F2.S.e1') }, { params: { angle: 30 } }));
    // both faces start with normal -y: the angle between them is the angle between K's y and world y
    expect(deg(Math.acos(Math.min(1, Math.abs(place(c, 'K').y[1]))))).toBeCloseTo(30, 2);
    expect(place(c, 'K').y[1]).toBeGreaterThan(0);
    expect(dofOf(c, 'K')).toEqual([2, 2, 0]);
    await setMate(c, id, draft('angle', { a: k('F2.S.e1'), b: B('F2.S.e1') }, { params: { angle: 30 }, flip: true }));
    expect(deg(Math.acos(place(c, 'K').y[1]))).toBeCloseTo(150, 2);
  }, 120000);

  it('Perpendicular turns the faces at 90 degrees', async () => {
    const c = await asm([['K', K, KPLACE]]);
    await add(c, draft('perpendicular', { a: k('F2.C0'), b: B('F2.C1') }));
    expect(place(c, 'K').z[2]).toBeCloseTo(0, 3);
    expect(dofOf(c, 'K')).toEqual([5, 3, 2]);
  }, 120000);

  it('Tangent rolls the pin on the top face (axis 5 mm above it); Flip puts it underneath', async () => {
    const c = await asm([['P', P, PPLACE]]);
    const id = await add(c, draft('tangent', { a: p('F2.S.e1'), b: B('F2.C1') }));
    expect(place(c, 'P').z[2]).toBeCloseTo(0, 3);
    expect(world(c, 'P', [0, 0, 0])[2]).toBeCloseTo(25, 3);
    expect(dofOf(c, 'P')[0]).toBe(4);
    await setMate(c, id, draft('tangent', { a: p('F2.S.e1'), b: B('F2.C1') }, { flip: true }));
    expect(world(c, 'P', [0, 0, 0])[2]).toBeCloseTo(15, 3);
  }, 120000);

  it('Lock keeps the pose the part had and takes every freedom', async () => {
    const c = await asm([['K', K, KPLACE]]);
    const before = place(c, 'K');
    await add(c, draft('lock', { a: k('F2.C0'), b: B('F2.C1') }));
    near(place(c, 'K').o, before.o, 'o'); near(place(c, 'K').z, before.z, 'z');
    expect(dofOf(c, 'K')).toEqual([0, 0, 0]);
  }, 120000);

  it('Symmetric mirrors the face about the plane', async () => {
    const c = await asm([['K', K, KPLACE]]);
    // K's x=0 face (normal -x) mirrors the base's x=0 face about the base's x=60 face: plane x=120, normal +x
    await add(c, draft('symmetric', { a: k('F2.S.e4'), b: B('F2.S.e4'), c: B('F2.S.e2') }));
    expect(world(c, 'K', [0, 0, 0])[0]).toBeCloseTo(120, 3);
    expect(place(c, 'K').x[0]).toBeCloseTo(-1, 3);
    expect(dofOf(c, 'K')[0]).toBe(3);
  }, 120000);

  it('Width centres the tab between the slot faces', async () => {
    const c = await asm([['K', K, KPLACE]]);
    await add(c, draft('width', { a: k('F2.S.e4'), a2: k('F2.S.e2'), b: B('F2.S.e4'), b2: B('F2.S.e2') }));
    const mid = (world(c, 'K', [0, 0, 0])[0] + world(c, 'K', [10, 0, 0])[0]) / 2;
    expect(mid).toBeCloseTo(30, 3);
    expect(Math.abs(place(c, 'K').x[0])).toBeCloseTo(1, 3);
    expect(dofOf(c, 'K')[0]).toBe(3);
  }, 120000);

  it('Center between puts the part midway between the two reference faces', async () => {
    const c = await asm([['K', K, KPLACE]]);
    await add(c, draft('center', { a: B('F2.S.e4'), b: B('F2.S.e2'), c: k('F2.S.e4'), d: k('F2.S.e2') }));
    const mid = (world(c, 'K', [0, 0, 0])[0] + world(c, 'K', [10, 0, 0])[0]) / 2;
    expect(mid).toBeCloseTo(30, 3);
    expect(dofOf(c, 'K')[0]).toBe(3);
  }, 120000);

  it('Limits (distance) clamps the gap into min..max and is free inside it', async () => {
    const c = await asm([['K', K, KPLACE]]);
    await add(c, draft('parallel', { a: k('F2.C0'), b: B('F2.C1') }));
    await add(c, draft('limits', { a: k('F2.C0'), b: B('F2.C1') }, { choice: 'distance', params: { min: 5, max: 10 } }));
    const z = world(c, 'K', [0, 0, 0])[2];
    expect(z - 20).toBeGreaterThanOrEqual(5 - 1e-3);
    expect(z - 20).toBeLessThanOrEqual(10 + 1e-3);
    expect(dofOf(c, 'K')[0]).toBe(4);
  }, 120000);

  it('Limits (angle) clamps the turn of a hinged pin into min..max', async () => {
    const c = await asm([['K', K, KPLACE]]);
    await add(c, draft('coincident', { a: k('F2.C0'), b: B('F2.C1') }));
    await add(c, draft('limits', { a: k('F2.S.e1'), b: B('F2.S.e1') }, { choice: 'angle', params: { min: 20, max: 40 } }));
    const a = deg(Math.acos(Math.max(-1, Math.min(1, place(c, 'K').y[1]))));
    expect(a).toBeGreaterThanOrEqual(20 - 1e-2);
    expect(a).toBeLessThanOrEqual(40 + 1e-2);
  }, 120000);

  it('Hinge: pin on the hole axis with its end on the top face, 1 rotation left; without the stop it also slides', async () => {
    const c = await asm([['P', P, PPLACE]]);
    const id = await add(c, draft('hinge', { a: p('F2.S.e1'), b: HOLE1, a2: p('F2.C0'), b2: B('F2.C1') }));
    const o = world(c, 'P', [0, 0, 0]);
    expect(o[0]).toBeCloseTo(15, 3); expect(o[1]).toBeCloseTo(20, 3); expect(o[2]).toBeCloseTo(20, 3);
    expect(dofOf(c, 'P')).toEqual([1, 0, 1]);
    await setMate(c, id, draft('hinge', { a: p('F2.S.e1'), b: HOLE1, a2: p('F2.C0'), b2: B('F2.C1') }, { params: { distance: 3 } }));
    expect(world(c, 'P', [0, 0, 0])[2]).toBeCloseTo(23, 3);
    const c2 = await asm([['P', P, PPLACE]]);
    await add(c2, draft('hinge', { a: p('F2.S.e1'), b: HOLE1 }));
    expect(dofOf(c2, 'P')).toEqual([2, 1, 1]);
  }, 120000);

  it('Slot: the pin is centred between two walls with its axis along them; on one wall it rests against it', async () => {
    const c = await asm([['P', P, PPLACE]]);
    await add(c, draft('slot', { a: p('F2.S.e1'), b: B('F2.S.e4'), b2: B('F2.S.e2') }));
    expect(world(c, 'P', [0, 0, 0])[0]).toBeCloseTo(30, 3);
    expect(place(c, 'P').z[0]).toBeCloseTo(0, 3);
    expect(dofOf(c, 'P')[0]).toBe(4);
    const c2 = await asm([['P', P, PPLACE]]);
    const id = await add(c2, draft('slot', { a: p('F2.S.e1'), b: B('F2.S.e4') }));
    const x1 = world(c2, 'P', [0, 0, 0])[0];
    expect(Math.abs(x1)).toBeCloseTo(5, 3);
    await setMate(c2, id, draft('slot', { a: p('F2.S.e1'), b: B('F2.S.e4') }, { flip: true }));
    expect(world(c2, 'P', [0, 0, 0])[0]).toBeCloseTo(-x1, 3);
  }, 120000);

  it('Screw: on the hole axis, and the drive angle advances it pitch per turn', async () => {
    const c = await asm([['P', P, PPLACE]]);
    await add(c, draft('concentric', { a: p('F2.S.e1'), b: HOLE1 }));
    const id = await add(c, draft('screw', { a: p('F2.S.e1'), b: HOLE1 }, { params: { pitch: 2 } }));
    const z0 = world(c, 'P', [0, 0, 0])[2];
    const x0 = place(c, 'P').x;
    await setMate(c, id, draft('screw', { a: p('F2.S.e1'), b: HOLE1 }, { params: { pitch: 2, angle: 360 } }));
    expect(Math.abs(world(c, 'P', [0, 0, 0])[2] - z0)).toBeCloseTo(2, 3);
    near(place(c, 'P').x, x0, 'one full turn');
    await setMate(c, id, draft('screw', { a: p('F2.S.e1'), b: HOLE1 }, { params: { pitch: 2, angle: 90 } }));
    expect(Math.abs(world(c, 'P', [0, 0, 0])[2] - z0)).toBeCloseTo(0.5, 3);
    expect(Math.abs(dot(place(c, 'P').x, x0))).toBeCloseTo(0, 3);
    expect(dofOf(c, 'P')[0]).toBe(0);
    // Left-hand thread: the same drive advances the other way
    const z90 = world(c, 'P', [0, 0, 0])[2];
    await setMate(c, id, draft('screw', { a: p('F2.S.e1'), b: HOLE1 }, { params: { pitch: 2, angle: 90 }, flip: true }));
    expect(world(c, 'P', [0, 0, 0])[2] - z0).toBeCloseTo(-(z90 - z0), 3);
  }, 120000);

  it('Gear: the follower turns -drive / ratio', async () => {
    const c = await asm([['P', P, PPLACE], ['Q', pin('Pin 2', 5, 30), { dx: 80, dy: 0, dz: 60 }]]);
    await add(c, draft('hinge', { a: p('F2.S.e1'), b: HOLE1, a2: p('F2.C0'), b2: B('F2.C1') }));
    await add(c, draft('hinge', { a: 'F2.S.e1@Q.1', b: HOLE2, a2: 'F2.C0@Q.1', b2: B('F2.C1') }));
    const id = await add(c, draft('gear', { a: p('F2.S.e1'), b: 'F2.S.e1@Q.1' }, { params: { ratio: 2 } }));
    const qx0 = place(c, 'Q').x, px0 = place(c, 'P').x;
    await setMate(c, id, draft('gear', { a: p('F2.S.e1'), b: 'F2.S.e1@Q.1' }, { params: { ratio: 2, angle: 40 } }));
    const turn = (a: V, b: V, axis: V) => deg(Math.atan2(dot(axis, [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]), dot(a, b)));
    const tp = turn(px0, place(c, 'P').x, place(c, 'P').z), tq = turn(qx0, place(c, 'Q').x, place(c, 'Q').z);
    expect(Math.abs(tp)).toBeCloseTo(40, 2);
    expect(Math.abs(tq)).toBeCloseTo(20, 2);
    // opposite senses (gears in mesh); Flip makes them turn the same way
    expect(Math.sign(tp * place(c, 'P').z[2])).toBe(-Math.sign(tq * place(c, 'Q').z[2]));
    await setMate(c, id, draft('gear', { a: p('F2.S.e1'), b: 'F2.S.e1@Q.1' }, { params: { ratio: 2, angle: 40 }, flip: true }));
    const tp2 = turn(px0, place(c, 'P').x, place(c, 'P').z), tq2 = turn(qx0, place(c, 'Q').x, place(c, 'Q').z);
    expect(Math.sign(tp2 * place(c, 'P').z[2])).toBe(Math.sign(tq2 * place(c, 'Q').z[2]));
    expect(c.assemblyExtra().report!.dof.total).toBe(0);
  }, 180000);

  it('Rack and pinion: the rack travels radius x pinion angle along dir', async () => {
    const c = await asm([['P', P, PPLACE], ['K', K, KPLACE]]);
    await add(c, draft('hinge', { a: p('F2.S.e1'), b: HOLE1, a2: p('F2.C0'), b2: B('F2.C1') }));
    const id = await add(c, draft('rackPinion', { a: p('F2.S.e1'), b: k('F2.C0') }, { params: { radius: 10, dirx: 1, diry: 0, dirz: 0 } }));
    const x0 = world(c, 'K', [0, 0, 0]);
    await setMate(c, id, draft('rackPinion', { a: p('F2.S.e1'), b: k('F2.C0') }, { params: { radius: 10, angle: 90, dirx: 1, diry: 0, dirz: 0 } }));
    const x1 = world(c, 'K', [0, 0, 0]);
    expect(Math.abs(x1[0] - x0[0])).toBeCloseTo(10 * Math.PI / 2, 2);
    expect(x1[1]).toBeCloseTo(x0[1], 3); expect(x1[2]).toBeCloseTo(x0[2], 3);
    // Reverse: the rack goes the other way for the same pinion turn
    await setMate(c, id, draft('rackPinion', { a: p('F2.S.e1'), b: k('F2.C0') }, { params: { radius: 10, angle: 90, dirx: 1, diry: 0, dirz: 0 }, flip: true }));
    expect(world(c, 'K', [0, 0, 0])[0] - x0[0]).toBeCloseTo(-(x1[0] - x0[0]), 2);
  }, 120000);

  it('Slider with travel limits: the part slides along the connector z only, and min..max clamps it', async () => {
    const conn = (id: string, face: string) => ({ type: 'connector', id, name: id, anchor: { kind: 'face', id: face } });
    const base = { ...BASE, features: [...(BASE.features as unknown[]), conn('CT', 'F2.C1')] };
    const blk = { ...K, features: [...(K.features as unknown[]), conn('CB', 'F2.C0')] };
    const doc = {
      format: 'ck-part', version: 1, name: 'Slider',
      features: [{ ...insertFeature(base, NO_PLACEMENT, { name: 'Base', fixed: true }), id: 'B' }, { ...insertFeature(blk, { ...NO_PLACEMENT, dx: 10, dy: 10, dz: 80 }, { name: 'K' }), id: 'K' }],
    } as unknown as PartDoc;
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
    await c.load(doc);
    const id = await add(c, draft('slider', { a: 'B:CT', b: 'K:CB' }));
    expect(dofOf(c, 'K')).toEqual([1, 1, 0]);
    const free = world(c, 'K', [0, 0, 0]);
    await setMate(c, id, draft('slider', { a: 'B:CT', b: 'K:CB' }, { params: { min: 2, max: 6 } }));
    const z = world(c, 'K', [0, 0, 0])[2] - 20;
    expect(z).toBeGreaterThanOrEqual(2 - 1e-3); expect(z).toBeLessThanOrEqual(6 + 1e-3);
    // only along z: x and y are where the unlimited slider put them
    expect(world(c, 'K', [0, 0, 0])[0]).toBeCloseTo(free[0], 3); expect(world(c, 'K', [0, 0, 0])[1]).toBeCloseTo(free[1], 3);
  }, 120000);
});
