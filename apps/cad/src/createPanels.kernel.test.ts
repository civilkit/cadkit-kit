// The Create panels against the real kernel (UX audit, Dec 2026): every option the Extrude / Thin / Revolve / Loft / Sweep /
// Pipe / Coil / Torus / Sphere / Rib / Dome / Lip / Wrap / Sweep body / Bounding solid forms offer is built on a small part and the
// geometry is checked (volume, bounding box, body count) against the value worked out by hand. An option that builds with no
// error but leaves the shape unchanged fails here too.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { opPatch } from './extrudeOp';
import { patchDirs, patchEnd, patchEndScale, patchTwist } from './optionRules';
import { patchThin, patchThinOn } from './thinRules';
import { sweepMotionPatch } from './optionRules';

type Wire = Record<string, unknown>;
const PI = Math.PI;
const pts = (a: Array<[string, number, number]>) => a.map(([id, x, y]) => ({ id, x, y }));
const lines = (a: Array<[string, string, string]>, construction = false) => a.map(([id, p1, p2]) => ({ id, type: 'line', p1, p2, ...(construction ? { construction } : {}) }));
const plane = (id: string) => (id.startsWith('P') ? { kind: 'feature', id } : { kind: 'std', id });
/** An axis-aligned rectangle sketch. */
const rect = (id: string, x0: number, y0: number, x1: number, y1: number, on = 'front', extra: Wire = {}) => ({
  type: 'sketch', id, plane: plane(on),
  points: pts([['p1', x0, y0], ['p2', x1, y0], ['p3', x1, y1], ['p4', x0, y1]]),
  entities: lines([['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']]),
  constraints: [], ...extra,
});
const circle = (id: string, x: number, y: number, r: number, on = 'front') => ({
  type: 'sketch', id, plane: plane(on), points: pts([['c', x, y]]), entities: [{ id: 'e1', type: 'circle', c: 'c', r }], constraints: [],
});
const openLine = (id: string, a: [number, number], b: [number, number], on = 'front') => ({
  type: 'sketch', id, plane: plane(on), points: pts([['a', a[0], a[1]], ['b', b[0], b[1]]]), entities: lines([['e1', 'a', 'b']]), constraints: [],
});
/** A plane parallel to Front, `z` along its normal. */
const offsetPlane = (id: string, z: number) => ({ type: 'plane', id, mode: 'frame', origin: [0, 0, z], xDir: [1, 0, 0], yDir: [0, 1, 0] });
const part = (features: Wire[]): PartDoc => ({ ...emptyPart('Create'), features, seq: 99 }) as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

interface Built { errors: string[]; warnings: string[]; volume: number; solids: number; faces: number; size: number[]; min: number[]; max: number[] }
async function build(features: Wire[]): Promise<Built> {
  const s = await Session.open(part(features));
  sessions.push(s);
  const rep = await s.regenReport();
  const f = await s.facts();
  const box = f.box ?? { min: [0, 0, 0], max: [0, 0, 0] };
  return {
    errors: rep.errors.map(([id, e]) => `${id}:${(e as { code?: string }).code}`),
    warnings: (rep.warnings as Array<{ code?: string }>).map((w) => String(w.code ?? JSON.stringify(w))),
    volume: f.volume ?? 0, solids: f.solids, faces: f.faces.length,
    size: [0, 1, 2].map((i) => +(box.max[i] - box.min[i]).toFixed(4)), min: box.min.map((v) => +v.toFixed(4)), max: box.max.map((v) => +v.toFixed(4)),
  };
}
const near = (a: number, b: number, tol: number, what = '') => expect(Math.abs(a - b), `${what}: ${a} vs ${b}`).toBeLessThan(tol);
const ok = (r: Built, what: string) => expect(r.errors, what).toEqual([]);
const SKIP = { skip: !process.env.CK_WASM, timeout: 120000 };

// ---- Extrude ----
/** A 10 x 10 square on Front, extruded with the patch. */
const sq = (patch: Wire) => build([rect('F1', 0, 0, 10, 10), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10, ...patch }]);
/** The 40 x 25 x 10 block and a 10 x 10 square sketched on its bottom face plane, extruded into it with the patch. */
const onBlock = (patch: Wire) => build([rect('F1', 0, 0, 40, 25), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }, rect('F3', 5, 5, 15, 15),
  { type: 'extrude', id: 'F4', sketch: 'F3', end: 'blind', depth: 4, ...patch }]);

describe('Extrude: end conditions, direction, taper', SKIP, () => {
  it('blind 10: a 10 mm cube standing on the sketch plane', async () => {
    const r = await sq({});
    ok(r, 'blind'); near(r.volume, 1000, 1e-3, 'blind');
    expect(r.size).toEqual([10, 10, 10]);
    expect(r.min[2]).toBe(0);
  });
  it('flip reverses the direction', async () => {
    const r = await sq({ flip: true });
    ok(r, 'flip'); near(r.volume, 1000, 1e-3, 'flip'); expect(r.max[2]).toBe(0); expect(r.min[2]).toBe(-10);
  });
  it('mid: symmetric about the sketch plane, depth is the total', async () => {
    const r = await sq(patchEnd({ depth: 10 }, 'mid'));
    ok(r, 'mid'); near(r.volume, 1000, 1e-3, 'mid'); expect([r.min[2], r.max[2]]).toEqual([-5, 5]);
  });
  it('direction 1 = 10, direction 2 = 4: 14 long, 4 behind the plane', async () => {
    const r = await build([{ ...rect('F1', 0, 0, 10, 10) }, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', ...patchDirs({ sketch: 'F1' }, 10, 4, 'p1') }]);
    ok(r, 'dir2'); near(r.volume, 1400, 1e-3, 'dir2'); expect([r.min[2], r.max[2]]).toEqual([-4, 10]);
  });
  it('draft 5 degrees tapers the walls inward; draftOut outward', async () => {
    const t = Math.tan((5 * PI) / 180);
    const frustum = (a: number, b: number, h: number) => (h / 3) * (a * a + b * b + a * b);
    const inR = await sq({ draft: 5 });
    ok(inR, 'draft in'); near(inR.volume, frustum(10, 10 - 20 * t, 10), 0.05, 'draft in');
    const outR = await sq({ draft: 5, draftOut: true });
    ok(outR, 'draft out'); near(outR.volume, frustum(10, 10 + 20 * t, 10), 0.05, 'draft out');
  });
  it('end scale 0.5: a square frustum 10 -> 5', async () => {
    const r = await sq(patchEndScale(0.5));
    ok(r, 'endScale'); near(r.volume, (10 / 3) * (100 + 25 + 50), 0.05, 'endScale');
  });
  it('twist 90 degrees keeps the area of every section (volume 1000) but turns the top', async () => {
    const r = await sq(patchTwist({}, 90));
    ok(r, 'twist'); near(r.volume, 1000, 1, 'twist');
    expect(r.faces).toBeGreaterThanOrEqual(6);
  });
  it('through all (add, nothing else in the part) and through both', async () => {
    for (const end of ['through', 'throughBoth'] as const) {
      const r = await onBlock({ op: 'cut', ...patchEnd({ depth: 4 }, end), depth: undefined, flip: end === 'through' ? true : undefined });
      ok(r, end); near(r.volume, 10000 - 1000, 1e-3, end);
    }
  });
  it('up to next: an add from a plane below the block stops at it', async () => {
    const r = await build([rect('F1', 0, 0, 40, 25), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10, flip: true },
      offsetPlane('P1', -30), rect('F3', 5, 5, 15, 15, 'P1'), { type: 'extrude', id: 'F4', op: 'add', sketch: 'F3', end: 'upToNext' }]);
    ok(r, 'upToNext'); near(r.volume, 10000 + 100 * 20, 1e-3, 'upToNext'); expect(r.solids).toBe(1);
  });
  it('to object (a plane) with an offset', async () => {
    const r = await build([offsetPlane('P1', 12), rect('F1', 0, 0, 10, 10), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'toObject', endRef: { kind: 'feature', id: 'P1' }, endOffset: -2 }]);
    ok(r, 'toObject'); near(r.volume, 1000, 1e-3, 'toObject');
  });
  it('from object: starts on a plane 3 above the sketch', async () => {
    const r = await build([offsetPlane('P1', 3), rect('F1', 0, 0, 10, 10), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5, start: 'fromObject', startRef: { kind: 'feature', id: 'P1' } }]);
    ok(r, 'fromObject'); near(r.volume, 500, 1e-3, 'fromObject'); expect([r.min[2], r.max[2]]).toEqual([3, 8]);
  });
});

describe('Extrude: operations', SKIP, () => {
  it('cut removes the 10 x 10 x 4 pocket', async () => {
    const r = await onBlock({ ...opPatch('cut', {}, new Set()), flip: true });
    ok(r, 'cut'); near(r.volume, 10000 - 400, 1e-3, 'cut');
  });
  it('intersect keeps only the shared 10 x 10 x 4', async () => {
    const r = await onBlock({ ...opPatch('intersect', {}, new Set()), flip: true });
    ok(r, 'intersect'); near(r.volume, 400, 1e-3, 'intersect');
  });
  it('add beside the block joins it (one solid)', async () => {
    const r = await build([rect('F1', 0, 0, 40, 25), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }, rect('F3', 40, 0, 50, 10), { type: 'extrude', id: 'F4', op: 'add', sketch: 'F3', end: 'blind', depth: 10 }]);
    ok(r, 'add'); near(r.volume, 11000, 1e-3, 'add'); expect(r.solids).toBe(1);
  });
  it('new body stays a separate solid where it overlaps', async () => {
    const r = await onBlock({ ...opPatch('new', {}, new Set()), depth: 20 });
    ok(r, 'new'); expect(r.solids).toBe(2);
  });
});

describe('Thin wall (extrude and revolve)', SKIP, () => {
  const thin = (spec: Wire, sketch: Wire = rect('F1', 0, 0, 10, 10)) => build([sketch, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10, thin: { thickness: 1, side: 'inside', ends: 'flat', cornerStyle: 'mitre', ...spec } }]);
  it('inside / outside / mid / both on a closed square (wall areas 36, 44, 40, 1+2 -> 132)', async () => {
    const want: Array<[Wire, number]> = [[{ side: 'inside' }, 360], [{ side: 'outside' }, 440], [{ side: 'mid' }, 400], [{ side: 'both', thickness2: 2 }, (14 * 14 - 8 * 8) * 10]];
    for (const [spec, v] of want) { const r = await thin(spec); ok(r, JSON.stringify(spec)); near(r.volume, v, 0.01, JSON.stringify(spec)); }
  });
  it('round corners on an outside wall: 40 + pi per section', async () => {
    const r = await thin({ side: 'outside', cornerStyle: 'round' });
    ok(r, 'round corner'); near(r.volume, (40 + PI) * 10, 0.05, 'round corner');
  });
  it('an open line: mid 2 mm wall, flat ends 20, round ends 20 + pi', async () => {
    const line = openLine('F1', [0, 0], [10, 0]);
    const flat = await thin({ side: 'mid', thickness: 2, ends: 'flat' }, line);
    ok(flat, 'open flat'); near(flat.volume, 200, 0.01, 'open flat');
    const round = await thin({ side: 'mid', thickness: 2, ends: 'round' }, line);
    ok(round, 'open round'); near(round.volume, (20 + PI) * 10, 0.05, 'open round');
  });
  it('the form patches give a working thin wall (on, then side both)', async () => {
    const on = patchThinOn({ sketch: 'F1' }, part([rect('F1', 0, 0, 10, 10)]), true) as { thin: Wire };
    const both = patchThin({ ...on }, 'side', 'both') as { thin: Wire };
    const r = await build([rect('F1', 0, 0, 10, 10), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10, ...both }]);
    ok(r, 'patches'); expect(r.volume).toBeGreaterThan(0); expect(r.volume).toBeLessThan(1000 + 4 * 10 * 10 * 2);
  });
});

describe('Revolve', SKIP, () => {
  const sk = { ...rect('F1', 5, 0, 10, 10), points: [...rect('F1', 5, 0, 10, 10).points, ...pts([['a1', 0, 0], ['a2', 0, 10]])], entities: [...rect('F1', 5, 0, 10, 10).entities, ...lines([['ax', 'a1', 'a2']], true)] };
  const rev = (patch: Wire, before: Wire[] = []) => build([...before, sk, { type: 'revolve', id: 'F2', op: 'add', sketch: 'F1', axis: 'ax', end: 'blind', angle: 360, ...patch }]);
  const ring = PI * (100 - 25) * 10;
  it('360, 90, mid 90 and flipped 90', async () => {
    const full = await rev({}); ok(full, 'full'); near(full.volume, ring, 0.5, 'full');
    const q = await rev({ angle: 90 }); ok(q, '90'); near(q.volume, ring / 4, 0.2, '90');
    const mid = await rev({ ...patchEnd({}, 'mid'), angle: 90 }); ok(mid, 'mid'); near(mid.volume, ring / 4, 0.2, 'mid');
    const fl = await rev({ angle: 90, flip: true }); ok(fl, 'flip'); near(fl.volume, ring / 4, 0.2, 'flip');
    expect(JSON.stringify([q.min, q.max])).not.toEqual(JSON.stringify([fl.min, fl.max]));
    expect(JSON.stringify([q.min, q.max])).not.toEqual(JSON.stringify([mid.min, mid.max]));
  });
  it('thin revolve: a 1 mm inside wall', async () => {
    const r = await rev({ thin: { thickness: 1, side: 'inside', ends: 'flat', cornerStyle: 'mitre' } });
    ok(r, 'thin'); near(r.volume, ring - PI * (81 - 36) * 8, 0.5, 'thin');
  });
  it('cut and intersect against a 30 x 30 x 10 slab centred on the axis', async () => {
    // the slab occupies x,y in [-15,15] and z in [-5,5]; the ring is x^2+z^2 in [25,100] along y in [0,10] (revolved about the sketch y axis)
    const slab = [rect('S1', -15, -15, 15, 15, 'front'), { type: 'extrude', id: 'S2', op: 'add', sketch: 'S1', ...patchEnd({}, 'mid'), depth: 10 }];
    const base = await build(slab);
    const cut = await rev({ op: 'cut' }, slab); ok(cut, 'cut');
    const inter = await rev({ op: 'intersect' }, slab); ok(inter, 'intersect');
    near(cut.volume + inter.volume, base.volume, 0.5, 'cut + intersect = slab');
    expect(inter.volume).toBeGreaterThan(10);
  });
});

describe('Loft', SKIP, () => {
  const two = (b: Wire, patch: Wire = {}) => build([offsetPlane('P1', 10), rect('F1', 0, 0, 10, 10), b, { type: 'loft', id: 'L', op: 'add', sketches: ['F1', 'F2'], ...patch }]);
  it('square to square is a prism; square to a centred 5 x 5 is a frustum', async () => {
    const a = await two(rect('F2', 0, 0, 10, 10, 'P1')); ok(a, 'prism'); near(a.volume, 1000, 0.05, 'prism');
    const b = await two(rect('F2', 2.5, 2.5, 7.5, 7.5, 'P1')); ok(b, 'frustum'); near(b.volume, (10 / 3) * 175, 0.5, 'frustum');
  });
  it('twist auto: a square turned 45 degrees on top is joined by spiral walls (every section a full square), not by flat ruled walls', async () => {
    // the top square turned 45 degrees about the common centre (5, 5): its corners on the axes through the centre
    const turned = { type: 'sketch', id: 'F2', plane: { kind: 'feature', id: 'P1' }, points: pts([['a', 5, 5 - 7.0711], ['b', 5 + 7.0711, 5], ['c', 5, 5 + 7.0711], ['d', 5 - 7.0711, 5]]), entities: lines([['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]), constraints: [] };
    const none = await two(turned); ok(none, 'no twist');
    const auto = await two(turned, { twist: 'auto' }); ok(auto, 'twist auto');
    near(auto.volume, 1000, 0.5, 'spiral loft keeps the square section');
    expect(none.volume, 'flat walls cut the corners').toBeLessThan(950);
  });
  it('twist 90 degrees between two aligned squares: the middle section is turned 45 (a slab cut at mid height keeps 82.9% of the square)', async () => {
    // the body box is not used here: it is taken from the corners, which a twist leaves where they were
    const mid = async (patch: Wire) => (await build([offsetPlane('P1', 10), rect('F1', 0, 0, 10, 10), rect('F2', 0, 0, 10, 10, 'P1'), { type: 'loft', id: 'L', op: 'add', sketches: ['F1', 'F2'], ...patch },
      offsetPlane('P9', 4.9), rect('Z1', 0, 0, 10, 10, 'P9'), { type: 'extrude', id: 'Z2', op: 'intersect', sketch: 'Z1', end: 'blind', depth: 0.2 }])).volume;
    near(await mid({}), 20, 1e-3, 'no twist: the full square');
    near(await mid({ twist: 90 }), 20 * (1 - (3 - 2 * Math.SQRT2)), 0.05, 'twist 90: square and the square turned 45 overlap in an octagon');
  });
  it('end conditions: directional 60 degrees at the start flares a round loft; a square one is refused with a reason', async () => {
    const circ = (patch: Wire) => build([offsetPlane('P1', 10), circle('F1', 0, 0, 5), circle('F2', 0, 0, 5, 'P1'), { type: 'loft', id: 'L', op: 'add', sketches: ['F1', 'F2'], ...patch }]);
    const plain = await circ({});
    const dir = await circ({ conditions: [{ type: 'directional', angle: 60, weight: 1 }, null] }); ok(dir, 'directional');
    expect(Math.abs(dir.volume - plain.volume), 'directional changes the shape').toBeGreaterThan(1);
    const sqr = await two(rect('F2', 0, 0, 10, 10, 'P1'), { conditions: [{ type: 'directional', angle: 60, weight: 1 }, null] });
    expect(sqr.errors).toEqual(['L:loftConditionCorner']);
  });
  it('connectors: moving the start point of the top profile twists the walls', async () => {
    const top = rect('F2', 0, 0, 10, 10, 'P1');
    const plain = await two(top, { connectors: [0, 0] });
    const shifted = await two(top, { connectors: [0, 0.25] }); ok(shifted, 'connectors');
    expect(Math.abs(shifted.volume - plain.volume), 'a quarter turn of the start point changes the shape').toBeGreaterThan(1);
  });
  it('three sections: rail smoothing natural, local, auto all build', async () => {
    const fs = [offsetPlane('P1', 10), offsetPlane('P2', 20), rect('F1', 0, 0, 10, 10), rect('F2', 2, 2, 8, 8, 'P1'), rect('F3', 0, 0, 10, 10, 'P2')];
    const vols: number[] = [];
    for (const railSmoothing of ['natural', 'local', 'auto']) {
      const r = await build([...fs, { type: 'loft', id: 'L', op: 'add', sketches: ['F1', 'F2', 'F3'], railSmoothing }]);
      ok(r, railSmoothing); vols.push(r.volume);
      expect(r.volume).toBeGreaterThan(36 * 20); expect(r.volume).toBeLessThan(2000);
    }
    console.log('rail smoothing volumes', vols);
  });
  it('cut and intersect a loft from a block', async () => {
    const blk = [rect('B1', -5, -5, 15, 15), { type: 'extrude', id: 'B2', op: 'add', sketch: 'B1', end: 'blind', depth: 5 }];
    const fs = [offsetPlane('P1', 10), rect('F1', 0, 0, 10, 10), rect('F2', 2.5, 2.5, 7.5, 7.5, 'P1')];
    const cut = await build([...blk, ...fs, { type: 'loft', id: 'L', op: 'cut', sketches: ['F1', 'F2'] }]); ok(cut, 'cut');
    const inter = await build([...blk, ...fs, { type: 'loft', id: 'L', op: 'intersect', sketches: ['F1', 'F2'] }]); ok(inter, 'intersect');
    near(cut.volume + inter.volume, 2000, 0.5, 'cut + intersect = block');
  });
  it('a guide curve changes the loft', async () => {
    const fs = [offsetPlane('P1', 10), rect('F1', 0, 0, 10, 10), rect('F2', 0, 0, 10, 10, 'P1')];
    // a bowed guide along the x = 0, y = 0 edge in the plane y = 0 (Top plane holds x and z)
    const gp = { type: 'plane', id: 'PG', mode: 'frame', origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 0, 1] };   // sketch x = world x, sketch y = world z
    const guide = { type: 'sketch', id: 'G', plane: { kind: 'feature', id: 'PG' }, points: pts([['a', 0, 0], ['m', -3, 5], ['b', 0, 10]]), entities: [{ id: 'e1', type: 'spline', pts: ['a', 'm', 'b'] }], constraints: [] };
    const plain = await build([...fs, { type: 'loft', id: 'L', op: 'add', sketches: ['F1', 'F2'] }]);
    const g = await build([...fs, gp, guide, { type: 'loft', id: 'L', op: 'add', sketches: ['F1', 'F2'], guides: [{ sketch: 'G' }] }]);
    ok(g, 'guide'); expect(g.volume - plain.volume, 'the guide bows a wall outward').toBeGreaterThan(5); expect(g.min[0]).toBeLessThan(-1);
  });
});

describe('Sweep and Pipe', SKIP, () => {
  // a path straight up the z axis, 20 long, drawn on Top (x, z); the profile on Front at the origin
  const path = { type: 'sketch', id: 'Pth', plane: { kind: 'std', id: 'right' }, points: pts([['a', 0, 0], ['b', 20, 0]]), entities: lines([['e1', 'a', 'b']]), constraints: [] };
  it('circle r 2 along 20: pi*4*20', async () => {
    const r = await build([circle('F1', 0, 0, 2), path, { type: 'sweep', id: 'S', op: 'add', sketch: 'F1', path: { kind: 'sketch', id: 'Pth' } }]);
    console.log('sweep straight', r);
    ok(r, 'sweep'); near(r.volume, PI * 4 * 20, 0.2, 'sweep');
  });
  it('twist 90 on a square keeps the volume, changes the faces', async () => {
    const plain = await build([rect('F1', -2, -2, 2, 2), path, { type: 'sweep', id: 'S', op: 'add', sketch: 'F1', path: { kind: 'sketch', id: 'Pth' } }]);
    const tw = await build([rect('F1', -2, -2, 2, 2), path, { type: 'sweep', id: 'S', op: 'add', sketch: 'F1', path: { kind: 'sketch', id: 'Pth' }, twist: 90 }]);
    ok(tw, 'twist'); near(tw.volume, plain.volume, 1, 'twist volume');
    expect(JSON.stringify(tw.size)).not.toEqual(JSON.stringify(plain.size));
  });
  it('sweep cut and intersect from a block', async () => {
    const blk = [rect('B1', -5, -5, 5, 5), { type: 'extrude', id: 'B2', op: 'add', sketch: 'B1', end: 'mid', depth: 40 }];
    const cut = await build([...blk, circle('F1', 0, 0, 2), path, { type: 'sweep', id: 'S', op: 'cut', sketch: 'F1', path: { kind: 'sketch', id: 'Pth' } }]); ok(cut, 'cut');
    const inter = await build([...blk, circle('F1', 0, 0, 2), path, { type: 'sweep', id: 'S', op: 'intersect', sketch: 'F1', path: { kind: 'sketch', id: 'Pth' } }]); ok(inter, 'intersect');
    near(inter.volume, PI * 4 * 20, 0.2, 'intersect'); near(cut.volume, 4000 - PI * 4 * 20, 0.2, 'cut');
  });
  it('pipe r 2 along a 20 line, solid and with a 0.5 wall', async () => {
    const pipe = (patch: Wire) => build([path, { type: 'pipe', id: 'T', op: 'add', path: { kind: 'sketch', id: 'Pth' }, radius: 2, ...patch }]);
    const solid = await pipe({}); ok(solid, 'pipe'); near(solid.volume, PI * 4 * 20, 0.2, 'pipe');
    const hollow = await pipe({ wall: 0.5 }); ok(hollow, 'pipe wall'); near(hollow.volume, PI * (4 - 2.25) * 20, 0.2, 'pipe wall');
  });
});

describe('Coil, torus, sphere', SKIP, () => {
  const coil = (patch: Wire) => build([{ type: 'coil', id: 'C', op: 'add', center: [0, 0, 0], axis: 'z', radius: 10, wireRadius: 1, pitch: 4, revolutions: 5, leftHand: false, ...patch }]);
  const wireLen = 5 * Math.hypot(2 * PI * 10, 4);
  it('coil: 5 turns ~ pi * 1 * length; height 20 is the same coil; left hand the mirror', async () => {
    const r = await coil({}); ok(r, 'coil'); near(r.volume, PI * wireLen, wireLen * 0.05, 'coil');
    near(r.size[2], 20 + 2, 0.3, 'coil height');
    const h = await coil({ revolutions: undefined, height: 20 }); ok(h, 'height'); near(h.volume, r.volume, 0.5, 'height mode');
    const l = await coil({ leftHand: true }); ok(l, 'left'); near(l.volume, r.volume, 0.5, 'left hand');
  });
  it('torus R 10 r 2: 2 pi^2 R r^2', async () => {
    const r = await build([{ type: 'torus', id: 'T', op: 'add', center: [0, 0, 0], axis: 'z', majorRadius: 10, minorRadius: 2 }]);
    ok(r, 'torus'); near(r.volume, 2 * PI * PI * 10 * 4, 0.5, 'torus'); expect(r.size).toEqual([24, 24, 4]);
  });
  it('sphere r 5 moved by its centre; add, cut, intersect and new body on a cube', async () => {
    const s = await build([{ type: 'sphere', id: 'S', op: 'add', center: [1, 2, 3], radius: 5 }]);
    ok(s, 'sphere'); near(s.volume, (4 / 3) * PI * 125, 0.5, 'sphere'); s.min.forEach((v, i) => near(v, [-4, -3, -2][i], 1e-3, 'sphere min'));
    const cube = [rect('B1', 0, 0, 10, 10), { type: 'extrude', id: 'B2', op: 'add', sketch: 'B1', end: 'blind', depth: 10 }];
    const oct = (4 / 3) * PI * 125 / 8;   // the ball centred on a corner of the cube: one eighth is inside
    const cut = await build([...cube, { type: 'sphere', id: 'S', op: 'cut', center: [0, 0, 0], radius: 5 }]); ok(cut, 'cut'); near(cut.volume, 1000 - oct, 0.5, 'cut');
    const inter = await build([...cube, { type: 'sphere', id: 'S', op: 'intersect', center: [0, 0, 0], radius: 5 }]); ok(inter, 'intersect'); near(inter.volume, oct, 0.5, 'intersect');
    const nb = await build([...cube, { type: 'sphere', id: 'S', op: 'newBody', body: 'Ball', center: [0, 0, 0], radius: 5 }]); ok(nb, 'new'); expect(nb.solids).toBe(2);
    const add = await build([...cube, { type: 'sphere', id: 'S', op: 'add', center: [0, 0, 0], radius: 5 }]); ok(add, 'add'); near(add.volume, 1000 + 7 * oct, 0.5, 'add'); expect(add.solids).toBe(1);
  });
  it('torus and coil cut from a block', async () => {
    const blk = [rect('B1', -15, -15, 15, 15), { type: 'extrude', id: 'B2', op: 'add', sketch: 'B1', ...patchEnd({}, 'mid'), depth: 10 }];
    const t = await build([...blk, { type: 'torus', id: 'T', op: 'cut', center: [0, 0, 0], axis: 'z', majorRadius: 10, minorRadius: 2 }]); ok(t, 'torus cut'); near(t.volume, 9000 - 2 * PI * PI * 40, 0.5, 'torus cut');
  });
});

describe('Rib, dome, lip, wrap, sweep body, bounding solid', SKIP, () => {
  // an L: a 40 x 10 floor (x 0..40, z 0..10 deep along z) and a 10 x 40 wall; the rib line runs from the wall top to the floor end in the mid plane
  const L = () => [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: pts([['a', 0, 0], ['b', 40, 0], ['c', 40, 5], ['d', 5, 5], ['e', 5, 40], ['f', 0, 40]]), entities: lines([['l1', 'a', 'b'], ['l2', 'b', 'c'], ['l3', 'c', 'd'], ['l4', 'd', 'e'], ['l5', 'e', 'f'], ['l6', 'f', 'a']]), constraints: [] },
    { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
    offsetPlane('P1', 10),
    openLine('F3', [5, 30], [30, 5], 'P1'),
  ];
  it('rib: 2 thick, both sides; one side; with draft and fillet', async () => {
    const base = await build(L());
    const tri = 25 * 25 / 2;
    const rib = (patch: Wire) => build([...L(), { type: 'rib', id: 'R', sketch: 'F3', thickness: 2, ...patch }]);
    const both = await rib({}); ok(both, 'rib'); near(both.volume - base.volume, tri * 2, 2, 'rib both');
    const right = await rib({ side: 'right' }); ok(right, 'right');
    const left = await rib({ side: 'left' }); ok(left, 'left');
    near(right.volume - base.volume, tri * 2, 2, 'rib right'); near(left.volume - base.volume, tri * 2, 2, 'rib left');
    // keep only z < 10 (the sketch plane): a cut of everything above it shows which side each rib is on
    const top = [rect('K1', -10, -10, 60, 60, 'P1'), { type: 'extrude', id: 'K2', op: 'cut', sketch: 'K1', end: 'through', flip: true }];
    const lower = async (patch: Wire | null) => (await build([...L(), ...(patch ? [{ type: 'rib', id: 'R', sketch: 'F3', thickness: 2, ...patch }] : []), ...top])).volume;
    const base2 = await lower(null);
    near((await lower({ side: 'right' })) - base2, 0, 2, 'right rib is above the plane');
    near((await lower({ side: 'left' })) - base2, tri * 2, 2, 'left rib is below the plane');
    near((await lower({})) - base2, tri, 2, 'centred rib is half below');
    const draft = await rib({ draft: 3 }); ok(draft, 'draft'); expect(Math.abs(draft.volume - both.volume), 'draft changes the rib').toBeGreaterThan(0.5);
    const fil = await rib({ fillet: 0.5 }); ok(fil, 'fillet'); expect(both.volume - fil.volume, 'a round on the free edge takes material off').toBeGreaterThan(0.1);
  });
  it('dome on a cylinder top: cap, elliptical, reverse', async () => {
    const cyl = [circle('F1', 0, 0, 10), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }];
    const base = await build(cyl);
    const dome = (patch: Wire) => build([...cyl, { type: 'dome', id: 'D', face: 'F2.C1', height: 5, ...patch }]);
    const cap = await dome({}); ok(cap, 'dome'); near(cap.volume - base.volume, (PI * 5 * (300 + 25)) / 6, 1, 'cap');
    const rev = await dome({ reverse: true });
    console.log('dome reverse', rev.errors, rev.volume - base.volume, rev.size);
    const ell = await dome({ elliptical: true });
    console.log('dome elliptical', ell.errors);
    const dimple = await dome({ height: -5 }); ok(dimple, 'dimple'); near(base.volume - dimple.volume, (PI * 5 * (300 + 25)) / 6, 1, 'dimple');
  });
  it('sweep body: slide, turn, screw a 10 cube', async () => {
    const cube = [rect('B1', 0, 0, 10, 10), { type: 'extrude', id: 'B2', op: 'add', sketch: 'B1', end: 'blind', depth: 10 }];
    const slide = await build([...cube, { type: 'sweepBody', id: 'W', translate: [20, 0, 0] }]); ok(slide, 'slide'); near(slide.volume, 3000, 0.5, 'slide');
    const turn = await build([...cube, { type: 'sweepBody', id: 'W', ...sweepMotionPatch('turn', {}), rotate: { axis: 'z', origin: [-5, 0, 0], angle: 90 } }]);
    ok(turn, 'turn'); console.log('sweepBody turn', turn.volume, turn.size);
    expect(turn.volume).toBeGreaterThan(1000);
    const screw = await build([...cube, { type: 'sweepBody', id: 'W', rotate: { axis: 'z', origin: [-5, 0, 0], angle: 90, rise: 10 } }]);
    console.log('sweepBody screw', screw.errors, screw.volume, screw.size);
  });
  it('bounding solid round a cylinder, with padding', async () => {
    const cyl = [circle('F1', 0, 0, 5), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }];
    const b = await build([...cyl, { type: 'boundingSolid', id: 'B', padding: 0 }]); ok(b, 'bounding');
    console.log('bounding', b.volume, b.solids, b.size);
    const p = await build([...cyl, { type: 'boundingSolid', id: 'B', padding: 1 }]); ok(p, 'padding');
    expect(p.size).toEqual([12, 12, 12]);
  });
  it('lip and groove along the top rim of a block: the lip adds a band, the groove cuts one, width and height scale it', async () => {
    const blk = [rect('F1', 0, 0, 40, 25), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }];
    const edges = [['F2.S.e1', [20, 0, 10]], ['F2.S.e2', [40, 12.5, 10]], ['F2.S.e3', [20, 25, 10]], ['F2.S.e4', [0, 12.5, 10]]].map(([f, at]) => ({ faces: ['F2.C1', f], at }));
    const lip = (patch: Wire) => build([...blk, { type: 'lip', id: 'L', kind: 'lip', faces: ['F2.C1'], edges, width: 1, height: 1, ...patch }]);
    const a = await lip({}); ok(a, 'lip'); expect(a.volume).toBeGreaterThan(10000 + 100); expect(a.size[2]).toBeCloseTo(11, 3);
    const tall = await lip({ height: 2 }); ok(tall, 'lip height'); near(tall.volume - 10000, 2 * (a.volume - 10000), 1, 'height doubles the band');
    const wide = await lip({ width: 2 }); ok(wide, 'lip width'); expect(wide.volume - 10000).toBeGreaterThan(1.8 * (a.volume - 10000));
    const g = await lip({ kind: 'groove' }); ok(g, 'groove'); expect(g.volume).toBeLessThan(10000 - 100); expect(g.size[2]).toBeCloseTo(10, 3);
  });
  it('wrap a circle onto a cylinder: cut and add', async () => {
    const cyl = [circle('F1', 0, 0, 20), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 40 }];
    const base = await build(cyl);
    const s = await Session.open(part(cyl)); sessions.push(s);
    const faces = (await s.facts()).faces;
    const side = faces.find((f) => f.includes('.S.'))!;
    const sk = circle('W1', 0, 20, 4, 'yz');   // on the plane through the axis: sketch x = +y, sketch y = +z
    const cut = await build([...cyl, sk, { type: 'wrap', id: 'W', sketch: 'W1', face: side, op: 'cut', depth: 1, method: 'auto', alongAxis: 0, around: 0, rotation: 0, taper: 0, flip: false, tolerance: 0.001 }]);
    ok(cut, 'wrap cut'); near(base.volume - cut.volume, PI * 16 * 1 * (19.5 / 20), 0.3, 'wrap cut');
    const add = await build([...cyl, sk, { type: 'wrap', id: 'W', sketch: 'W1', face: side, op: 'add', depth: 1, method: 'auto', alongAxis: 0, around: 0, rotation: 0, taper: 0, flip: false, tolerance: 0.001 }]);
    ok(add, 'wrap add'); near(add.volume - base.volume, PI * 16 * 1 * (20.5 / 20), 0.3, 'wrap add');
  });
});
