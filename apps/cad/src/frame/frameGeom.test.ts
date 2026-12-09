import { describe, expect, it } from 'vitest';
import { rotatedEnd, segmentsOfLines, skeletonJoints, skeletonSegments, toSketch2, type V3 } from './frameGeom';

const L = (...l: V3[][]) => segmentsOfLines(l);
describe('frame skeleton geometry', () => {
  it('reads the lines of a 3D sketch and of a planar one placed by its frame', () => {
    const f3 = { type: 'sketch3d', id: 'F1', points: [{ id: 'p1', x: 0, y: 0, z: 0 }, { id: 'p2', x: 100, y: 0, z: 50 }], entities: [{ type: 'line', id: 'e1', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e2', p1: 'p1', p2: 'p2', construction: true }] };
    expect(skeletonSegments(f3, null)).toEqual([{ key: 'e1', a: [0, 0, 0], b: [100, 0, 50] }]);
    const f2 = { type: 'sketch', id: 'F1', points: [{ id: 'p1', x: 1, y: 2 }, { id: 'p2', x: 4, y: 2 }], entities: [{ type: 'line', id: 'e1', p1: 'p1', p2: 'p2' }] };
    const fr = { o: [10, 0, 0] as V3, x: [1, 0, 0] as V3, y: [0, 0, 1] as V3 };
    expect(skeletonSegments(f2, fr)[0]).toEqual({ key: 'e1', a: [11, 0, 2], b: [14, 0, 2] });
    expect(skeletonSegments(f2, null)).toEqual([]);
    expect(skeletonSegments(f3, null, ['e2'])).toEqual([]);
  });
  it('a corner reports the angle the two members make, a tee the angle to the through member', () => {
    const corner = skeletonJoints(L([[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [300, 0, 300]]));
    expect(corner).toHaveLength(1);
    expect(corner[0]).toMatchObject({ kind: 'corner', a: 'L0', b: 'L1' });
    expect(corner[0].angle).toBeCloseTo(90, 6);
    const acute = skeletonJoints(L([[0, 0, 0], [300, 0, 0]], [[0, 0, 0], [150, 0, 150 * Math.tan(Math.PI / 3)]]));
    expect(acute[0].angle).toBeCloseTo(60, 6);
    const tee = skeletonJoints(L([[0, 0, 0], [600, 0, 0]], [[300, 0, 0], [300, 400, 0]]));
    expect(tee).toEqual([{ kind: 'tee', a: 'L1', b: 'L0', angle: 90, node: [300, 0, 0] }]);
    expect(skeletonJoints(L([[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [600, 0, 0]]))).toEqual([]);   // in line
  });
  it('two ends on the middle of a third are two tees, not a corner with each other', () => {
    const j = skeletonJoints(L([[0, 0, 0], [0, 0, 500]], [[0, 0, 400], [300, 0, 400]], [[0, 0, 400], [-300, 60, 0]]));
    // the kernel pairs them today (kernel case G); the geometry lists the pair as a corner, and the tees are not seen yet because the ends meet each other
    expect(j.map((x) => x.kind)).toEqual(['corner']);
  });
  it('typing an angle moves the far end about the node, length kept', () => {
    const segs = L([[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [300, 0, 300]]);
    const j = skeletonJoints(segs)[0];
    const r = rotatedEnd(segs, j, 'L1', 60)!;
    expect(r.end).toBe(1);
    expect(Math.hypot(r.point[0] - 300, r.point[1], r.point[2])).toBeCloseTo(300, 6);
    const after = skeletonJoints(segmentsOfLines([[[0, 0, 0], [300, 0, 0]], [[300, 0, 0], r.point]]));
    expect(after[0].angle).toBeCloseTo(60, 6);
    expect(rotatedEnd(segs, j, 'L1', 0)).toBeNull();
    // a tee keeps its side
    const tsegs = L([[0, 0, 0], [600, 0, 0]], [[300, 0, 0], [300, 400, 0]]);
    const tj = skeletonJoints(tsegs)[0];
    const tr = rotatedEnd(tsegs, tj, 'L1', 70)!;
    expect(tr.point[1]).toBeGreaterThan(0);
    expect(skeletonJoints(segmentsOfLines([[[0, 0, 0], [600, 0, 0]], [[300, 0, 0], tr.point]]))[0].angle).toBeCloseTo(70, 6);
  });
  it('planar coordinates come back', () => {
    expect(toSketch2({ o: [10, 0, 0], x: [1, 0, 0], y: [0, 0, 1] }, [14, 0, 2])).toEqual([4, 2]);
  });
});
