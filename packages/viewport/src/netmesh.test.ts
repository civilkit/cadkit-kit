import { describe, expect, it } from 'vitest';
import { isNetGrid, netMesh, netRange, type NetGridData } from './netmesh';

/** A 3 x 3 grid over a flat square, with the given mean curvature values. */
const flat = (mean: Array<number | null>): NetGridData => {
  const points: Array<[number, number, number]> = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) points.push([i, j, 0]);
  return { size: [3, 3], points, normals: points.map(() => [0, 0, 1] as [number, number, number]), gaussian: mean.map((m) => (m === null ? null : m * m)), mean };
};

describe('netMesh', () => {
  it('two triangles per cell and one colour per sample', () => {
    const m = netMesh(flat(Array(9).fill(0.1)), 'mean');
    expect(m.indices.length).toBe(4 * 2 * 3);
    expect(m.positions.length).toBe(27);
    expect(m.colors.length).toBe(27);
    expect(m.legend.mode).toBe('mean');
    expect(m.gaps).toBe(0);
  });
  it('a missing sample is grey and the cells around it are left out', () => {
    const vals: Array<number | null> = Array(9).fill(0.1);
    vals[4] = null;
    const g = flat(vals);
    g.points[4] = null;
    g.normals[4] = null;
    const m = netMesh(g, 'mean');
    expect(m.indices.length).toBe(0);   // the middle sample belongs to all four cells
    expect(m.gaps).toBe(1);
    expect([m.colors[12], m.colors[13], m.colors[14]]).toEqual([expect.closeTo(0.62, 5), expect.closeTo(0.62, 5), expect.closeTo(0.62, 5)]);
  });
  it('a missing normal is taken from the triangles round it', () => {
    const g = flat(Array(9).fill(0));
    g.normals[4] = null;
    const m = netMesh(g, 'mean');
    expect(m.normals[12]).toBeCloseTo(0, 6);
    expect(m.normals[13]).toBeCloseTo(0, 6);
    expect(Math.abs(m.normals[14]!)).toBeCloseTo(1, 6);
  });
  it('a fixed range keeps one scale: the same value is the same colour whatever the rest', () => {
    const a = netMesh(flat([0.1, 0, 0, 0, 0, 0, 0, 0, 0]), 'mean', 0.2);
    const b = netMesh(flat([0.1, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2]), 'mean', 0.2);
    expect([a.colors[0], a.colors[1], a.colors[2]]).toEqual([b.colors[0], b.colors[1], b.colors[2]]);
    expect(a.legend.max).toBe(0.2);
    expect(a.legend.min).toBe(-0.2);
  });
  it('positive curvature is red, negative blue, zero white', () => {
    const m = netMesh(flat([0.3, -0.3, 0, 0, 0, 0, 0, 0, 0]), 'mean', 0.3);
    expect(m.colors[0]).toBeGreaterThan(m.colors[2]!);    // red: more red than blue
    expect(m.colors[3]).toBeLessThan(m.colors[5]!);       // blue
    expect([m.colors[6], m.colors[7], m.colors[8]]).toEqual([1, 1, 1]);
  });
  it('netRange is the 95th percentile of the values', () => {
    expect(netRange(flat([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, null]), 'mean')).toBeCloseTo(0.1, 6);
    expect(netRange(flat(Array(9).fill(null)), 'mean')).toBe(0);
  });
  it('isNetGrid tells an answer from a refusal', () => {
    expect(isNetGrid(flat(Array(9).fill(0)))).toBe(true);
    expect(isNetGrid({ error: 'netInvalid', detail: 'x' })).toBe(false);
    expect(isNetGrid(null)).toBe(false);
  });
});
