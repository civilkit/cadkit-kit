import { describe, expect, it } from 'vitest';
import { subd } from '@ck/part-model';
import { EMPTY, count, edgeLoop, edgeRing, forMode, boxPicked, growEdges, pick, pickLoop, prune } from './selection';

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
  it('a double-click picks the edge loop: round a 2 x 2 x 2 box cage at mid height, 8 edges, closed; it stops at a 3-edge corner', () => {
    const c = subd.boxCage([20, 20, 20], [2, 2, 2]);
    const P = c.points as number[][];
    const mid = (i: number) => Math.abs(P[i]![2]!) < 1e-9;
    const corner = (i: number) => P[i]!.every((x) => Math.abs(Math.abs(x) - 10) < 1e-9);
    // an edge at mid height (z = 0) between two non-corner points
    const ring = subd.cageEdges(c).find(([a, b]) => mid(a) && mid(b))!;
    const loop = edgeLoop(c.faces, ring);
    expect(loop).toHaveLength(8);
    expect(loop.every(([a, b]) => mid(a) && mid(b))).toBe(true);
    expect(new Set(loop.map(([a, b]) => (a < b ? `${a}_${b}` : `${b}_${a}`))).size).toBe(8);
    // an edge from a corner (valence 3) runs one way only, to the next corner: 2 edges
    const fromCorner = subd.cageEdges(c).find(([a, b]) => corner(a) && !corner(b) && !mid(b))!;
    const l2 = edgeLoop(c.faces, fromCorner);
    expect(l2.length).toBe(2);
    expect(edgeLoop(c.faces, [0, 999])).toEqual([]);
    const sel = pickLoop({ points: [1], edges: [fromCorner], faces: [] }, c.faces, ring);
    expect(sel.points).toEqual([]);
    expect(sel.edges).toHaveLength(9);
  });
  it('an edge ring runs across a band of quads: on a 3 x 3 x 3 box cage an edge along x on the top gives the 3 parallel edges of its row ... and round the box', () => {
    const c = subd.boxCage([30, 30, 30], [3, 3, 3]);
    const P = c.points as number[][];
    const top = (i: number) => Math.abs(P[i]![2]! - 15) < 1e-9;
    // an edge on the top face that runs along y at x = -5: its ring crosses the top face's band along x: 3 edges, then down the sides
    const e = subd.cageEdges(c).find(([a, b]) => top(a) && top(b) && Math.abs(P[a]![0]! + 5) < 1e-9 && Math.abs(P[b]![0]! + 5) < 1e-9)!;
    const ring = edgeRing(c.faces, e);
    const dir = (g: [number, number]) => P[g[1]]!.map((v, k) => Math.abs(v - P[g[0]]![k]!));
    expect(ring.length).toBeGreaterThanOrEqual(3);
    expect(new Set(ring.map(([a, b]) => (a < b ? `${a}_${b}` : `${b}_${a}`))).size).toBe(ring.length);
    // every edge of the ring is parallel to the picked one (the same axis)
    const axis = (g: [number, number]) => dir(g).indexOf(Math.max(...dir(g)));
    expect(ring.every((g) => axis(g) === axis(e))).toBe(true);
    // it covers the band across the top: all edges along that axis at the same x-row of the top... and so is longer than 3 only if it continues
    expect(edgeRing(c.faces, [0, 999])).toEqual([]);
    const sel = growEdges({ edges: [e] }, c.faces, 'ring');
    expect(sel.edges).toHaveLength(ring.length);
    expect(growEdges({ edges: [e] }, c.faces, 'loop').edges!.length).toBeGreaterThan(0);
    // two picked edges of the same ring grow to the same set, once each
    expect(growEdges({ edges: [e, ring[1]!] }, c.faces, 'ring').edges).toHaveLength(ring.length);
  });
  it('a box replaces the selection, and with Shift adds to it without duplicates', () => {
    const picked = { points: [1, 2], edges: [[0, 1], [1, 2]] as [number, number][], faces: [3] };
    expect(boxPicked({ points: [9] }, picked, false)).toEqual({ points: [1, 2], edges: picked.edges, faces: [3] });
    const add = boxPicked({ points: [2, 9], edges: [[2, 1]], faces: [3] }, picked, true);
    expect(add.points).toEqual([2, 9, 1]);
    expect(add.edges).toEqual([[2, 1], [0, 1]]);
    expect(add.faces).toEqual([3]);
  });
});
