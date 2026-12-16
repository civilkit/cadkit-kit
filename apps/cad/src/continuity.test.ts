import { describe, expect, it } from 'vitest';
import { DEFAULT_TOL, achievedLevel, metricsOf, pickEdges, planFor, polylineOf, ratiosOf, readReport, worstEdge, worstRatio, type ContEdge, type ContSample } from './continuity';

const smp = (o: Partial<ContSample> = {}, x = 0): ContSample => ({ at: [x, 0, 0], gap: 0, angle: 0, g2: 0, g3: null, status: 'ok', ...o });
const edge = (o: Partial<ContEdge> = {}): ContEdge => ({ key: 'A|B#0', faces: ['A', 'B'], kind: 'judged', status: 'ok', length: 10, max: [0, 0, 0, null], worst: smp(), samples: [smp({}, 0), smp({}, 1)], ...o });

describe('readReport', () => {
  const raw = {
    required: 'G2', tol: { gap: 0.01, angle: 0.1, curvature: 0.05, rate: 0.1 },
    edges: [
      { key: 'F2.S.e1|F3.S.e2#0', faces: ['F2.S.e1', 'F3.S.e2'], kind: 'judged', status: 'fail', length: 12.5, max: [0.001, 0.02, 0.9, null],
        worst: { t: 0.5, s: 6, at: [1, 2, 3], normal: [0, 0, 1], gap: 0.001, angle: 0.02, curvature: [0, 0.3], g2: 0.9, rate: null, g3: null, fails: 'G2', status: 'fail', level: 'G2' },
        samples: [{ at: [0, 0, 0], gap: 0, angle: 0, g2: 0.9, g3: null, status: 'fail' }, { at: [1, 0, 0], gap: 0, angle: 0, g2: 0.8, g3: null, status: 'fail' }, { at: 'bad' }] },
      { key: 'x|y#1', faces: ['x', 'y'], kind: 'corner', status: null, length: 3, max: [null, null, null, null], worst: null, samples: [] },
      { nokey: true },
    ],
  };
  it('reads the kernel reply, dropping what is not an edge or a sample', () => {
    const r = readReport(raw)!;
    expect(r.required).toBe('G2');
    expect(r.tol).toEqual(DEFAULT_TOL);
    expect(r.edges.map((e) => e.key)).toEqual(['F2.S.e1|F3.S.e2#0', 'x|y#1']);
    expect(r.edges[0].samples).toHaveLength(2);
    expect(r.edges[0].worst?.g2).toBe(0.9);
    expect(r.edges[1].kind).toBe('corner');
  });
  it('falls back to the default tolerances and refuses what is not a report', () => {
    expect(readReport({ edges: [] })!.tol).toEqual(DEFAULT_TOL);
    expect(readReport(null)).toBeNull();
    expect(readReport({})).toBeNull();
    expect(readReport('x')).toBeNull();
  });
});

describe('ratios and colouring input', () => {
  it('a sample at its tolerances has ratio 1 everywhere; levels above the required one are not judged', () => {
    const s = smp({ gap: 0.01, angle: 0.1, g2: 0.05 });
    expect(ratiosOf(s, DEFAULT_TOL, 'G2')).toEqual({ gap: 1, angle: 1, curvature: 1, rate: null });
    expect(ratiosOf(s, DEFAULT_TOL, 'G0')).toMatchObject({ gap: 1, angle: 0, curvature: 0 });
    expect(worstRatio(smp({ gap: 0, angle: 0, g2: 0.5 }), DEFAULT_TOL, 'G2')).toBeCloseTo(10);
    expect(worstRatio(smp({ gap: 0, angle: 0, g2: 0.5 }), DEFAULT_TOL, 'G1')).toBe(0);
    expect(ratiosOf(smp({ g3: 0.2 }), DEFAULT_TOL, 'G3').rate).toBeCloseTo(2);
  });
  it('an edge becomes a polyline of its sample points with a ratio each; corners and open edges are not drawn', () => {
    const e = edge({ samples: [smp({ g2: 0.05 }, 0), smp({ g2: 0.1 }, 1), smp({ g2: 0 }, 2)] });
    const p = polylineOf(e, DEFAULT_TOL, 'G2')!;
    expect(p.points).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
    expect(p.ratios.map((r) => Math.round(r * 100) / 100)).toEqual([1, 2, 0]);
    expect(polylineOf(edge({ kind: 'corner', samples: [] }), DEFAULT_TOL, 'G2')).toBeNull();
    expect(polylineOf(edge({ samples: [smp()] }), DEFAULT_TOL, 'G2')).toBeNull();
  });
});

describe('metrics and achieved level', () => {
  it('lists the rows up to the required level in display units (mm, degrees, per cent)', () => {
    const e = edge({ max: [0.005, 0.4, 0.2, null] });
    const m = metricsOf(e, DEFAULT_TOL, 'G2');
    expect(m.map((x) => x.id)).toEqual(['gap', 'angle', 'curvature']);
    expect(m[0]).toMatchObject({ unit: 'mm', value: 0.005, tol: 0.01 });
    expect(m[0].ratio).toBeCloseTo(0.5);
    expect(m[1]).toMatchObject({ unit: 'deg', ratio: expect.closeTo(4, 6) });
    expect(m[2]).toMatchObject({ unit: '%', value: expect.closeTo(20, 6), tol: expect.closeTo(5, 6) });
    expect(metricsOf(e, DEFAULT_TOL, 'G0').map((x) => x.id)).toEqual(['gap']);
    expect(metricsOf(e, DEFAULT_TOL, 'G3').map((x) => x.id)).toEqual(['gap', 'angle', 'curvature']);   // no rate measured
    expect(metricsOf(edge({ kind: 'corner' }), DEFAULT_TOL, 'G2')).toEqual([]);
  });
  it('the achieved level is the highest one met with every lower one met', () => {
    expect(achievedLevel(edge({ max: [0.005, 0.05, 0.01, 0.05] }), DEFAULT_TOL)).toBe('G3');
    expect(achievedLevel(edge({ max: [0.005, 0.05, 0.01, null] }), DEFAULT_TOL)).toBe('G2');
    expect(achievedLevel(edge({ max: [0.005, 0.05, 0.9, null] }), DEFAULT_TOL)).toBe('G1');
    expect(achievedLevel(edge({ max: [0.005, 5, 0.01, null] }), DEFAULT_TOL)).toBe('G0');
    expect(achievedLevel(edge({ max: [0.5, 0, 0, null] }), DEFAULT_TOL)).toBe('none');
    expect(achievedLevel(edge({ kind: 'open' }), DEFAULT_TOL)).toBe('none');
  });
  it('the worst edge is the one with the largest ratio; corners never count', () => {
    const a = edge({ key: 'a', max: [0, 0.05, 0.01, null] }), b = edge({ key: 'b', max: [0, 0.05, 0.4, null] }), c = edge({ key: 'c', kind: 'corner', max: [null, null, null, null] });
    expect(worstEdge([a, b, c], DEFAULT_TOL, 'G2')?.key).toBe('b');
    expect(worstEdge([a, b], DEFAULT_TOL, 'G1')?.key).toBe('a');   // equal at G1: the first
    expect(worstEdge([c], DEFAULT_TOL, 'G2')).toBeNull();
    expect(worstEdge([], DEFAULT_TOL, 'G2')).toBeNull();
  });
});

describe('what a selection asks for', () => {
  it('one edge asks for the faces on both sides and picks its edge back', () => {
    const p = planFor(['F2.S.e1|F3.S.e2#4'], false)!;
    expect(p).toMatchObject({ kind: 'edge', whole: false, faces: ['F2.S.e1', 'F3.S.e2'] });
    const same = edge({ key: 'F2.S.e1|F3.S.e2#0', faces: ['F2.S.e1', 'F3.S.e2'] }), twin = edge({ key: 'F2.S.e1|F3.S.e2#4', faces: ['F2.S.e1', 'F3.S.e2'] }), other = edge({ key: 'F2.S.e1|F9#1', faces: ['F2.S.e1', 'F9'] });
    const rep = { required: 'G2' as const, tol: DEFAULT_TOL, edges: [same, twin, other, twin] };
    expect(pickEdges(rep, p).map((e) => e.key)).toEqual(['F2.S.e1|F3.S.e2#4']);
    const p2 = planFor(['F3.S.e2|F2.S.e1#9'], false)!;   // no key match: the first edge of that face pair
    expect(pickEdges(rep, p2).map((e) => e.key)).toEqual(['F2.S.e1|F3.S.e2#0']);
  });
  it('two faces ask for the edges they share, one face for all of its edges, whole for the body', () => {
    const e1 = edge({ key: 'A|B#0', faces: ['A', 'B'] }), e2 = edge({ key: 'A|C#1', faces: ['A', 'C'] });
    const rep = { required: 'G2' as const, tol: DEFAULT_TOL, edges: [e1, e2] };
    expect(pickEdges(rep, planFor(['A', 'B'], false)!).map((e) => e.key)).toEqual(['A|B#0']);
    expect(pickEdges(rep, planFor(['A'], false)!).map((e) => e.key)).toEqual(['A|B#0', 'A|C#1']);
    const w = planFor([], true)!;
    expect(w).toMatchObject({ kind: 'all', whole: true, faces: [] });
    expect(pickEdges(rep, w)).toHaveLength(2);
  });
  it('nothing usable (empty, three faces, faces mixed with edges) asks for nothing', () => {
    expect(planFor([], false)).toBeNull();
    expect(planFor(['A', 'B', 'C'], false)).toBeNull();
    expect(planFor(['A', 'B|C#0'], false)).toBeNull();
  });
});

describe('a number the kernel did not measure is never read as perfect', () => {
  it('keeps a missing gap, angle or curvature as null in a sample', () => {
    const r = readReport({ edges: [{ key: 'A|B#0', kind: 'judged', samples: [{ at: [0, 0, 0], gap: 0.001 }] }] });
    expect(r!.edges[0].samples[0]).toMatchObject({ gap: 0.001, angle: null, g2: null });
  });
  it('counts an unmeasured judged level as at the tolerance, so a line is never coloured green by it', () => {
    const s = smp({ angle: null, g2: null });
    expect(ratiosOf(s, DEFAULT_TOL, 'G2')).toMatchObject({ gap: 0, angle: 1, curvature: 1 });
    expect(ratiosOf(s, DEFAULT_TOL, 'G0')).toMatchObject({ angle: 0, curvature: 0 });
    expect(worstRatio(s, DEFAULT_TOL, 'G2')).toBe(1);
  });
  it('lists an unmeasured level of an edge as not measured and does not let it reach that level', () => {
    const e = edge({ max: [0.005, null, null, null] });
    const m = metricsOf(e, DEFAULT_TOL, 'G2');
    expect(m.map((x) => [x.id, x.value])).toEqual([['gap', 0.005], ['angle', null], ['curvature', null]]);
    expect(achievedLevel(e, DEFAULT_TOL)).toBe('G0');
    expect(worstEdge([e], DEFAULT_TOL, 'G2')).toBe(e);
  });
});
