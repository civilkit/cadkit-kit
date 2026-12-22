import { describe, expect, it } from 'vitest';
import { boxPickCage, centreOf, centroidOf, edgesOf, pickCage, sameEdge, selectionAfter, type CageShape, type Vec3 } from './cage';

const cube: CageShape = {
  points: [[-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]],
  faces: [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]],
};
// a flat projection: x to the right, y up, 100 px per unit about (500, 500)
const proj = (p: Vec3): [number, number] => [500 + p[0] * 100, 500 - p[1] * 100];

describe('cage', () => {
  it('a cube has twelve edges, each once, lowest point first', () => {
    const e = edgesOf(cube.faces);
    expect(e).toHaveLength(12);
    expect(e.every(([a, b]) => a < b)).toBe(true);
    expect(sameEdge([1, 0], [0, 1])).toBe(true);
  });
  it('picks the nearest point within reach, and nothing outside it', () => {
    expect(pickCage(cube, proj, 602, 398, 'point')).toEqual({ kind: 'point', index: expect.any(Number) });
    const hit = pickCage(cube, proj, 598, 402, 'point');
    expect(hit && hit.kind === 'point' && proj(cube.points[hit.index])).toEqual([600, 400]);
    expect(pickCage(cube, proj, 300, 300, 'point')).toBeNull();
  });
  it('picks an edge by its distance to the segment, not to its ends', () => {
    // the front-bottom edge runs from (-100, -100) to (100, -100) px about the centre: its middle is far from both points
    const h = pickCage(cube, proj, 500, 600 + 3, 'edge');
    expect(h?.kind).toBe('edge');
    expect(pickCage(cube, proj, 500, 560, 'edge')).toBeNull();
  });
  it('picks a face by its centre', () => {
    const h = pickCage(cube, proj, 500, 500, 'face');
    expect(h?.kind).toBe('face');
    expect(centroidOf(cube, 1)).toEqual([0, 0, 1]);
  });
  it('a point behind the camera cannot be picked', () => {
    expect(pickCage(cube, () => null, 500, 500, 'point')).toBeNull();
  });
  it('a plain pick replaces the selection, an additive one adds or removes', () => {
    let s = selectionAfter({}, { kind: 'point', index: 2 }, false);
    expect(s.points).toEqual([2]);
    s = selectionAfter(s, { kind: 'point', index: 5 }, true);
    expect(s.points).toEqual([2, 5]);
    s = selectionAfter(s, { kind: 'point', index: 2 }, true);
    expect(s.points).toEqual([5]);
    expect(selectionAfter(s, null, false)).toEqual({});
    expect(selectionAfter(s, null, true)).toEqual(s);
    expect(selectionAfter({ points: [1] }, { kind: 'edge', edge: [0, 1] }, false)).toEqual({ edges: [[0, 1]] });
  });
  it('the centre of the selected points', () => {
    expect(centreOf(cube, [0, 7])).toEqual([0, 0, 0]);
    expect(centreOf(cube, [])).toBeNull();
  });
});

import { isPicked, pointsOfSelection, rayOnAxis, rayOnPlane } from './cage';
describe('cage drag maths', () => {
  const shape = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][], faces: [[0, 1, 2, 3]] };
  it('a selection moves its points, edge ends and face corners once', () => {
    expect(pointsOfSelection(shape, { points: [4], edges: [[0, 1]], faces: [0] })).toEqual([0, 1, 2, 3, 4]);
  });
  it('knows what is already picked', () => {
    expect(isPicked({ points: [2] }, { kind: 'point', index: 2 })).toBe(true);
    expect(isPicked({ edges: [[1, 0]] }, { kind: 'edge', edge: [0, 1] })).toBe(true);
    expect(isPicked({ faces: [0] }, { kind: 'face', index: 1 })).toBe(false);
  });
  it('a ray meets a plane, and not a parallel one', () => {
    expect(rayOnPlane({ origin: [0, 0, 5], dir: [0, 0, -1] }, [0, 0, 0], [0, 0, 1])).toEqual([0, 0, 0]);
    expect(rayOnPlane({ origin: [0, 0, 5], dir: [1, 0, 0] }, [0, 0, 0], [0, 0, 1])).toBeNull();
  });
  it('the nearest point of an axis to a ray, along the axis', () => {
    // axis X through the origin; a ray down -Z at x = 3 passes over the axis at x = 3
    expect(rayOnAxis({ origin: [3, 0, 5], dir: [0, 0, -1] }, [0, 0, 0], [1, 0, 0])).toBeCloseTo(3);
    expect(rayOnAxis({ origin: [-2, 1, 5], dir: [0, 0, -1] }, [0, 0, 0], [1, 0, 0])).toBeCloseTo(-2);
    expect(rayOnAxis({ origin: [0, 0, 5], dir: [1, 0, 0] }, [0, 0, 0], [1, 0, 0])).toBeNull();
  });
});

describe('boxPickCage', () => {
  // a unit square cage seen flat: x to the right, y up, 100 px per unit
  const sq: CageShape = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [2, 0, 0], [2, 1, 0]], faces: [[0, 1, 2, 3], [1, 4, 5, 2]] };
  const proj = (p: [number, number, number]): [number, number] => [100 * p[0], 100 * p[1]];
  it('picks the points inside, whichever way the box is dragged', () => {
    expect(boxPickCage(sq, proj, { x0: -10, y0: -10, x1: 110, y1: 110 }, 'point', false).points).toEqual([0, 1, 2, 3]);
    expect(boxPickCage(sq, proj, { x0: 110, y0: 110, x1: -10, y1: -10 }, 'point', true).points).toEqual([0, 1, 2, 3]);
    expect(boxPickCage(sq, proj, { x0: 150, y0: 150, x1: 160, y1: 160 }, 'point', false).points).toEqual([]);
  });
  it('a window takes the edges and faces wholly inside; a crossing box also those it touches', () => {
    const win = { x0: -10, y0: -10, x1: 110, y1: 110 };
    expect(boxPickCage(sq, proj, win, 'edge', false).edges).toHaveLength(4);
    expect(boxPickCage(sq, proj, win, 'edge', true).edges.length).toBeGreaterThan(4);    // the edge 1-4 starts inside
    expect(boxPickCage(sq, proj, win, 'face', false).faces).toEqual([0]);
    expect(boxPickCage(sq, proj, win, 'face', true).faces).toEqual([0, 1]);
    // a box that cuts across an edge with no end inside: a crossing box takes it, a window does not
    const cut = { x0: 150, y0: -10, x1: 160, y1: 110 };
    expect(boxPickCage(sq, proj, cut, 'edge', false).edges).toEqual([]);
    expect(boxPickCage(sq, proj, cut, 'edge', true).edges.length).toBeGreaterThan(0);
  });
  it('skips what is not on screen', () => {
    const hide = (p: [number, number, number]): [number, number] | null => (p[0] > 1.5 ? null : [100 * p[0], 100 * p[1]]);
    expect(boxPickCage(sq, hide, { x0: -10, y0: -10, x1: 300, y1: 300 }, 'point', false).points).toEqual([0, 1, 2, 3]);
  });
});
