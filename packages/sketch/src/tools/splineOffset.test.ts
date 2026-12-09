import { describe, expect, it } from 'vitest';
import { offsetSplinePoints, SPLINE_COLLAPSED } from './splineOffset';

const circle = (r: number, n = 8) => Array.from({ length: n }, (_, i) => ({ x: r * Math.cos((i * 2 * Math.PI) / n), y: r * Math.sin((i * 2 * Math.PI) / n) }));
const meanRadius = (pts: Array<{ x: number; y: number }>) => pts.reduce((s, p) => s + Math.hypot(p.x, p.y), 0) / pts.length;
const wave = [[-60, 0], [-45, 10], [-30, 0], [-15, 10], [0, 0], [15, 10], [30, 0]].map(([x, y]) => ({ x, y }));

describe('offset of a fit spline', () => {
  it('a closed spline walked anticlockwise: a positive distance goes inside, a negative one outside, by that distance', () => {
    const inner = offsetSplinePoints(circle(20), true, 3);
    const outer = offsetSplinePoints(circle(20), true, -3);
    expect(Array.isArray(inner) && Array.isArray(outer)).toBe(true);
    expect(meanRadius(inner as never)).toBeCloseTo(17, 0);
    expect(meanRadius(outer as never)).toBeCloseTo(23, 0);
  });
  it('a closed spline refuses a distance that folds it over itself or is bigger than the shape, with the collapse hint', () => {
    expect(offsetSplinePoints(circle(20), true, 25)).toBe(SPLINE_COLLAPSED);
    expect(offsetSplinePoints(circle(20), true, 19.5)).toBe(SPLINE_COLLAPSED);   // inside, the radius of curvature is gone
    expect(Array.isArray(offsetSplinePoints(circle(20), true, -60))).toBe(true);   // outside grows without limit
  });
  it('an open wave offsets to either side by a small distance, and folds when the distance passes its tightest radius of curvature', () => {
    expect(Array.isArray(offsetSplinePoints(wave, false, 2))).toBe(true);
    expect(Array.isArray(offsetSplinePoints(wave, false, -2))).toBe(true);
    const folded = [3, -3, 20, -20, 60, -60].map((d) => offsetSplinePoints(wave, false, d));
    expect(folded.some((r) => r === SPLINE_COLLAPSED)).toBe(true);
  });
});
