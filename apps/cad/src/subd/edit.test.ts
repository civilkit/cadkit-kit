import { describe, expect, it } from 'vitest';
import { subd } from '@ck/part-model';
import { subdPlaneOps } from '../subdCreators';
import { mirrorRebuildOps, mirrorStandsApart, isPanel, mirrorOps, mirrorProblem, movedData, rebuildOps, thicknessOps, opensInEditSubd, creaseOps, halfMirrorOps, sideOfSelection, edgeWeight, weightOps, weightToSharpness, sharpnessToWeight, dataOf, extrudeOps, isSubd, levelOps, loopOps, moveOps, opsFor, selectedPoints, shapeOf, cageProblems } from './edit';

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
  it('a crease weight maps to the kernel sharpness and back, and the picked edges report their shared weight', () => {
    expect(weightToSharpness(1)).toBeUndefined();          // a full crease
    expect(weightToSharpness(0)).toBe(0);                  // clears it
    expect(weightToSharpness(0.5)).toBe(2);                // sharp for two levels
    expect(sharpnessToWeight(undefined)).toBe(1);
    expect(sharpnessToWeight(1)).toBe(0.25);
    expect(sharpnessToWeight(9)).toBe(1);
    expect(weightOps(f, [], 0.5)).toBeNull();
    const half = apply(weightOps(f, [[0, 1], [1, 2]], 0.5) as never);
    expect(half.creases).toEqual([[0, 1, 2], [1, 2, 2]]);
    expect(edgeWeight(half, [[1, 0], [1, 2]])).toBe(0.5);   // either direction of an edge
    expect(edgeWeight(half, [[0, 1], [2, 3]])).toBeNull();  // mixed: one creased, one smooth
    expect(edgeWeight(half, [[2, 3]])).toBe(0);
    expect(edgeWeight(half, [])).toBeNull();
    const full = apply(weightOps(half, [[0, 1]], 1) as never);
    expect(edgeWeight(full, [[0, 1]])).toBe(1);
    expect(apply(weightOps(full, [[0, 1], [1, 2]], 0) as never).creases).toEqual([]);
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

describe('body panels: mirror, thickness, rebuild, seam', () => {
  const sheet = (): SubdFeatureLikeT => ({ id: 'F5', type: 'subd', op: 'surface', level: 1, cage: { points: [[0, 1, 0], [0, 2, 0], [0, 3, 0], [10, 1, 0], [10, 2, 0], [10, 3, 0]], faces: [[0, 3, 4, 1], [1, 4, 5, 2]] }, corners: [], creases: [] });
  type SubdFeatureLikeT = Parameters<typeof cageProblems>[0];
  const lines = (dx: number) => [[0, 5, 10].map((y) => [dx, y, 3 + y * 0.1] as [number, number, number])][0];

  it('a sheet or a thickened skin may be open, a solid may not', () => {
    expect(cageProblems(sheet())).toEqual([]);
    expect(cageProblems({ ...sheet(), op: 'add' })).not.toEqual([]);
    expect(cageProblems({ ...sheet(), op: 'add', thickness: { t: 2 } })).toEqual([]);
    expect(isPanel(sheet())).toBe(true);
    expect(isPanel({ id: 'F1', type: 'subd', cage: subd.boxCage([20, 20, 20]) })).toBe(false);
  });
  it('the mirror replaces the feature with one that has (or has not) a symmetry, in one edit', () => {
    const on = mirrorOps(sheet(), true, 'yz');
    expect(on).toHaveLength(1);
    expect(on[0]).toMatchObject({ op: 'replace', id: 'F5', feature: { symmetry: { plane: { kind: 'std', id: 'yz' } }, op: 'surface' } });
    const off = mirrorOps({ ...sheet(), symmetry: {} }, false)[0] as { feature: Record<string, unknown> };
    expect('symmetry' in off.feature).toBe(false);
  });
  it('the mirror says why a half that crosses the plane cannot be mirrored', () => {
    const half = { ...sheet(), cage: { points: sheet().cage!.points.map((p): [number, number, number] => [p[0], p[1] - 2, p[2]]), faces: sheet().cage!.faces } };   // y from -1 to 1: crosses y = 0
    expect(mirrorProblem(half, 'xz')).toMatch(/crosses the symmetry plane/);
    expect(mirrorProblem(sheet(), 'xz')).toBeNull();   // y 1..3: one side, none on the plane: a gap, but not a crossing... checked by the kernel's cases
  });
  it('a thickness makes the open sheet a new body; 0 takes it off again; a closed cage keeps its operation', () => {
    const f = (thicknessOps(sheet(), 2, 'front')[0] as { feature: Record<string, unknown> }).feature;
    expect(f).toMatchObject({ op: 'newBody', thickness: { t: 2, side: 'front' } });
    const back = (thicknessOps(f as never, 0, 'back')[0] as { feature: Record<string, unknown> }).feature;
    expect(back.op).toBe('surface'); expect('thickness' in back).toBe(false);
    const closed = { id: 'F1', type: 'subd', op: 'add', cage: subd.boxCage([20, 20, 20]) };
    expect((thicknessOps(closed as never, 2, 'back')[0] as { feature: Record<string, unknown> }).feature.op).toBe('add');
  });
  it('points on the symmetry plane only slide along it', () => {
    const half = { id: 'F5', type: 'subd', op: 'surface', symmetry: {}, cage: { points: [[0, 0, 0], [0, 5, 0], [10, 0, 0], [10, 5, 0]] as Array<[number, number, number]>, faces: [[0, 2, 3, 1]] } };
    const d = movedData(half as never, [0, 1], [1, 3, 2]);   // y is the plane normal
    expect(d.cage.points[0]).toEqual([1, 0, 2]);   // on the seam: the y part of the move is dropped
    expect(d.cage.points[1]).toEqual([1, 8, 2]);   // off it: the whole move
  });
  it('rebuild gives the cage the sections give, flags hand edits, and has nothing to do without sections', () => {
    const src = { kind: 'sections' as const, sections: [{ sketch: 'S1' }, { sketch: 'S2' }], pointsPerSection: 3, interpolate: true, spacing: 'arcLength' as const };
    const ls = [lines(0), lines(20)];
    const fresh = rebuildOps({ ...sheet(), source: src }, ls)!;
    const built = (fresh.ops[0] as unknown as { feature: { cage: { points: number[][] } } }).feature;
    expect(built.cage.points).toHaveLength(6);
    const unedited = rebuildOps({ ...sheet(), cage: built.cage as never, source: src }, ls)!;
    expect(unedited.edited).toBe(false);
    const hand = { ...sheet(), cage: { ...(built.cage as never as { faces: number[][] }), points: built.cage.points.map((p, i) => (i === 2 ? [p[0], p[1], p[2] + 1] : p)) } as never, source: src };
    expect(rebuildOps(hand, ls)!.edited).toBe(true);
    expect(rebuildOps(sheet(), ls)).toBeNull();
  });
  it('a mirrored half that does not touch the plane stands apart; one with points on the plane does not', () => {
    const apart = { ...sheet(), symmetry: {} };   // y runs from 1 to 3: nothing on y = 0
    expect(mirrorStandsApart(apart)).toBe(true);
    expect(mirrorStandsApart({ ...apart, cage: { points: [[0, 0, 0], [0, 1, 0], [10, 0, 0], [10, 1, 0]], faces: [[0, 2, 3, 1]] } })).toBe(false);
    expect(mirrorStandsApart(sheet())).toBe(false);   // no mirror, nothing to say
  });
  it('the mirror on an unedited panel makes the cage again from the sections for the new setting, so it still equals a rebuild (no false hand-edit warning)', () => {
    const src = { kind: 'sections' as const, sections: [{ sketch: 'S1' }, { sketch: 'S2' }], pointsPerSection: 3, interpolate: true, spacing: 'arcLength' as const };
    // half sections that start on the centre plane y = 0
    const ls = [0, 20].map((x) => [0, 5, 10].map((y) => [x, y, 3 + y * 0.1] as [number, number, number]));
    const first = rebuildOps({ ...sheet(), source: src }, ls)!;
    const base = { ...(first.ops[0] as unknown as { feature: Record<string, unknown> }).feature } as unknown as Parameters<typeof rebuildOps>[0];
    const on = mirrorRebuildOps(base, true, 'xz', ls);
    expect(on.problem).toBeNull();
    const mirrored = (on.ops![0] as unknown as { feature: Record<string, unknown> }).feature as unknown as Parameters<typeof rebuildOps>[0];
    expect(mirrored.symmetry).toEqual({ plane: { kind: 'std', id: 'xz' } });
    expect(rebuildOps(mirrored, ls)!.edited).toBe(false);   // a rebuild gives this very cage
    const off = mirrorRebuildOps(mirrored, false, 'xz', ls);
    const unmirrored = (off.ops![0] as unknown as { feature: Record<string, unknown> }).feature as unknown as Parameters<typeof rebuildOps>[0];
    expect('symmetry' in unmirrored).toBe(false);
    expect(rebuildOps(unmirrored, ls)!.edited).toBe(false);
    // a half that crosses the plane says why and changes nothing
    const cross = [0, 20].map((x) => [-5, 5].map((y) => [x, y, 3] as [number, number, number]));
    const bad = mirrorRebuildOps({ ...base, source: { ...src, pointsPerSection: 2 } } as never, true, 'xz', cross);
    expect(bad.ops).toBeNull(); expect(bad.problem).toMatch(/crosses the symmetry plane|plane/);
    expect(mirrorRebuildOps(sheet(), true, 'xz', ls)).toEqual({ ops: null, problem: null });   // no sections: the plain mirror is used
  });
  it('cuts a closed cage in half at a plane and mirrors the half back (Mirror half)', () => {
    for (const div of [[2, 2, 2], [1, 1, 1], [3, 3, 3]] as Array<[number, number, number]>) {
      const box = { ...f, cage: subd.boxCage([20, 20, 20], div) };
      const r = halfMirrorOps(box, 'xz', 1);
      expect(r.problem).toBeNull();
      const g = (r.ops![0] as unknown as { feature: typeof f & { symmetry?: { plane: { id: string } } } }).feature;
      expect(g.symmetry?.plane.id).toBe('xz');
      const ys = (g.cage.points as number[][]).map((p) => p[1]);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-9);                          // only the Y >= 0 half is kept
      expect(ys.some((y) => Math.abs(y) < 1e-9)).toBe(true);                          // with points on the plane
      // the half is open along the seam and mirrors to a closed cage of the same shape as the whole box
      expect(subd.checkCage(g.cage, { open: true })).toEqual([]);
      const m = subd.mirrorCage({ cage: g.cage, creases: g.creases, corners: g.corners }, { origin: [0, 0, 0], normal: [0, 1, 0] });
      expect(subd.checkCage(m.data.cage)).toEqual([]);
      const ys2 = (m.data.cage.points as number[][]).map((p) => p[1]);
      expect(Math.min(...ys2)).toBeCloseTo(-10, 6); expect(Math.max(...ys2)).toBeCloseTo(10, 6);
    }
    // the other side, and the plane the cage does not cross, and a panel
    const box = { ...f, cage: subd.boxCage([20, 20, 20], [2, 2, 2]) };
    const neg = (halfMirrorOps(box, 'yz', -1).ops![0] as unknown as { feature: typeof f }).feature;
    expect(Math.max(...(neg.cage.points as number[][]).map((p) => p[0]))).toBeLessThanOrEqual(1e-9);
    const off = { ...f, cage: subd.boxCage([20, 20, 20], [2, 2, 2], [0, 100, 0]) };
    expect(halfMirrorOps(off, 'xz').problem).toMatch(/does not cross/);
    expect(halfMirrorOps({ ...f, thickness: { t: 1 } }, 'xz').problem).toMatch(/already mirrored/);
    // creases on the kept half stay, on the cut half go
    const cr = { ...box, creases: [[0, 1]] as never };
    expect(halfMirrorOps(cr, 'xz').ops).not.toBeNull();
  });
  it('a SubD plane (a sheet) is cut in half and mirrored too: half the points, the seam on the plane, open all round', () => {
    const plane = subdPlaneOps({ doc: { features: [] }, box: null } as never)![0] as unknown as { feature: Record<string, unknown> };
    const sheet = { ...f, ...(plane.feature as object), id: 'F9' } as never as typeof f;
    const r = halfMirrorOps(sheet, 'xz', 1);
    expect(r.problem).toBeNull();
    const g = (r.ops![0] as unknown as { feature: typeof f }).feature;
    expect((g.cage.points as number[][]).every((p) => p[1] >= -1e-9)).toBe(true);
    expect(g.cage.faces.length).toBe(8);
    expect(subd.checkCage(g.cage, { open: true })).toEqual([]);
  });
  it('the side kept follows the selection', () => {
    const box = { ...f, cage: subd.boxCage([20, 20, 20], [2, 2, 2]) };
    const P = box.cage.points as number[][];
    const neg = P.findIndex((p) => p[1] < -1);
    expect(sideOfSelection(box, { points: [neg] }, 'xz')).toBe(-1);
    expect(sideOfSelection(box, {}, 'xz')).toBe(1);
  });
});

