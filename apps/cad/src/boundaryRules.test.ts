import { describe, expect, it } from 'vitest';
import { boundaryReadout, readoutNumber, boundariesPatch, boundaryFromEdges, boundaryFromSketch, boundaryNeedsFace, boundaryNeedsFour, boundaryRefs, continuityOf, continuityPatch, neighbourOf, neighbourPatch } from './boundaryRules';

const edge = (f: string) => ({ kind: 'edge', faces: [f], at: [0, 0, 0] });
const four = [edge('F2.C1'), edge('F2.C2'), edge('F2.C3'), edge('F2.C4')];

describe('boundary surface rules', () => {
  it('needs exactly four boundaries', () => {
    expect(boundaryNeedsFour({ boundaries: four })).toBe(false);
    expect(boundaryNeedsFour({ boundaries: four.slice(0, 3) })).toBe(true);
    expect(boundaryNeedsFour({})).toBe(true);
    expect(boundaryRefs({ boundaries: ['S1', four[0]] }).map((r) => r.kind)).toEqual(['curve', 'edge']);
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
    expect(boundaryReadout({ kind: 'boundary' })!.angles).toEqual([null, null, null, null]);
    expect(readoutNumber(0)).toBe('0');
    expect(readoutNumber(2e-7)).toBe('0');
    expect(readoutNumber(0.0000123)).toBe('0.000012');
    expect(readoutNumber(0.01234)).toBe('0.012');
    expect(readoutNumber(1.23456)).toBe('1.235');
  });
});
