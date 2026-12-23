import { describe, expect, it } from 'vitest';
import { drape, netEdges, coverFrame, type Net } from './drape';
import { surfaceOf } from './surface';
import { box, cylinder, hollowBox, sphere } from './testShapes';

const len = (p: readonly number[]) => Math.hypot(p[0]!, p[1]!, p[2]!);
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const worstEdge = (n: Net) => Math.max(...netEdges(n).map(([a, b]) => Math.abs(dist(n.nodes.get(a)!, n.nodes.get(b)!) - n.cell)));
const worstSkew = (n: Net) => Math.max(...n.cells.values());
const front = coverFrame([0, -1, 0], [0, 0, 1], 0);

describe('wire mesh drape', () => {
  it('a cylinder is developable: no skew, every edge one cell', () => {
    const n = drape(surfaceOf(cylinder()), { cell: 6, wire: 0, frame: front });
    expect(worstEdge(n)).toBeLessThan(0.05);
    expect(worstSkew(n)).toBeLessThan(1.5);
    expect(n.coverage).toBeGreaterThan(0.85);
  });
  it('a sphere keeps the cell size and stays on the surface, skewed', () => {
    const n = drape(surfaceOf(sphere()), { cell: 5, wire: 0, frame: front });
    expect(worstEdge(n)).toBeLessThan(0.05);
    expect(Math.max(...[...n.nodes.values()].map((p) => Math.abs(len(p) - 50)))).toBeLessThan(0.1);
    expect(worstSkew(n)).toBeGreaterThan(10);
  });
  it('stops where a cell would collapse: square mesh does not shear past 60 degrees', () => {
    const n = drape(surfaceOf(box()), { cell: 4, wire: 0, frame: coverFrame([1, -1, 1], [0, 0, 1], 0) });   // corner-on
    expect(worstSkew(n)).toBeLessThanOrEqual(60);
    expect(n.coverage).toBeGreaterThan(0.25);
    expect(worstEdge(n)).toBeLessThan(0.05);
  });
  it('the wire centre line runs half a wire inside the design', () => {
    const n = drape(surfaceOf(sphere()), { cell: 5, wire: 2, frame: front });
    expect(Math.max(...[...n.nodes.values()].map((p) => Math.abs(len(p) - 49)))).toBeLessThan(0.15);
  });
  it('goes over the sharp edges of a box', () => {
    const n = drape(surfaceOf(box()), { cell: 6, wire: 0, frame: front });
    expect(worstEdge(n)).toBeLessThan(0.05);
    expect(n.coverage).toBeGreaterThan(0.75);
  });
  it('covers the side asked for, and starts where told', () => {
    const top = drape(surfaceOf(sphere()), { cell: 5, wire: 0, frame: coverFrame([0, 0, 1], [0, 1, 0], 0) });
    expect(top.nodes.get('0,0')![2]).toBeCloseTo(50, 0);
    const picked = drape(surfaceOf(sphere()), { cell: 5, wire: 0, frame: front, start: [30, -40, 0] });
    expect(dist(picked.nodes.get('0,0')!, [30, -40, 0])).toBeLessThan(0.1);
  });
  it('the angle turns the wires', () => {
    const n = drape(surfaceOf(cylinder()), { cell: 6, wire: 0, frame: coverFrame([0, -1, 0], [0, 0, 1], 45) });
    const a = n.nodes.get('0,0')!, b = n.nodes.get('1,0')!;
    expect(Math.abs((b[2]! - a[2]!) / (b[0]! - a[0]!))).toBeCloseTo(1, 1);
  });
  it('refuses a cell too big for the part, and too fine a mesh', () => {
    expect(() => drape(surfaceOf(box(5, 5, 5)), { cell: 20, wire: 0, frame: front })).toThrow('noCell');
    expect(() => drape(surfaceOf(box(3000, 3000, 3000)), { cell: 1, wire: 0, frame: front })).toThrow('tooFine');
  });
  it('drapes the outside of a hollow part, not the inside seen through its opening', () => {
    const s = surfaceOf(hollowBox());
    expect(s.verts.filter((v) => Math.max(Math.abs(v[0]), Math.abs(v[1])) === 38)).toEqual([]);
    for (const f of [front, coverFrame([0, 0, 1], [0, 1, 0], 0)]) {
      const n = drape(s, { cell: 6, wire: 0.6, frame: f });
      const depth = [...n.nodes.values()].map((p) => Math.max(...p.map(Math.abs)));
      expect(Math.min(...depth)).toBeGreaterThan(39.5);
    }
  });
  it('keeps only the largest piece of a body', () => {
    const big = sphere(), small = box(10, 10, 10, [500, 0, 0]);
    const both = new Float32Array(big.length + small.length); both.set(big); both.set(small, big.length);
    const s = surfaceOf(both);
    expect(Math.max(...s.verts.map((v) => v[0]))).toBeLessThan(51);
  });
});
