import { describe, expect, it } from 'vitest';
import { edgePolylines, refLight, type RefWorld } from './refHover';

const world = (over: Partial<RefWorld> = {}): RefWorld => ({
  canHighlight: (n) => ['F3.top', 'F3.side', 'F3.top|F3.side#1', '@body:A'].includes(n) || /^v:/.test(n),
  featureIds: new Set(['F1', 'F2', 'F3']),
  edges: [{ key: 'F3.top|F3.side#1', faces: ['F3.top', 'F3.side'], mid: [1, 2, 3] }],
  ...over,
});

describe('what a card reference lights in the view', () => {
  it('a face, a body and a vertex name are lit by that name', () => {
    expect(refLight('F3.top', world())).toEqual({ kind: 'name', name: 'F3.top' });
    expect(refLight('@body:A', world())).toEqual({ kind: 'name', name: '@body:A' });
    expect(refLight('v:1,2,3', world())).toEqual({ kind: 'name', name: 'v:1,2,3' });
  });
  it('a feature id (a sketch, a path, a pattern seed) lights that feature', () => {
    expect(refLight('F2', world())).toEqual({ kind: 'feature', id: 'F2' });
  });
  it('an edge reference lights the edge between its two faces', () => {
    expect(refLight({ faces: ['F3.top', 'F3.side'], at: [1, 2, 3] }, world())).toEqual({ kind: 'name', name: 'F3.top|F3.side#1' });
  });
  it('a body reference of Combine / Move / Scale lights its body, face, feature or surface; a lump has nothing of its own', () => {
    expect(refLight({ body: '@body:A' }, world())).toEqual({ kind: 'name', name: '@body:A' });
    expect(refLight({ face: 'F3.top' }, world())).toEqual({ kind: 'name', name: 'F3.top' });
    expect(refLight({ feature: 'F2' }, world())).toEqual({ kind: 'feature', id: 'F2' });
    expect(refLight({ surface: 'F9' }, world())).toEqual({ kind: 'none', broken: true });
    expect(refLight({ lump: 1 }, world())).toEqual({ kind: 'none', broken: false });
  });
  it('a corner given by its position lights the vertex there; one that is gone is broken', () => {
    expect(refLight([1, 2, 3], world())).toEqual({ kind: 'name', name: 'v:1,2,3' });
    expect(refLight([1, 2, 3], world({ canHighlight: () => false }))).toEqual({ kind: 'none', broken: true });
  });
  it('a name that is no longer there is broken and lights nothing', () => {
    expect(refLight('F3.gone', world())).toEqual({ kind: 'none', broken: true });
    expect(refLight('F9', world())).toEqual({ kind: 'none', broken: true });
    expect(refLight('@body:Z', world())).toEqual({ kind: 'none', broken: true });
    expect(refLight({ faces: ['F9.a', 'F9.b'], at: [0, 0, 0] }, world())).toEqual({ kind: 'none', broken: true });
  });
  it('an empty value, or a plain word that names no model item (a standard plane), is neither lit nor broken', () => {
    expect(refLight('', world())).toEqual({ kind: 'none', broken: false });
    expect(refLight('right', world())).toEqual({ kind: 'none', broken: false });
  });
});

describe('the border edge of a sheet, named by one face (the Extend creator\'s own reference)', () => {
  const sheet = world({ canHighlight: () => true, edges: [
    { key: 'F3.S.top#1', faces: ['F3.S.top'], mid: [0, 15, 2], pts: [[0, 0, 0], [0, 30, 4]] } as never,
    { key: 'F3.S.top#2', faces: ['F3.S.top'], mid: [30, 15, 2], pts: [[30, 0, 0], [30, 30, 4]] } as never,
    { key: 'F3.top|F3.side#1', faces: ['F3.top', 'F3.side'], mid: [1, 2, 3] },
  ] });
  it('lights the border edge nearest its point and is not marked broken', () => {
    expect(refLight({ faces: ['F3.S.top'], at: [0, 15, 2] }, sheet)).toEqual({ kind: 'name', name: 'F3.S.top#1' });
    expect(refLight({ faces: ['F3.S.top'], at: [30, 15, 2] }, sheet)).toEqual({ kind: 'name', name: 'F3.S.top#2' });
  });
  it('a one-face reference to a face that is gone is still broken, and does not light a two-face edge', () => {
    expect(refLight({ faces: ['F9.S.top'], at: [0, 15, 2] }, sheet)).toEqual({ kind: 'none', broken: true });
    expect(refLight({ faces: ['F3.top'], at: [1, 2, 3] }, sheet)).toEqual({ kind: 'none', broken: true });
  });
});

describe('the lines of edges that are no longer in the view', () => {
  const pts = [[0, 0, 0], [5, 0, 0]];
  const w = world({ edges: [{ key: 'F3.top|F3.side#1', faces: ['F3.top', 'F3.side'], mid: [2.5, 0, 0], pts } as never] });
  const ref = { faces: ['F3.top', 'F3.side'], at: [2.5, 0, 0] };
  it('a Fillet or Chamfer edge reference gives the polyline of its edge on the body before the feature', () => {
    expect(edgePolylines([ref], w)).toEqual([pts]);
    expect(edgePolylines([ref, ref], w)).toEqual([pts, pts]);   // a run chip lights every edge of the run
  });
  it('gives nothing for a reference that is not an edge, or an edge without a polyline', () => {
    expect(edgePolylines(['F3.top'], w)).toBeNull();
    expect(edgePolylines([ref], world())).toBeNull();
    expect(edgePolylines([], w)).toBeNull();
  });
});
