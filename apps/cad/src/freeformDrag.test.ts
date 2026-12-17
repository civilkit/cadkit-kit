import { describe, expect, it } from 'vitest';
import { addDragEdit } from './freeformDrag';
import type { NetData, V3 } from './netEdit';

const net = (): NetData => {
  const points: V3[] = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) points.push([i, j, 0]);
  return { face: 'F2.S.top', kind: 'bspline', degree: [3, 3], knots: [[0, 0, 0, 0, 1, 2, 2, 2, 2], [0, 0, 0, 0, 1, 2, 2, 2, 2]], size: [5, 5], points, weights: null, ties: [], exact: true, freeform: { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 } };
};

describe('Freeform editor net', () => {
  it('a drag adds an edit, or adds to the plain edit of the same points; ring points are ignored', () => {
    const n = net();
    const a = addDragEdit(n, [], [12], [0, 0, 2]);
    expect(a).toEqual([{ points: [[2, 2]], dx: 0, dy: 0, dz: 2 }]);
    expect(addDragEdit(n, a, [12], [1, 0, 1])).toEqual([{ points: [[2, 2]], dx: 1, dy: 0, dz: 3 }]);
    expect(addDragEdit(n, a, [6], [0, 0, 1])).toHaveLength(2);
    expect(addDragEdit(n, a, [0, 24], [0, 0, 1])).toBe(a);
    expect(addDragEdit(n, a, [12], [0, 0, 0])).toBe(a);
    expect(addDragEdit(n, [{ points: [[2, 2]], dz: 1, frame: 'face' }], [12], [0, 0, 1])).toHaveLength(2);
  });
});
