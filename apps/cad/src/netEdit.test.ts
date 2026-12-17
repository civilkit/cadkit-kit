import { describe, expect, it } from 'vitest';
import { cageOfNet, freeformEdits, isRefusal, isRingPoint, keepAsFreeformOps, movedNet, pointsOfHit, readFreeformNet, readNet, refusalText, whyText, DRAG_GRID, REST_GRID, type NetData, type V3 } from './netEdit';

/** A 3 x 3 net, degree 2 both ways, over the unit square. */
const net = (extra: Partial<NetData> = {}): NetData => {
  const points: V3[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) points.push([i, j, 0]);
  return { face: 'F2.C1', kind: 'bspline', degree: [2, 2], knots: [[0, 0, 0, 1, 1, 1], [0, 0, 0, 1, 1, 1]], size: [3, 3], points, weights: null, ties: [], exact: true, ...extra };
};

describe('readNet', () => {
  it('reads the answer of surfaceNet', () => {
    const r = readNet({ face: 'F2.C1', kind: 'bspline', degree: [2, 2], knots: [[0, 0, 0, 1, 1, 1], [0, 0, 0, 1, 1, 1]], size: [3, 3], points: net().points, weights: null, ties: [[[0, 0], [2, 0]]], exact: true });
    expect(r?.size).toEqual([3, 3]);
    expect(r?.ties).toEqual([[[0, 0], [2, 0]]]);
    expect(r?.exact).toBe(true);
  });
  it('a refusal or a net with the wrong number of points is not a net', () => {
    expect(readNet({ error: 'surfaceNetNotExact', detail: 'x', kind: 'offset' })).toBeNull();
    expect(readNet({ ...net(), points: net().points.slice(1) })).toBeNull();
    expect(readNet(null)).toBeNull();
  });
  it('a fit says how far it is from the face', () => {
    const r = readNet({ ...net(), exact: false, maxDeviation: 0.004 });
    expect(r?.exact).toBe(false);
    expect(r?.maxDeviation).toBe(0.004);
  });
});

describe('cageOfNet', () => {
  it('one point per control point and one quad per cell, row by row', () => {
    const c = cageOfNet(net(), [4]);
    expect(c.points.length).toBe(9);
    expect(c.faces.length).toBe(4);
    expect(c.faces[0]).toEqual([0, 3, 4, 1]);   // [i, j], [i+1, j], [i+1, j+1], [i, j+1] with nv = 3
    expect(c.selected?.points).toEqual([4]);
  });
});

describe('movedNet', () => {
  it('moves the chosen points and leaves the net it was given alone', () => {
    const n = net();
    const m = movedNet(n, [4], [0, 0, 2]);
    expect(m.points[4]).toEqual([1, 1, 2]);
    expect(n.points[4]).toEqual([1, 1, 0]);
    expect(m.points[3]).toEqual([1, 0, 0]);
  });
  it('points that are one point (a seam, a pole) move together', () => {
    const n = net({ ties: [[[0, 0], [2, 0]]] });
    const m = movedNet(n, [0], [0, 5, 0]);
    expect(m.points[0]).toEqual([0, 5, 0]);
    expect(m.points[6]).toEqual([2, 5, 0]);   // [2, 0] is point 6
    expect(m.points[1]).toEqual([0, 1, 0]);
  });
});

describe('the rest', () => {
  it('a drag is coarser than a rest', () => {
    expect(DRAG_GRID[0] * DRAG_GRID[1]).toBeLessThan(REST_GRID[0] * REST_GRID[1]);
    expect(DRAG_GRID).toEqual([17, 17]);
    expect(REST_GRID).toEqual([33, 33]);
  });
  it('only a point pick selects a point', () => {
    expect(pointsOfHit({ kind: 'point', index: 3 })).toEqual([3]);
    expect(pointsOfHit({ kind: 'face', index: 3 })).toEqual([]);
  });
  it('refusals read in plain words, with the code only as a last resort', () => {
    expect(isRefusal({ error: 'x' })).toBe(true);
    expect(isRefusal({ size: [1, 1] })).toBe(false);
    expect(refusalText({ error: 'surfaceNetNotExact' })).toMatch(/no exact net/);
    expect(refusalText({ error: 'brandNew', cause: 'Something plain.' })).toBe('Something plain.');
    expect(refusalText({ error: 'brandNew' })).toMatch(/brandNew/);
  });
});

describe('a Freeform net and "Keep as Freeform"', () => {
  const ff = (): NetData => {
    const points: V3[] = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) points.push([i, j, 0]);
    return { face: 'F2.S.top', kind: 'bspline', degree: [3, 3], knots: [[0, 0, 0, 0, 1, 2, 2, 2, 2], [0, 0, 0, 0, 1, 2, 2, 2, 2]], size: [5, 5], points, weights: null, ties: [], exact: true, freeform: { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 } };
  };
  it('reads the freeformNet answer as a Freeform net with its settings', () => {
    const r = readFreeformNet({ ...ff(), spans: [2, 2], window: [[0, 1], [0, 1]], weights: null, maxDeviation: 1e-12 }, { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 });
    expect(r?.freeform).toEqual({ degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 });
    expect(r?.size).toEqual([5, 5]);
    expect(readFreeformNet({ error: 'rebuildFailed' }, { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 })).toBeNull();
  });
  it('knows the outer ring, and a drag leaves the ring points where they are', () => {
    const n = ff();
    expect([0, 4, 20, 24, 2, 10, 14].every((k) => isRingPoint(n, k))).toBe(true);
    expect([6, 12, 18].some((k) => isRingPoint(n, k))).toBe(false);
    const m = movedNet(n, [0, 12], [0, 0, 5]);
    expect(m.points[0]).toEqual([0, 0, 0]);
    expect(m.points[12]).toEqual([2, 2, 5]);
  });
  it('turns the moves into one edit per offset, in the world frame, 0-based, ring left out', () => {
    const n = ff();
    let m = movedNet(n, [6, 7], [0, 0, 2]);
    m = movedNet(m, [12], [0, 1, 0]);
    expect(freeformEdits(n, m)).toEqual([{ points: [[1, 1], [1, 2]], dx: 0, dy: 0, dz: 2 }, { points: [[2, 2]], dx: 0, dy: 1, dz: 0 }]);
  });
  it('the Keep op is one freeform feature with the net settings; nothing moved, or an own net, gives none', () => {
    const n = ff();
    expect(keepAsFreeformOps(n, n)).toBeNull();
    const own: NetData = { ...n }; delete own.freeform;
    expect(keepAsFreeformOps(own, movedNet(own, [12], [0, 0, 1]))).toBeNull();
    expect(keepAsFreeformOps(n, movedNet(n, [12], [0, 0, 1]))).toEqual([{ op: 'add', feature: { type: 'freeform', faces: ['F2.S.top'], degreeU: 3, degreeV: 3, spansU: 2, spansV: 2, edits: [{ points: [[2, 2]], dx: 0, dy: 0, dz: 1 }] } }]);
  });
  it('says plainly why the Freeform net is missing', () => {
    for (const e of ['invalidValue', 'rebuildTooFine', 'rebuildPeriodicFace', 'rebuildFailed']) {
      expect(whyText({ error: e }).length).toBeGreaterThan(10);
      expect(refusalText({ error: e })).not.toMatch(/could not be used/);
    }
  });
});
