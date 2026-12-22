import { describe, expect, it } from 'vitest';
import { boundaryReadout, readoutNumber, boundariesPatch, boundaryFromEdges, boundaryFromSketch, boundaryNeedsFace, boundaryWrongCount, boundaryRefs, boundaryOwnFace, magnitudeOf, magnitudePatch, replaceBoundary, continuityOf, continuityPatch, neighbourOf, neighbourPatch } from './boundaryRules';

const edge = (f: string) => ({ kind: 'edge', faces: [f], at: [0, 0, 0] });
const four = [edge('F2.C1'), edge('F2.C2'), edge('F2.C3'), edge('F2.C4')];

describe('boundary surface rules', () => {
  it('takes two profiles or four curves', () => {
    expect(boundaryWrongCount({ boundaries: four })).toBe(false);
    expect(boundaryWrongCount({ boundaries: four.slice(0, 2) })).toBe(false);
    expect(boundaryWrongCount({ boundaries: four.slice(0, 3) })).toBe(true);
    expect(boundaryWrongCount({})).toBe(true);
    expect(boundaryRefs({ boundaries: ['S1', four[0]] }).map((r) => r.kind)).toEqual(['curve', 'edge']);
  });
  it('starts from two picked edges as the profiles', () => {
    expect(boundaryFromEdges(four.slice(0, 2).map((e) => ({ faces: e.faces, at: e.at as [number, number, number] })))).toHaveLength(2);
    expect(boundaryFromEdges(four.slice(0, 3).map((e) => ({ faces: e.faces, at: e.at as [number, number, number] })))).toBeNull();
  });
  it('with two profiles the per-boundary lists have two entries', () => {
    const eff = { boundaries: four.slice(0, 2) };
    expect(continuityPatch(eff, 0, 'G1')).toEqual({ continuity: ['G1', 'G0'] });
    expect(neighbourPatch(eff, 1, 'F9')).toEqual({ neighbours: [null, 'F9'] });
  });
  it('magnitude is per boundary, 1 by default, and all 1 removes the field', () => {
    const eff = { boundaries: four.slice(0, 2) };
    expect(magnitudeOf(eff, 0)).toBe(1);
    expect(magnitudeOf({ ...eff, magnitude: 2 }, 1)).toBe(2);
    expect(magnitudePatch(eff, 0, 1.5)).toEqual({ magnitude: [1.5, 1] });
    expect(magnitudePatch({ ...eff, magnitude: [1.5, 1] }, 0, 1)).toEqual({ magnitude: null });
  });
  it('replacing an edge keeps the others and drops the face named for the old one', () => {
    const eff = { boundaries: four.slice(0, 2), neighbours: ['F9', 'F8'] };
    expect(replaceBoundary(eff, 0, edge('F7.C1'))).toEqual({ boundaries: [edge('F7.C1'), four[1]], neighbours: [null, 'F8'] });
    expect(boundaryOwnFace(eff, 0)).toBe(true);
    expect(boundaryOwnFace({ boundaries: [{ kind: 'sketchCurve', sketch: 'S', entity: 'e1' }] }, 0)).toBe(false);
  });
  it('starts from four picked edges, or the first four curves of a sketch; otherwise nothing', () => {
    expect(boundaryFromEdges([{ faces: ['F1'], at: [1, 2, 3] }])).toBeNull();
    expect(boundaryFromEdges(four.map((e) => ({ faces: e.faces, at: e.at as [number, number, number] })))).toHaveLength(4);
    expect(boundaryFromSketch('F3', ['e1', 'e2', 'e3'])).toBeNull();
    expect(boundaryFromSketch('F3', ['e1', 'e2', 'e3', 'e4', 'e5'])).toEqual(['e1', 'e2', 'e3', 'e4'].map((entity) => ({ kind: 'sketchCurve', sketch: 'F3', entity })));
    expect(boundariesPatch(four)).toEqual({ boundaries: four });
  });
  it('continuity is per boundary, reads a single value for all, and all G0 removes the field', () => {
    expect(continuityOf({}, 2)).toBe('G0');
    expect(continuityOf({ continuity: 'G1' }, 3)).toBe('G1');
    const p = continuityPatch({}, 1, 'G1');
    expect(p).toEqual({ continuity: ['G0', 'G1', 'G0', 'G0'] });
    expect(continuityPatch({ continuity: ['G0', 'G1', 'G0', 'G0'] }, 1, 'G0')).toEqual({ continuity: null });
    expect(continuityPatch({ continuity: 'G1' }, 0, 'G0')).toEqual({ continuity: ['G0', 'G1', 'G1', 'G1'] });
  });
  it('a tangent boundary needs a face unless its edge names exactly one', () => {
    const eff = { boundaries: [edge('F2.C1'), { kind: 'sketchCurve', sketch: 'S', entity: 'e1' }, four[2], four[3]], continuity: ['G1', 'G1', 'G0', 'G0'] };
    expect(boundaryNeedsFace(eff, 0)).toBe(false);
    expect(boundaryNeedsFace(eff, 1)).toBe(true);
    expect(boundaryNeedsFace({ ...eff, ...neighbourPatch(eff, 1, ' F9.C2 ') }, 1)).toBe(false);
    expect(boundaryNeedsFace(eff, 2)).toBe(false);
  });
  it('neighbours: set, read back, and cleared', () => {
    const a = neighbourPatch({}, 2, 'F5.C1');
    expect(a).toEqual({ neighbours: [null, null, 'F5.C1', null] });
    expect(neighbourOf(a, 2)).toBe('F5.C1');
    expect(neighbourPatch(a, 2, '')).toEqual({ neighbours: null });
  });
  it('reads the kernel marker: side deviation and the angle of each tangent boundary', () => {
    expect(boundaryReadout(null)).toBeNull();
    expect(boundaryReadout({ kind: 'blend' })).toBeNull();
    const r = boundaryReadout({ kind: 'boundary', boundaryDeviation: 2e-7, angles: [0.012, null, 0.5, null] })!;
    expect(r.deviation).toBe(2e-7);
    expect(r.angles).toEqual([0.012, null, 0.5, null]);
    expect(boundaryReadout({ kind: 'boundary' })!.angles).toEqual([]);
    expect(boundaryReadout({ kind: 'boundary', angles: [0.01, null] })!.angles).toEqual([0.01, null]);
    expect(readoutNumber(0)).toBe('0');
    expect(readoutNumber(2e-7)).toBe('0');
    expect(readoutNumber(0.0000123)).toBe('0.000012');
    expect(readoutNumber(0.01234)).toBe('0.012');
    expect(readoutNumber(1.23456)).toBe('1.235');
  });
});
