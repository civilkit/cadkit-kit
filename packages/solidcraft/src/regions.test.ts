// The closed regions of a sketch and their order as SolidCraft lists them (its `profiles: {type: "indices"}`): by the first curve (in sketch
// order) on a region's outer loop, then the larger first.
import { describe, expect, it } from 'vitest';
import { pickRegions, profileRegions } from './regions';
import type { Geo, P2 } from './geom';

const line = (a: P2, b: P2): Geo => ({ type: 'line', a, b });
const circle = (c: P2, r: number): Geo => ({ type: 'circle', c, r });
const box = (w: number, h: number): Geo[] => [line([0, 0], [w, 0]), line([w, 0], [w, h]), line([w, h], [0, h]), line([0, h], [0, 0])];
const curves = (g: Geo[]) => g.map((geo, i) => ({ id: 'k' + i, geo }));
const areas = (g: Geo[]) => profileRegions(curves(g)).map((r) => +r.area.toFixed(3));
const sum = (pieces: Geo[]) => profileRegions(curves(pieces)).reduce((s, r) => s + r.area, 0);

describe('sketch regions in SolidCraft order', () => {
  it('a rectangle split by a line: both halves start at the same curve, the larger comes first', () => {
    expect(areas([...box(10, 10), line([3, 0], [3, 10])])).toEqual([70, 30]);
  });
  it('the order follows the first curve on the outer loop before the area', () => {
    expect(areas([line([3, 0], [3, 10]), ...box(10, 10)])).toEqual([70, 30]);
    // two separate boxes: the one drawn first is listed first, though it is the smaller
    expect(areas([...box(2, 2), ...box(10, 10).map((g) => (g.type === 'line' ? line([g.a[0] + 20, g.a[1]], [g.b[0] + 20, g.b[1]]) : g))])).toEqual([4, 100]);
  });
  it('a circle inside a rectangle is a hole of it and a region of its own', () => {
    expect(areas([...box(10, 10), circle([5, 5], 2)])).toEqual([+(100 - 4 * Math.PI).toFixed(3), +(4 * Math.PI).toFixed(3)]);
  });
  it('a line across a circle gives two segments with exact areas; a dangling end changes nothing', () => {
    // chord at x = 5 of a circle r 10: the small segment is r² acos(d/r) - d sqrt(r² - d²)
    const small = 100 * Math.acos(0.5) - 5 * Math.sqrt(75);
    expect(areas([circle([0, 0], 10), line([5, -20], [5, 20])])).toEqual([+(100 * Math.PI - small).toFixed(3), +small.toFixed(3)]);
  });
  it('two overlapping circles make three regions', () => {
    const lens = 2 * (25 * Math.acos(0.6) - 3 * 4);
    const moon = 25 * Math.PI - lens;
    // all three are bounded by the first circle too, so area alone orders them
    expect(areas([circle([0, 0], 5), circle([6, 0], 5)])).toEqual([+moon.toFixed(3), +moon.toFixed(3), +lens.toFixed(3)]);
  });
  it('picking by index gives the outline to draw, with the side two picked regions share left out', () => {
    const rs = profileRegions(curves([...box(10, 10), line([3, 0], [3, 10])]));
    expect(sum(pickRegions(rs, [1]))).toBeCloseTo(30, 9);
    const both = pickRegions(rs, [0, 1]);
    expect(sum(both)).toBeCloseTo(100, 9);
    expect(both.some((g) => g.type === 'line' && g.a[0] === 3 && g.b[0] === 3)).toBe(false);
  });
  it('a picked segment of a circle keeps its arc', () => {
    const rs = profileRegions(curves([circle([0, 0], 10), line([5, -20], [5, 20])]));
    const cut = pickRegions(rs, [1]);
    expect(cut.map((g) => g.type).sort()).toEqual(['arc', 'line']);
    expect(sum(cut)).toBeCloseTo(rs[1].area, 9);
  });
  it('a picked region keeps its holes', () => {
    const rs = profileRegions(curves([...box(10, 10), circle([5, 5], 2)]));
    expect(pickRegions(rs, [0]).map((g) => g.type).sort()).toEqual(['circle', 'line', 'line', 'line', 'line']);
  });
  it('refuses an index that is not there and curves lying along each other', () => {
    const rs = profileRegions(curves(box(10, 10)));
    expect(() => pickRegions(rs, [1])).toThrow(/profile 1/);
    expect(() => profileRegions(curves([...box(10, 10), line([2, 0], [6, 0])]))).toThrow(/along each other/);
  });
});
