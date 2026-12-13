import { describe, expect, it } from 'vitest';
import type { SketchDraft } from './types';
import { handleAt, handlePointId, handleScale, handlesOf, naturalTangent, parseHandlePoint, tangentFromHandle, tangentsOf, withHandleShapes, withTangent } from './splineTangents';

const draft = (closed = false): SketchDraft => ({
  id: 'F1', plane: {}, temp: [], constraints: [],
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 5 }, { id: 'c', x: 20, y: 0 }],
  entities: [{ id: 's1', type: 'spline', pts: ['a', 'b', 'c'], ...(closed ? { closed: true } : {}) }],
});

describe('spline tangent entries', () => {
  it('set, replace and remove an entry; entries stay in the order of the points', () => {
    let d = withTangent(draft(), 's1', 'c', [0, 1]);
    d = withTangent(d, 's1', 'a', [1, 0]);
    expect(tangentsOf(d.entities[0])).toEqual([{ p: 'a', d: [1, 0] }, { p: 'c', d: [0, 1] }]);
    d = withTangent(d, 's1', 'a', [2, 0]);
    expect(tangentsOf(d.entities[0])[0]).toEqual({ p: 'a', d: [2, 0] });
    d = withTangent(d, 's1', 'a', null);
    d = withTangent(d, 's1', 'c', [0, 0]);   // a tangent of no length is none
    expect(tangentsOf(d.entities[0])).toEqual([]);
    expect('tangents' in d.entities[0]).toBe(false);
  });
  it('a point that is not a fit point of the spline, or an entity that is not a spline, changes nothing', () => {
    const d = draft();
    expect(withTangent(d, 's1', 'O', [1, 0])).toBe(d);
    expect(withTangent(d, 'nope', 'a', [1, 0])).toBe(d);
  });
  it('malformed and repeated entries are skipped when read', () => {
    const e = { id: 's', type: 'spline', pts: ['a'], tangents: [{ p: 'a', d: [1, 0] }, { p: 'a', d: [2, 0] }, { p: 'b', d: 'x' }, null, { d: [1, 1] }] } as never;
    expect(tangentsOf(e)).toEqual([{ p: 'a', d: [1, 0] }]);
  });
});

describe('handles', () => {
  it('a handle sits HANDLE_SCALE times the tangent from its point; a set tangent wins over the kernel\'s, which wins over the estimate', () => {
    const d = withTangent(draft(), 's1', 'b', [0, 2]);
    const hs = handlesOf(d, 's1', [[1, 0], [9, 9], [0, -1]]);
    expect(hs.map((h) => h.point)).toEqual(['a', 'b', 'c']);
    expect(hs[1]).toMatchObject({ set: true, d: [0, 2], handle: { x: 10, y: 5 + 2 * handleScale(d, 's1') } });
    expect(hs[0]).toMatchObject({ set: false, d: [1, 0], handle: { x: handleScale(d, 's1'), y: 0 } });
    const est = handlesOf(draft(), 's1');
    expect(est[1].d[0]).toBeGreaterThan(0.9);   // chord a to c is nearly level
  });
  it('the estimate for an end of an open spline looks along its first chord; a closed spline wraps', () => {
    const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
    expect(naturalTangent(pts, 0, false)).toEqual([1, 0]);
    const w = naturalTangent(pts, 0, true);
    expect(w[0]).toBeLessThan(0.8);   // between the last point and the second one
    expect(Math.hypot(w[0], w[1])).toBeCloseTo(1, 12);
  });
  it('a dragged handle is the tangent that puts it there; the nearest handle in reach is found', () => {
    const k = handleScale(draft(), 's1');
    expect(tangentFromHandle({ x: 10, y: 5 }, { x: 10 + 2 * k, y: 5 }, k)).toEqual([2, 0]);
    const hs = handlesOf(draft(), 's1', [[1, 0], [1, 0], [1, 0]]);
    expect(handleAt(hs, { x: k + 0.3, y: 0.2 }, 1)?.point).toBe('a');
    expect(handleAt(hs, { x: 100, y: 100 }, 1)).toBeNull();
  });
});

describe('handles in the view', () => {
  it('the scale follows the spline: a small spline gets small handles', () => {
    const big = draft();
    const small: SketchDraft = { ...big, points: big.points.map((p) => ({ ...p, x: p.x / 10, y: p.y / 10 })) };
    expect(handleScale(small, 's1')).toBeCloseTo(handleScale(big, 's1') / 10, 9);
  });
  it('the view gets a handle point and an arm per fit point and the document sketch is unchanged', () => {
    const d = draft();
    const v = withHandleShapes(d, { s1: [[1, 0], [1, 0], [1, 0]] });
    expect(v.points.length).toBe(d.points.length + 3);
    expect(v.entities.filter((e) => (e as { handleArm?: boolean }).handleArm).length).toBe(3);
    expect(d.points.length).toBe(4);
    expect(v.points.at(-1)!.id).toBe(handlePointId('s1', 'c'));
  });
  it('a handle point id round-trips, anything else is no handle', () => {
    expect(parseHandlePoint(handlePointId('s1', 'p7'))).toEqual({ spline: 's1', point: 'p7' });
    expect(parseHandlePoint('p7')).toBeNull();
    expect(parseHandlePoint('~tan:s1:')).toBeNull();
  });
});
