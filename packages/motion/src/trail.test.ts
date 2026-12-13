import { describe, expect, it } from 'vitest';
import type { Rigid } from './model';
import { simplifyTrail, trailLength, trailOf } from './trail';

const shift = (x: number, y = 0, z = 0): Rigid => ({ r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, y, z] });
// a quarter turn about Z: (x, y) -> (-y, x)
const quarter: Rigid = { r: [0, -1, 0, 1, 0, 0, 0, 0, 1], t: [0, 0, 0] };

describe('the trail of a point', () => {
  it('follows the component frame by frame; a frame where it does not move keeps the point', () => {
    const frames = [new Map<string, Rigid>(), new Map([['A', shift(5)]]), new Map([['A', shift(10, 2)], ['B', shift(99)]])];
    expect(trailOf(frames, { comp: 'A', point: [1, 1, 0] })).toEqual([[1, 1, 0], [6, 1, 0], [11, 3, 0]]);
  });
  it('a turn carries the point round', () => {
    const p = trailOf([new Map([['A', quarter]])], { comp: 'A', point: [2, 0, 0] })[0];
    expect(p[0]).toBeCloseTo(0, 12);
    expect(p[1]).toBeCloseTo(2, 12);
  });
  it('runs of one place become one vertex, and the length is along the line', () => {
    const path = simplifyTrail([[0, 0, 0], [0, 0, 0], [3, 4, 0], [3, 4, 0], [3, 4, 5]]);
    expect(path).toEqual([[0, 0, 0], [3, 4, 0], [3, 4, 5]]);
    expect(trailLength(path)).toBeCloseTo(10, 12);
  });
});
