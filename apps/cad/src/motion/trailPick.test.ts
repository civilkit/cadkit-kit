import { describe, expect, it } from 'vitest';
import { faceCentre, trailPick, type TrailMesh } from './trailPick';

// a square of 2 x 2 (two triangles) on component F1's face "a@F1.1", and a triangle of F2's face "b@F2.1"
const mesh: TrailMesh = {
  positions: Float32Array.from([0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 0, 0, 2, 2, 0, 0, 2, 0, 10, 0, 0, 13, 0, 0, 10, 3, 0]),
  triFace: Int32Array.from([0, 0, 1]),
  faceIds: ['a@F1.1', 'b@F2.1'],
};
const ins = new Set(['F1', 'F2']);

describe('a Motion trail pick', () => {
  it('the middle of a face is its centre of area', () => {
    expect(faceCentre(mesh, 'a@F1.1')).toEqual([1, 1, 0]);
    const c = faceCentre(mesh, 'b@F2.1')!;
    expect(c[0]).toBeCloseTo(11, 6);
    expect(c[1]).toBeCloseTo(1, 6);
    expect(faceCentre(mesh, 'nope@F1.1')).toBeNull();
  });
  it('a face pick names its component and a vertex pick finds the component that has a corner there', () => {
    expect(trailPick('b@F2.1', mesh, ins)).toMatchObject({ comp: 'F2' });
    expect(trailPick('v:13,0,0', mesh, ins)).toEqual({ comp: 'F2', point: [13, 0, 0] });
    expect(trailPick('v:2,2,0', mesh, ins)).toEqual({ comp: 'F1', point: [2, 2, 0] });
    expect(trailPick('v:50,50,50', mesh, ins)).toBeNull();
    expect(trailPick('F9.top', mesh, ins)).toBeNull();
  });
});
