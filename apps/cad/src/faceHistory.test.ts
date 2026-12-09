import { describe, expect, it } from 'vitest';
import { anchorsOf, buildFaceHistory, dotsFor, facesEye } from './faceHistory';

const feats = [
  { id: 'F1', type: 'sketch' },
  { id: 'F2', type: 'extrude', name: 'Base' },
  { id: 'F3', type: 'fillet', edges: ['F2.S.e1|F2.T#0'] },
  { id: 'F4', type: 'hole', face: 'F2.T' },
  { id: 'F5', type: 'shell', faces: ['F2.T'], suppressed: true },
];

describe('buildFaceHistory', () => {
  it('lists the maker first, then every feature that names the face, in document order', () => {
    const h = buildFaceHistory(feats, ['F2.T', 'F2.S.e1']).get('F2.T')!;
    expect(h.map((e) => [e.id, e.role])).toEqual([['F2', 'created'], ['F3', 'used'], ['F4', 'used'], ['F5', 'used']]);
    expect(h[3].suppressed).toBe(true);
    expect(h[0].name).toBe('Base');
  });
  it('reads the faces of an edge name', () => {
    const h = buildFaceHistory(feats, ['F2.S.e1']).get('F2.S.e1')!;
    expect(h.map((e) => e.id)).toEqual(['F2', 'F3']);
  });
  it('lists a feature once and lets created win over used', () => {
    const h = buildFaceHistory([{ id: 'F2', type: 'extrude', again: 'F2.T', more: ['F2.T'] }], ['F2.T']).get('F2.T')!;
    expect(h).toHaveLength(1);
    expect(h[0].role).toBe('created');
  });
  it('ties a surface body named by its feature id to the faces of that surface', () => {
    const f = [{ id: 'F1', type: 'surfacePlanar' }, { id: 'F2', type: 'trimSurface', target: 'F1' }];
    expect(buildFaceHistory(f, ['F1.S']).get('F1.S')!.map((e) => e.id)).toEqual(['F1', 'F2']);
  });
  it('gives an empty list for a face nobody made', () => {
    expect(buildFaceHistory(feats, ['import.1']).get('import.1')).toEqual([]);
  });
});

describe('dotsFor', () => {
  const anchor = { at: [0, 0, 0] as [number, number, number], normal: [0, 0, 1] as [number, number, number], area: 1 };
  it('only marks faces with a history beyond their own making, busiest first', () => {
    const h = buildFaceHistory(feats, ['F2.T', 'F2.S.e1', 'F2.B']);
    const a = new Map([['F2.T', anchor], ['F2.S.e1', anchor], ['F2.B', anchor]]);
    const dots = dotsFor(h, a);
    expect(dots.map((d) => [d.face, d.count])).toEqual([['F2.T', 4], ['F2.S.e1', 2]]);
  });
  it('honours the cap and skips faces without an anchor', () => {
    const h = buildFaceHistory(feats, ['F2.T', 'F2.S.e1']);
    expect(dotsFor(h, new Map([['F2.T', anchor]]))).toHaveLength(1);
    expect(dotsFor(h, new Map([['F2.T', anchor], ['F2.S.e1', anchor]]), 1)).toHaveLength(1);
  });
});

describe('anchorsOf', () => {
  it('puts the anchor on a triangle of the face with its normal', () => {
    const mesh = {
      positions: [0, 0, 0, 2, 0, 0, 0, 2, 0, 5, 5, 5, 6, 5, 5, 5, 6, 5],
      normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 2, 0, 0, 2, 0, 0, 2],
      triFace: [0, 1], faceIds: ['A', 'B'],
    };
    const m = anchorsOf(mesh, ['B']);
    expect([...m.keys()]).toEqual(['B']);
    expect(m.get('B')!.normal).toEqual([0, 0, 1]);
    expect(m.get('B')!.area).toBeCloseTo(0.5);
  });
});

describe('facesEye', () => {
  it('is true only when the normal points at the eye', () => {
    expect(facesEye([0, 0, 0], [0, 0, 1], [0, 0, 10])).toBe(true);
    expect(facesEye([0, 0, 0], [0, 0, 1], [0, 0, -10])).toBe(false);
  });
});
