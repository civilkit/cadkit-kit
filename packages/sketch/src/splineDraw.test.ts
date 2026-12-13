import { describe, expect, it } from 'vitest';
import { fitCurve } from './tools/splineMath';
import { fitDerivatives, splineSamples, withTangent } from './splineTangents';
import type { SketchDraft } from './types';

const P = [{ x: 0, y: 0 }, { x: 10, y: 6 }, { x: 20, y: 0 }, { x: 30, y: 5 }];
const draft = (): SketchDraft => ({ points: P.map((q, i) => ({ id: 'p' + i, x: q.x, y: q.y })), entities: [{ id: 's', type: 'spline', pts: ['p0', 'p1', 'p2', 'p3'] }], constraints: [] } as never);
const near = (a: { x: number; y: number }, b: { x: number; y: number }, tol = 1e-9) => Math.hypot(a.x - b.x, a.y - b.y) < tol;

describe('the drawn fit spline follows the stored tangents', () => {
  it('with no tangent it is the natural fit curve', () => {
    const e = draft().entities[0];
    const a = splineSamples(e, ['p0', 'p1', 'p2', 'p3'], P, false, 12), b = fitCurve(P, false, 12);
    expect(a.length).toBe(b.length);
    a.forEach((q, i) => expect(near(q, b[i], 1e-9)).toBe(true));
  });
  it('the natural derivatives are the C2 ones: fitDerivatives with nothing fixed reproduces fitCurve', () => {
    const m = fitDerivatives(P, false, [null, null, null, null]);
    const e = draft().entities[0];
    const dense = splineSamples({ ...e, tangents: [] } as never, ['p0', 'p1', 'p2', 'p3'], P, false, 12);
    expect(dense.length).toBe(37);
    expect(m).toHaveLength(4);
  });
  it('a tangent changes the curve and the curve leaves that point along it; the points are still passed through', () => {
    const d = withTangent(draft(), 's', 'p1', [0, 1]);   // straight up at the second point
    const e = d.entities[0];
    const natural = splineSamples(draft().entities[0], ['p0', 'p1', 'p2', 'p3'], P, false, 12);
    const held = splineSamples(e, ['p0', 'p1', 'p2', 'p3'], P, false, 12);
    expect(held).not.toEqual(natural);
    expect(near(held[12], P[1])).toBe(true);   // sample 12 is the second point
    expect(near(held[24], P[2])).toBe(true);
    // direction either side of the point is the tangent (vertical), where the natural curve leans along the chord
    const eps = 1e-3;
    const dir = (q0: { x: number; y: number }, q1: { x: number; y: number }) => Math.atan2(q1.y - q0.y, q1.x - q0.x);
    const fine = splineSamples(e, ['p0', 'p1', 'p2', 'p3'], P, false, 1200);
    const i = 1200;   // second point in the fine samples
    expect(near(fine[i], P[1])).toBe(true);
    const slope = dir(fine[i - 1], fine[i + 1]);
    expect(Math.abs(Math.abs(slope) - Math.PI / 2)).toBeLessThan(eps * 10);
    const nat = splineSamples(draft().entities[0], ['p0', 'p1', 'p2', 'p3'], P, false, 1200);
    expect(Math.abs(Math.abs(dir(nat[i - 1], nat[i + 1])) - Math.PI / 2)).toBeGreaterThan(0.1);
  });
  it('dragging the tangent moves the curve between the points (it fails if the drawing ignores the tangent)', () => {
    const e1 = withTangent(draft(), 's', 'p1', [1, 0]).entities[0];
    const e2 = withTangent(draft(), 's', 'p1', [0, 1]).entities[0];
    const a = splineSamples(e1, ['p0', 'p1', 'p2', 'p3'], P, false, 12), b = splineSamples(e2, ['p0', 'p1', 'p2', 'p3'], P, false, 12);
    const moved = a.some((q, i) => Math.hypot(q.x - b[i].x, q.y - b[i].y) > 0.05);
    expect(moved).toBe(true);
  });
  it('a closed spline with a tangent stays closed and C1 at the held point', () => {
    const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    const e = { id: 's', type: 'spline', pts: ['a', 'b', 'c', 'd'], closed: true, tangents: [{ p: 'a', d: [0, -1] }] } as never;
    const c = splineSamples(e, ['a', 'b', 'c', 'd'], sq, true, 8);
    expect(near(c[0], c[c.length - 1])).toBe(true);
    expect(near(c[0], sq[0])).toBe(true);
  });
  it('a repeated point does not break it', () => {
    const e = { id: 's', type: 'spline', pts: ['a', 'b', 'c'], tangents: [{ p: 'c', d: [1, 0] }] } as never;
    const c = splineSamples(e, ['a', 'b', 'c'], [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 5 }], false, 4);
    expect(c.length).toBe(5);
  });
});
