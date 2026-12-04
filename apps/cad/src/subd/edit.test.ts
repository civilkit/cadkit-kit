import { describe, expect, it } from 'vitest';
import { subd } from '@ck/part-model';
import { opensInEditSubd, creaseOps, dataOf, extrudeOps, isSubd, levelOps, loopOps, moveOps, opsFor, selectedPoints, shapeOf, cageProblems } from './edit';

const f = { id: 'F1', type: 'subd', cage: subd.boxCage([20, 20, 20]), creases: [], corners: [], level: 1 };
const apply = (ops: Array<{ path?: string; value?: unknown }>) => ({ ...f, ...Object.fromEntries(ops.map((o) => [o.path!, o.value])) });

describe('subd edits', () => {
  it('recognises the feature and carries its three fields as set ops', () => {
    expect(isSubd(f)).toBe(true);
    expect(isSubd({ type: 'extrude' })).toBe(false);
    const ops = opsFor('F1', dataOf(f)) as unknown as Array<{ op: string; id: string; path: string }>;
    expect(ops.map((o) => [o.op, o.id, o.path])).toEqual([['set', 'F1', 'cage'], ['set', 'F1', 'creases'], ['set', 'F1', 'corners']]);
  });
  it('moves the picked points, and a picked face moves its corners', () => {
    expect(moveOps(f, { points: [0] }, [0, 0, 0])).toBeNull();
    const g = apply(moveOps(f, { points: [0] }, [0, 0, 5]) as never);
    expect(g.cage.points[0][2]).toBeCloseTo(f.cage.points[0][2] + 5);
    expect(g.cage.points[1]).toEqual(f.cage.points[1]);
    expect(selectedPoints(f, { faces: [0] })).toHaveLength(4);
    expect(selectedPoints(f, { edges: [[0, 1]] }).sort()).toEqual([0, 1]);
  });
  it('extrudes faces and returns the new selection; nothing to do without a face or a distance', () => {
    expect(extrudeOps(f, [], 5)).toBeNull();
    expect(extrudeOps(f, [1], 0)).toBeNull();
    const r = extrudeOps(f, [1], 5)!;
    const g = apply(r.ops as never);
    expect(g.cage.faces.length).toBeGreaterThan(f.cage.faces.length);
    expect(r.faces).toHaveLength(1);
    expect(cageProblems(g)).toEqual([]);
  });
  it('inserts an edge loop (more faces, still a closed cage)', () => {
    const g = apply(loopOps(f, [0, 1]) as never);
    expect(g.cage.faces.length).toBeGreaterThan(f.cage.faces.length);
    expect(cageProblems(g)).toEqual([]);
  });
  it('creases and uncreases edges', () => {
    expect(creaseOps(f, [])).toBeNull();
    const c = apply(creaseOps(f, [[0, 1]]) as never);
    expect(c.creases).toHaveLength(1);
    const u = apply(creaseOps(c, [[0, 1]], 0) as never);
    expect(u.creases).toHaveLength(0);
  });
  it('the level stays between 1 and 4', () => {
    const lv = (n: number) => (levelOps(f, n)[0] as unknown as { value: number }).value;
    expect([lv(0), lv(2.4), lv(9)]).toEqual([1, 2, 4]);
  });
  it('the viewport shape carries the cage, the creases and the selection', () => {
    const s = shapeOf({ ...f, creases: [[0, 1]] }, { points: [3] });
    expect(s.points).toHaveLength(8);
    expect(s.faces).toHaveLength(6);
    expect(s.creases).toEqual([[0, 1]]);
    expect(s.selected).toEqual({ points: [3] });
  });
});

describe('what a new feature opens', () => {
  it('a SubD solid goes to Edit SubD, anything else to its property form', () => {
    expect(opensInEditSubd({ type: 'subd' })).toBe(true);
    expect(opensInEditSubd({ type: 'extrude' })).toBe(false);
    expect(opensInEditSubd(null)).toBe(false);
  });
});
