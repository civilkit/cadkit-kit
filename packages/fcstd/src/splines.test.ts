import { describe, expect, it } from 'vitest';
import { type Spline, open } from './splines';

/** The point at `x`, straight from the definition. */
function point(s: Spline, d: number, x: number): number[] {
  const t = s.flat, N = (i: number, q: number): number => (q === 0 ? (t[i] <= x && x < t[i + 1] ? 1 : 0) : (t[i + q] > t[i] ? ((x - t[i]) / (t[i + q] - t[i])) * N(i, q - 1) : 0) + (t[i + q + 1] > t[i + 1] ? ((t[i + q + 1] - x) / (t[i + q + 1] - t[i + 1])) * N(i + 1, q - 1) : 0));
  const w = s.poles.map((_, i) => N(i, d) * (s.poles[0][3] === undefined ? 1 : s.poles[i][3])), all = w.reduce((a, b) => a + b, 0);
  return [0, 1, 2].map((j) => s.poles.reduce((sum, p, i) => sum + p[j] * w[i], 0) / all);
}
describe('splines that go round', () => {
  it('a circle of three arcs stays a circle, in three places of its knots', () => {
    const poles = Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3, r = i % 2 ? 2 : 1; return [r * Math.cos(a), r * Math.sin(a), 0, i % 2 ? 0.5 : 1]; });
    const s = open(poles, [[0, 2], [1, 2], [2, 2], [3, 2]], 2, true);
    expect([s.poles.length, s.flat]).toEqual([7, [0, 0, 0, 1, 1, 2, 2, 3, 3, 3]]);
    for (const x of [0, 0.3, 1, 1.7, 2.9]) expect(Math.hypot(...point(s, 2, x))).toBeCloseTo(1, 9);
    expect(s.poles[6].map((v) => v + 0)).toEqual(s.poles[0]);
  });
  it('a cubic with single knots keeps its points, and closes', () => {
    const poles = Array.from({ length: 5 }, (_, i) => [Math.cos(i * 1.2566370614359172), Math.sin(i * 1.2566370614359172), i % 2]), knots = Array.from({ length: 6 }, (_, i) => [i, 1] as [number, number]), s = open(poles, knots, 3, true);
    expect([s.poles.length, s.flat]).toEqual([8, [0, 0, 0, 0, 1, 2, 3, 4, 5, 5, 5, 5]]);
    // a uniform cubic at a knot: a sixth of the poles beside it and two thirds of the one between (the first pole counts from two knots before the first)
    for (const x of [0, 1, 2, 3, 4]) point(s, 3, x).forEach((v, j) => expect(v).toBeCloseTo((poles[x % 5][j] + 4 * poles[(x + 1) % 5][j] + poles[(x + 2) % 5][j]) / 6, 9));
    s.poles[7].forEach((v, j) => expect(v).toBeCloseTo(s.poles[0][j], 9));
  });
  it('one with ends stays as it is', () => expect(open([[0, 0, 0], [1, 0, 0]], [[0, 2], [1, 2]], 1, false)).toEqual({ poles: [[0, 0, 0], [1, 0, 0]], flat: [0, 0, 1, 1] }));
});
