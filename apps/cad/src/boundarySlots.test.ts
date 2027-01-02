// Boundary surface's four slots (U1, V1, U2, V2), what the kernel is sent for them, and which rows an error names.
import { describe, expect, it } from 'vitest';
import { prepareBoundary, boundaryOps, keepTangent, tangencyRefused, faultNames, faultOf, boundaryState, pickedSide, nextSlot, setSlot, faceEachOther, slotName, slotRows, toSlots, toWire } from './boundarySlots';

const e = (f: string) => ({ kind: 'edge', faces: [f], at: [0, 0, 0] });
const [a, b, c, d] = ['A', 'B', 'C', 'D'].map(e);
const inner = { kind: 'edge', faces: ['X', 'Y'], at: [0, 0, 0] };

describe('slots', () => {
  it('two profiles are U1 and U2, with their settings', () => {
    const s = toSlots({ boundaries: [a, b], continuity: ['G1', 'G0'] });
    expect(s.boundaries).toEqual([a, null, b, null]);
    expect(s.continuity).toEqual(['G1', 'G0', 'G0', 'G0']);
  });
  it('one continuity for all is each slot\'s', () => expect(toSlots({ boundaries: [a, b, c, d], continuity: 'G1' }).continuity).toEqual(['G1', 'G1', 'G1', 'G1']));
  it('nothing picked is four empty slots', () => expect(toSlots({}).boundaries).toEqual([null, null, null, null]));
  it('a sheet edge starts tangent, an edge between two faces starts touching', () => {
    expect(setSlot(toSlots({}), 0, a).continuity).toEqual(['G1', 'G0', 'G0', 'G0']);
    expect(setSlot(toSlots({}), 0, inner).continuity).toEqual(['G0', 'G0', 'G0', 'G0']);
  });
  it('clearing a slot takes its settings with it', () => {
    const s = setSlot(setSlot(toSlots({}), 0, a), 0, null);
    expect(s.boundaries[0]).toBeNull();
    expect(s.continuity[0]).toBe('G0');
  });
});

describe('what the kernel is sent', () => {
  it('nothing until both U curves are in', () => expect(toWire(toSlots({ boundaries: [a, null, null, null] }))).toBeNull());
  it('the two U curves are the profiles, their settings following them', () => {
    const w = toWire(setSlot(setSlot(toSlots({}), 0, a), 2, inner));
    expect(w).toEqual({ boundaries: [a, inner], continuity: ['G1', 'G0'], neighbours: null, magnitude: null });
  });
  it('all four go round the loop as U1, V1, U2, V2', () => expect(toWire(toSlots({ boundaries: [a, b, c, d] }))!.boundaries).toEqual([a, b, c, d]));
  it('one V curve alone builds nothing', () => expect(toWire(toSlots({ boundaries: [a, b, c, null] }))).toBeNull());
  it('all touching is left unsaid', () => expect(toWire(toSlots({ boundaries: [inner, null, inner, null] }))!.continuity).toBeNull());
});

describe('rows', () => {
  it('are named U1, V1, U2, V2', () => expect([0, 1, 2, 3].map(slotName)).toEqual(['U1', 'V1', 'U2', 'V2']));
  it('the next to pick is a U before a V', () => {
    expect(nextSlot([null, null, null, null])).toBe(0);
    expect(nextSlot([a, null, null, null])).toBe(2);
    expect(nextSlot([a, null, b, null])).toBe(1);
    expect(nextSlot([a, b, c, d])).toBeNull();
  });
  it('the kernel counts the curves it was sent: with two profiles its 1 is U2', () => {
    expect(slotRows(toSlots({ boundaries: [a, b] }), [0, 1])).toEqual([0, 2]);   // the angle list
    expect(slotRows(toSlots({ boundaries: [a, b, c, d] }), [1, 2])).toEqual([1, 2]);
  });
});

describe('the draft as edits', () => {
  const draft = { type: 'boundarySurface', id: 'B', boundaries: [null, null, null, null], suppressed: true, draftNew: true };
  it('nothing until the U curves are in', () => expect(boundaryOps(draft, 'B', { boundaries: [a, null, null, null] })).toEqual([]));
  it('then the draft becomes real, holding the two profiles', () => {
    const s = setSlot(setSlot(toSlots(draft), 0, a), 2, b);
    expect(boundaryOps(draft, 'B', { ...s })).toEqual([{ op: 'replace', id: 'B', feature: { type: 'boundarySurface', id: 'B', boundaries: [a, b], continuity: ['G1', 'G1'] } }]);
  });
  it('an unchanged feature has no edits', () => expect(boundaryOps({ type: 'boundarySurface', id: 'B', boundaries: [a, b] }, 'B', {})).toEqual([]));
});

describe('tangent sides that cannot all be had', () => {
  // `builds(flat)`: would it build with those rows touching? `can` lists the sets of rows that can be tangent together
  const run = (can: number[][], auto = [0, 1, 2, 3]) => keepTangent(async (flat) => {
    const on = auto.filter((k) => !flat.includes(k));
    return can.some((c) => on.every((k) => c.includes(k)));
  }, auto);
  it('keeps U1 and U2 and drops only the V sides that do not fit', async () => expect(await run([[0, 2]])).toEqual([1, 3]));
  it('adds a V side that fits to U1 and U2', async () => expect(await run([[0, 2, 1]])).toEqual([3]));
  it('keeps the one U side that can, then the V sides', async () => expect(await run([[2, 3]])).toEqual([0, 1]));
  it('takes the two V sides when only together', async () => {
    expect(await keepTangent(async (flat) => [0, 2].every((k) => flat.includes(k)) && flat.includes(1) === flat.includes(3), [0, 1, 2, 3])).toEqual([0, 2]);
  });
  it('drops all when none can', async () => expect(await run([[]])).toEqual([0, 1, 2, 3]));
  it('leaves them alone when not even touching builds', async () => expect(await keepTangent(async () => false, [0, 2])).toBeNull());
  it('only tangency refusals start the search', () => {
    expect(tangencyRefused('boundarySurfaceContinuity')).toBe(true);
    expect(tangencyRefused('boundarySurfaceGap')).toBe(false);
  });

});

describe('a refusal', () => {
  it('on a side the kernel made means the two U curves touch', () => {
    boundaryState.fault = faultOf(toSlots({ boundaries: [a, b] }), { boundary: 1, at: [0, 0, 0] });
    expect(boundaryState.fault).toEqual({ rows: [0, 2], at: [0, 0, 0], touch: true });
    expect(faultNames('boundarySurface', 'x')).toContain('U1 and U2 touch');
    boundaryState.fault = null;
  });
  it('on a two-curve surface keeps the kernel\'s number: 2 is U2', () => expect(faultOf(toSlots({ boundaries: [a, b] }), { boundary: 2 })!.rows).toEqual([2]));
  it('names the two rows and the corner', () => {
    const f = faultOf(toSlots({ boundaries: [a, b, c, d] }), { boundaries: [0, 3], at: [1, 2, 3] });
    expect(f).toEqual({ rows: [0, 3], at: [1, 2, 3] });
    boundaryState.fault = f;
    expect(faultNames('boundarySurface', 'they do not meet')).toBe('U1 and V2: they do not meet');
    expect(faultNames('fillet', 'x')).toBe('x');
    boundaryState.fault = null;
  });
});

describe('a pick', () => {
  const edges = [{ key: 'own', faces: ['B.P'], mid: [1, 1, 1] }, { key: 'sheet', faces: ['W.S.e1'], mid: [1, 1, 1] }];
  it('on the preview\'s own border is the sheet edge under it', () => expect(pickedSide('own', edges, 'B')).toEqual({ kind: 'edge', faces: ['W.S.e1'], at: [1, 1, 1] }));
  it('that hits no edge is nothing', () => expect(pickedSide(undefined, edges, 'B')).toBeNull());
});

describe('making one', () => {
  const add = (extra: object) => ({ op: 'add', feature: { type: 'boundarySurface', boundaries: [a, b], continuity: ['G1', 'G1'], ...extra } }) as never;
  const cont = (o: unknown) => (o as { feature: { continuity: unknown } }).feature.continuity;
  it('keeps the tangent sides when they build', async () => expect(cont((await prepareBoundary(async () => ({ ok: true }), add({}))).op)).toEqual(['G1', 'G1']));
  it('is made touching, and says so, when only that builds', async () => {
    const r = await prepareBoundary(async (ops) => ({ ok: cont(ops[0]) === 'G0' }), add({}));
    expect(cont(r.op)).toBe('G0');
    expect([...boundaryState.fell]).toEqual([0, 2]);   // U1 and U2
  });
  it('keeps the side that can be tangent', async () => {
    const r = await prepareBoundary(async (ops) => ({ ok: (cont(ops[0]) as string | string[])[1] !== 'G1' }), add({}));
    expect(cont(r.op)).toEqual(['G1', 'G0']);
    expect([...boundaryState.fell]).toEqual([2]);
    expect([...boundaryState.auto]).toEqual([0]);
  });
});

describe('U1 and U2 face each other however the four were picked', () => {
  // a square loop A (bottom), B (right), C (top), D (left): each side shares a corner with the next
  const side = (f: string, p: number[], q: number[]) => ({ ref: { kind: 'edge', faces: [f], at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0] }, edge: { faces: [f], mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0], pts: [[p[0], p[1], 0], [q[0], q[1], 0]] } });
  const A = side('A', [0, 0], [1, 0]), B = side('B', [1, 0], [1, 1]), C = side('C', [1, 1], [0, 1]), D = side('D', [0, 1], [0, 0]);
  const edges = [A, B, C, D].map((x) => x.edge);
  const slotsOf = (...picked: Array<typeof A | null>) => picked.reduce((s, x, k) => (x ? setSlot(s, k, x.ref) : s), toSlots({}));
  const names = (r: ReturnType<typeof faceEachOther>) => r.slots.boundaries.map((b) => (b ? (b.faces as string[])[0] : '-'));
  const order = [A, B, C, D];
  it('for every order of the four', () => {
    for (const a of order) for (const b of order) for (const c of order) for (const d of order) {
      if (new Set([a, b, c, d]).size < 4) continue;
      const n = names(faceEachOther(slotsOf(a, b, c, d), edges));
      expect(['AC', 'CA', 'BD', 'DB']).toContain(n[0] + n[2]);
      expect(n[0]).toBe((a.ref.faces)[0]);   // the first picked stays U1
    }
  });
  it('for three picked, when two of them face each other', () => {
    expect(names(faceEachOther(slotsOf(A, C, B, null), edges)).slice(0, 3)).toEqual(['A', 'B', 'C']);
  });
  it('moves a row\'s settings with its curve and says which rows changed places', () => {
    const s = slotsOf(A, C, B, D);
    s.continuity = ['G0', 'G1', 'G0', 'G0'];
    const r = faceEachOther(s, edges);
    expect(r.swap).toEqual([1, 2]);
    expect(r.slots.continuity).toEqual(['G0', 'G0', 'G1', 'G0']);
  });
  it('leaves facing picks and unknown edges alone', () => {
    // A with C are facing; two neighbours picked as U curves are moved apart (boundaryOrder.test.ts)
    for (const s of [slotsOf(A, B, C, D), slotsOf(A, null, C, null)]) expect(faceEachOther(s, edges).swap).toBeNull();
    expect(faceEachOther(slotsOf(A, C, B, D), []).swap).toBeNull();
  });
});

