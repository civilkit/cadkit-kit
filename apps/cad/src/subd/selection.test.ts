import { describe, expect, it } from 'vitest';
import { EMPTY, count, forMode, pick, prune } from './selection';

describe('Edit SubD selection', () => {
  it('a plain click replaces, Shift adds and removes', () => {
    let s = pick(EMPTY, { kind: 'point', index: 3 }, false);
    expect(s.points).toEqual([3]);
    s = pick(s, { kind: 'point', index: 5 }, true);
    expect(s.points).toEqual([3, 5]);
    s = pick(s, { kind: 'point', index: 3 }, true);
    expect(s.points).toEqual([5]);
    s = pick(s, { kind: 'point', index: 7 }, false);
    expect(s.points).toEqual([7]);
  });
  it('a second plain click on a lone pick clears it, a click on nothing clears all, Shift on nothing keeps it', () => {
    const one = pick(EMPTY, { kind: 'face', index: 2 }, false);
    expect(pick(one, { kind: 'face', index: 2 }, false).faces).toEqual([]);
    expect(count(pick(one, null, false))).toBe(0);
    expect(pick(one, null, true)).toBe(one);
  });
  it('an edge is the same edge either way round', () => {
    const s = pick(EMPTY, { kind: 'edge', edge: [1, 2] }, false);
    expect(pick(s, { kind: 'edge', edge: [2, 1] }, true).edges).toEqual([]);
  });
  it('prune drops what no longer exists, forMode keeps one kind', () => {
    const s = { points: [1, 9], edges: [[1, 2], [3, 9]] as [number, number][], faces: [0, 4] };
    expect(prune(s, 5, 3)).toEqual({ points: [1], edges: [[1, 2]], faces: [0] });
    expect(forMode(s, 'edge')).toEqual({ points: [], edges: s.edges, faces: [] });
  });
});
