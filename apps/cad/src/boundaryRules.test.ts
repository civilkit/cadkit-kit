import { describe, expect, it } from 'vitest';
import { boundaryReadout, readoutNumber, boundaryFromEdges, boundaryFromSketch } from './boundaryRules';

const edge = (f: string) => ({ kind: 'edge', faces: [f], at: [0, 0, 0] as [number, number, number] });
const four = [edge('F2.C1'), edge('F2.C2'), edge('F2.C3'), edge('F2.C4')];
const picked = (n: number) => boundaryFromEdges(four.slice(0, n))?.map((r) => (r ? (r.faces as string[])[0] : null));

describe('boundary surface rules', () => {
  it('one or two picked edges are the U curves; three or four go round the loop', () => {
    expect(picked(1)).toEqual(['F2.C1', null, null, null]);
    expect(picked(2)).toEqual(['F2.C1', null, 'F2.C2', null]);
    expect(picked(3)).toEqual(['F2.C1', 'F2.C2', 'F2.C3', null]);
    expect(picked(4)).toEqual(['F2.C1', 'F2.C2', 'F2.C3', 'F2.C4']);
    expect(boundaryFromEdges([])).toBeNull();
  });
  it('takes the first four curves of a sketch', () => {
    expect(boundaryFromSketch('F3', ['e1', 'e2', 'e3'])).toBeNull();
    expect(boundaryFromSketch('F3', ['e1', 'e2', 'e3', 'e4', 'e5'])).toEqual(['e1', 'e2', 'e3', 'e4'].map((entity) => ({ kind: 'sketchCurve', sketch: 'F3', entity })));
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
