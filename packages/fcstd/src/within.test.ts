import { describe, expect, it } from 'vitest';
import { piecesOutside } from './within';

/** The twelve triangles of a box, fronts outside. */
const box = (a: number[], b: number[]): number[] => {
  const p = (i: number) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]];
  return [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat().flatMap(p);
};
const share = (e: number[], x: number[]) => { const r = piecesOutside(e, x)!; return r.pieces.reduce((s, p) => s + p.length, 0) / r.all; };

describe('how much of a solid is outside another', () => {
  it('boxes in, beside and partly in each other', () => {
    expect(share(box([1, 1, 1], [4, 5, 3]), box([0, 0, 0], [10, 10, 10]))).toBe(0);
    expect(share(box([20, 0, 0], [30, 9, 7]), box([0, 0, 0], [10, 10, 10]))).toBeCloseTo(1, 9);
    expect(share(box([5, 0, 0], [15, 20, 3]), box([0, -1, -1], [10, 30, 9]))).toBeCloseTo(0.5, 2);
    expect(share(box([0, 0, 0], [30, 20, 10]), box([-1, -1, -1], [31, 21, 9]))).toBeCloseTo(0.1, 6); // (along the lines it is exact)
  });
  it('solids of one shape that overlap, and a hole in one', () => {
    const two = [...box([0, 0, 0], [6, 10, 10]), ...box([4, 0, 0], [10, 10, 10])];
    expect(share(box([1, 1, 1], [9, 8, 7]), two)).toBe(0);
    const hole = box([2, 2, 2], [4, 4, 4]), hollow = [...box([0, 0, 0], [10, 10, 10])];
    for (let i = 0; i < hole.length; i += 9) hollow.push(...hole.slice(i, i + 3), ...hole.slice(i + 6, i + 9), ...hole.slice(i + 3, i + 6));
    expect(share(box([1, 1, 1], [5, 5, 5]), hollow)).toBeCloseTo(8 / 64, 2);
  });
  it('nothing to go by', () => {
    expect(piecesOutside([], box([0, 0, 0], [1, 1, 1]))).toBeNull();
    expect(piecesOutside(box([0, 0, 0], [1, 1, 0]), box([0, 0, 0], [1, 1, 1]))).toBeNull();
    expect(piecesOutside(box([0, 0, 0], [1, 2, 3]).slice(0, 72), box([0, 0, 0], [1, 1, 1]))).toBeNull(); // (a side is missing)
  });
});
