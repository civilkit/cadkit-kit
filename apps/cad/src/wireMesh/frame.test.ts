import { describe, expect, it } from 'vitest';
import { cutList, cutListCsv, frameWires, PATTERNS, stepCurves, tubes, wireLength, type Wire } from './frame';
import { surfaceOf, Tree, type V3 } from './surface';
import { box, cylinder, sphere } from './testShapes';

const ball = surfaceOf(sphere(50, 48));
const onBall = (w: Wire) => w.points.every((p) => Math.abs(Math.hypot(...p) - 50) < 1.2);

describe('wire frame patterns', () => {
  it('sections: two families of rings round a ball, at the spacing, on the skin', () => {
    const r = frameWires(ball, { pattern: 'sections', spacing: 25 });
    expect(r.wires).toHaveLength(8);   // four planes each way across 100 mm
    for (const w of r.wires) { expect(w.closed).toBe(true); expect(onBall(w)).toBe(true); }
    expect(r.joints).toBeGreaterThan(20);
    // a ring 12.5 mm off the middle
    expect(Math.max(...r.wires.map(wireLength))).toBeCloseTo(2 * Math.PI * Math.sqrt(2500 - 12.5 ** 2), -1);
  });
  it('triangles and hexagons cover the whole skin with cells about the spacing across', () => {
    const tri = frameWires(ball, { pattern: 'triangles', spacing: 20 }), hex = frameWires(ball, { pattern: 'hexagons', spacing: 20 });
    for (const r of [tri, hex]) {
      expect(r.wires.length).toBeGreaterThan(40);
      expect(r.wires.every(onBall)).toBe(true);
      const pts = r.wires.flatMap((w) => w.points);
      for (let i = 0; i < 3; i++) { expect(Math.min(...pts.map((p) => p[i]!))).toBeLessThan(-40); expect(Math.max(...pts.map((p) => p[i]!))).toBeGreaterThan(40); }
    }
    // a honeycomb has three wires at a joint, triangles about six, so triangles use more wire
    const total = (w: Wire[]) => w.reduce((s, x) => s + wireLength(x), 0);
    expect(total(tri.wires)).toBeGreaterThan(total(hex.wires) * 1.4);
    expect(hex.joints).toBeGreaterThan(tri.joints);
  });
  it('puts a rim wire round an open border, and none round a closed skin', () => {
    const open = frameWires(surfaceOf(cylinder(30, 60, 90)), { pattern: 'sections', spacing: 20 });
    expect(open.wires.filter((w) => w.rim)).toHaveLength(2);
    expect(frameWires(ball, { pattern: 'sections', spacing: 25 }).wires.some((w) => w.rim)).toBe(false);
  });
  it('a hairline crack in a closed skin is not a border', () => {
    // a box with one face tessellated differently from its neighbours: a point in the middle of an edge they do not have
    const soup = Array.from(box(40, 40, 40));
    const a = soup.slice(0, 3), b = soup.slice(3, 6), c = soup.slice(6, 9), m = a.map((x, i) => (x + b[i]!) / 2);
    const cracked = new Float32Array([...a, ...m, ...c, ...m, ...b, ...c, ...soup.slice(9)]);
    expect(frameWires(surfaceOf(cracked), { pattern: 'sections', spacing: 20 }).wires.some((w) => w.rim)).toBe(false);
  });
  it('a square grid is the draped net as long wires', () => {
    const g = frameWires(ball, { pattern: 'grid', spacing: 20, front: [0, -1, 0], up: [0, 0, 1] });
    expect(g.wires.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...g.wires.map(wireLength))).toBeGreaterThan(80);
  });
});

describe('cage and body edges', () => {
  it('lines outside the skin are laid along it, and straight runs become one wire', () => {
    // three cage edges floating above a ball: two that carry on from each other, one off at a right angle
    const e: V3[][] = [[[-30, 0, 60], [0, 0, 60]], [[0, 0, 60], [30, 0, 60]], [[0, 0, 60], [0, 30, 60]]];
    const r = frameWires(ball, { pattern: 'edges', spacing: 10, edges: e });
    expect(r.wires).toHaveLength(2);
    expect(r.wires.every(onBall)).toBe(true);
    expect(r.wires.every((w) => w.points.length > 3)).toBe(true);
    expect(r.joints).toBe(1);
    expect(PATTERNS).toContain('edges');
  });
});

describe('making them', () => {
  const two: Wire[] = [{ points: [[0, 0, 0], [100, 0, 0]], closed: false }, { points: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]], closed: true, rim: true }];
  it('tubes are closed solids of the gauge', () => {
    const m = tubes([two[0]!], 2, 16);
    let vol = 0;
    const p = (i: number): V3 => [m.vertices[3 * i]!, m.vertices[3 * i + 1]!, m.vertices[3 * i + 2]!];
    const edges = new Map<string, number>();
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [p(m.indices[t]!), p(m.indices[t + 1]!), p(m.indices[t + 2]!)];
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (let k = 0; k < 3; k++) { const i = m.indices[t + k]!, j = m.indices[t + ((k + 1) % 3)]!, key = i < j ? `${i},${j}` : `${j},${i}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
    }
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
    expect(vol).toBeCloseTo(8 * Math.sin(Math.PI / 8) * 100, 3);   // a 16-sided tube of radius 1, length 100
    expect(new Tree([[0, 0, 0]], []) && m.vertices.length).toBeGreaterThan(0);
  });
  it('the cut list gives each length, the total and the weight', () => {
    const c = cutList(two, 2, 7850, 3);
    expect(c.rows.map((r) => r.length)).toEqual([100, 40]);
    expect(c.total).toBe(140);
    expect(c.weight).toBeCloseTo((Math.PI * 1 * 140 * 7850) / 1e6, 3);
    const csv = cutListCsv(c);
    expect(csv).toContain('2,rim,40.0');
    expect(csv).toContain('total,,140.0');
    expect(csv).toContain('joints,,3');
  });
  it('STEP carries the wire centre lines', () => {
    const s = stepCurves(two, 'frame');
    expect(s.startsWith('ISO-10303-21;')).toBe(true);
    expect(s.match(/=POLYLINE\(/g)).toHaveLength(2);
    expect(s).toContain('GEOMETRIC_CURVE_SET');
    expect(s.trimEnd().endsWith('END-ISO-10303-21;')).toBe(true);
  });
});
