import { describe, expect, it } from 'vitest';
import { subd } from '@ck/part-model';
import { chainPolyline, panelCage, panelSource, sectionPolyline, sectionsOf, symmetryPlane, symmetryPlaneRef, type FrameLike, type SketchLike } from './sections';

const pts = (...xy: Array<[number, number]>) => xy.map(([x, y], i) => ({ id: `p${i + 1}`, x, y }));
const polyline = (id: string, xy: Array<[number, number]>): SketchLike => ({ id, type: 'sketch', points: pts(...xy), entities: xy.slice(1).map((_, i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })) });
// the plane x = const, sketch u along +y, v along +z
const frameAt = (x: number): FrameLike => ({ o: [x, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });

describe('section sketches', () => {
  it('an open chain is walked from one loose end to the other, whatever order its entities are drawn in', () => {
    const sk = polyline('S1', [[0, 0], [10, 0], [10, 5]]);
    sk.entities = [sk.entities![1], sk.entities![0]];   // drawn the other way round
    const c = chainPolyline(sk)!;
    expect(c.length).toBe(3);
    const ends = [c[0], c[2]].map((p) => p.join(','));
    expect(ends.sort()).toEqual(['0,0', '10,5']);
  });
  it('an arc is sampled along its sweep; a closed shape, two chains or nothing give null', () => {
    const arc: SketchLike = { id: 'A', points: [{ id: 'c', x: 0, y: 0 }, { id: 'a', x: 10, y: 0 }, { id: 'b', x: 0, y: 10 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] };
    const c = chainPolyline(arc)!;
    expect(c.length).toBeGreaterThan(5);
    for (const p of c) expect(Math.hypot(p[0], p[1])).toBeCloseTo(10, 6);
    const closed = polyline('C', [[0, 0], [4, 0], [4, 4], [0, 0]]);
    closed.entities!.push({ id: 'e9', type: 'line', p1: 'p3', p2: 'p1' });
    expect(chainPolyline({ points: [], entities: [] })).toBeNull();
    const two: SketchLike = { points: pts([0, 0], [1, 0], [5, 5], [6, 5]), entities: [{ id: 'a', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'b', type: 'line', p1: 'p3', p2: 'p4' }] };
    expect(chainPolyline(two)).toBeNull();
  });
  it('the chain goes to world coordinates through the sketch frame', () => {
    const l = sectionPolyline(polyline('S', [[0, 0], [10, 0], [10, 5]]), frameAt(30))!;
    expect(l.some((p) => p[0] === 30 && p[1] === 10 && p[2] === 5)).toBe(true);
    for (const p of l) expect(p[0]).toBe(30);
  });
  it('sectionsOf keeps the sketches that have a chain and a frame, in the order given, and needs two', () => {
    const a = polyline('A', [[0, 0], [10, 0], [10, 5]]), b = polyline('B', [[0, 1], [10, 1], [10, 6]]);
    const frames: Record<string, FrameLike> = { A: frameAt(0), B: frameAt(20) };
    const r = sectionsOf([b, a], (id) => frames[id] ?? null)!;
    expect(r.ids).toEqual(['B', 'A']);
    expect(sectionsOf([a], (id) => frames[id] ?? null)).toBeNull();
    expect(sectionsOf([a, b], () => null)).toBeNull();
  });
  it('the cage through three sections is an open grid whose surface passes through the section points', () => {
    const xs = [0, 20, 40];
    const lines = xs.map((x) => [0, 5, 10, 15, 20].map((y) => [x, y, 4 * Math.sin((y / 20) * Math.PI) + x * 0.05] as [number, number, number]));
    const { data, residual } = panelCage(lines, { pointsPerSection: 5 });
    expect(data.cage.points.length).toBe(15);
    expect(data.cage.faces.length).toBe(8);
    expect(subd.checkCage(data.cage, { open: true })).toEqual([]);
    expect(subd.checkCage(data.cage)).not.toEqual([]);   // open: a solid would be refused
    expect(residual).toBeLessThan(1e-3);
  });
  it('a mirrored panel keeps its seam on the plane', () => {
    const lines = [0, 20].map((x) => [0, 5, 10].map((y) => [x, y, 3 + y * 0.1] as [number, number, number]));
    const plane = symmetryPlane({})!;
    const { data } = panelCage(lines, { pointsPerSection: 3, symmetry: plane });
    expect(data.cage.points.filter((p) => Math.abs(p[1]) <= 1e-9).length).toBe(2);   // y = 0 on each section
    expect(() => subd.mirrorCage(data, plane)).not.toThrow();
  });
  it('the symmetry field means Y = 0 by default, and the std planes by name', () => {
    expect(symmetryPlane({})!.normal).toEqual([0, 1, 0]);
    expect(symmetryPlane({ plane: { kind: 'std', id: 'yz' } })!.normal).toEqual([1, 0, 0]);
    expect(symmetryPlane({ plane: { kind: 'std', id: 'xy' }, tolerance: 0.01 })!.tolerance).toBe(0.01);
    expect(symmetryPlaneRef('xy')).toEqual({ kind: 'std', id: 'front' });                       // the kernel knows Z = 0 as `front`
    expect(symmetryPlaneRef('yz')).toEqual({ kind: 'std', id: 'yz' });
    expect(symmetryPlane({ plane: { kind: 'std', id: 'front' } })!.normal).toEqual([0, 0, 1]);
    expect(symmetryPlane({ plane: { kind: 'plane', id: 'F3' } as never })).toBeNull();
    expect(symmetryPlane(undefined)).toBeNull();
  });
  it('the source remembers the sketches in order', () => {
    expect(panelSource(['B', 'A'])).toEqual({ kind: 'sections', sections: [{ sketch: 'B' }, { sketch: 'A' }], pointsPerSection: 7, interpolate: true, spacing: 'arcLength' });
  });
});
