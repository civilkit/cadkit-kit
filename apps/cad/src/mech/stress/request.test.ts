import { describe, expect, it } from 'vitest';
import { MATERIALS, nearestFace, restLoad, stressRequest, weld, type TriMesh } from './request';

// two faces sharing an edge: a floor square split in two triangles (face "floor") and a wall (face "wall"), 9 numbers a triangle
const mesh: TriMesh = {
  positions: [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0, 10],
  triFace: [0, 0, 1], faceIds: ['F4:floor', 'F4:wall'],
};

describe('the solver mesh', () => {
  it('shares vertices between triangles and keeps each triangle on its face', () => {
    const m = weld(mesh, () => true);
    expect(m.points.length).toBe(5);
    expect(m.triangles.length).toBe(3);
    expect(m.faceIds).toEqual([0, 0, 1]);
    expect(m.names).toEqual(['F4:floor', 'F4:wall']);
  });
  it('keeps only the faces asked for', () => {
    const m = weld(mesh, (f) => f === 'F4:wall');
    expect(m.triangles.length).toBe(1);
    expect(m.points.length).toBe(3);
    expect(m.names).toEqual(['F4:wall']);
  });
  it('puts a load on the face nearest the point it acts at', () => {
    const m = weld(mesh, () => true);
    expect(m.names[nearestFace(m, [5, 5, 1])]).toBe('F4:floor');
    expect(m.names[nearestFace(m, [-1, 3, 4])]).toBe('F4:wall');
  });
});

describe('a load from a moved body, taken back to the assembled part', () => {
  it('undoes the turn and the shift of the pose', () => {
    // the body is turned 90° about z at its origin (10, 0, 0) and lifted by 5
    const half = Math.SQRT1_2;
    const l = restLoad({ at: [10, 2, 5], force: [0, 7, 0], moment: [0, 3, 1] }, { pos: [10, 0, 5], rot: [half, 0, 0, half] }, [10, 0, 0]);
    const close = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 9));
    close(l.at, [12, 0, 0]);
    close(l.force, [7, 0, 0]);
    close(l.moment!, [3, 0, 1]);
  });
});

describe('joint loads on the part', () => {
  // forces that cancel on one face read to the solver as no load at all, and it refuses them as out of balance
  it('gives each joint its own face when two are nearest the same one', () => {
    const m = weld(mesh, () => true);
    const q = stressRequest(m, [{ at: [2, 2, 1], force: [0, 0, 5] }, { at: [8, 8, 2], force: [0, 0, -5] }], MATERIALS.steel);
    expect(q.loads.map((l) => m.names[l.face])).toEqual(['F4:floor', 'F4:wall']);
  });
  it('shares a face only when there are more joints than faces', () => {
    const m = weld(mesh, () => true);
    const q = stressRequest(m, [{ at: [2, 2, 1], force: [0, 0, 1] }, { at: [8, 8, 2], force: [0, 0, 1] }, { at: [8, 2, 1], force: [0, 0, -2] }], MATERIALS.steel);
    expect(q.loads.map((l) => m.names[l.face])).toEqual(['F4:floor', 'F4:wall', 'F4:floor']);
  });
});
