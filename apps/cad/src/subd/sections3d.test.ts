// 3D sketches as SubD panel sections: the open chain of a sketch3d walked into a world polyline, why one cannot be a section, planar and 3D sections together,
// and Rebuild from sections for them.
import { describe, expect, it } from 'vitest';
import type { Ctx } from '../featureCommands';
import { panelPlan, subdPanelOps, canSubdPanel } from '../subdCreators';
import { rebuildOps, type SubdFeatureLike } from './edit';
import { chainPolyline3, sectionOfSketch } from './sections';

type V = [number, number, number];
const pts = (list: V[], pre = 'p') => list.map((p, i) => ({ id: `${pre}${i + 1}`, x: p[0], y: p[1], z: p[2] }));
// a 3D section at x: five points along y that also rise and fall in z (the curve is not in any plane of the frame it is drawn on), joined by lines
const sec3 = (id: string, x: number, name = id, kind: 'lines' | 'spline' = 'lines') => {
  const ps: V[] = [0, 1, 2, 3, 4].map((i) => [x + 2 * Math.sin(i), i * 15, 20 + 6 * Math.sin((i / 4) * Math.PI)]);
  return {
    id, name, type: 'sketch3d', points: pts(ps),
    entities: kind === 'lines' ? [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })) : [{ id: 'e1', type: 'spline', pts: ['p1', 'p2', 'p3', 'p4', 'p5'] }],
  };
};
const planar = (id: string, name: string) => ({ id, name, type: 'sketch', points: [0, 1, 2, 3, 4].map((i) => ({ id: `p${i + 1}`, x: i * 15, y: 20 + 6 * Math.sin((i / 4) * Math.PI) })), entities: [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })) });
const flat = (x: number) => ({ o: [x, 0, 0] as V, x: [0, 1, 0] as V, y: [0, 0, 1] as V, z: [1, 0, 0] as V });
const ctx = (features: unknown[], ids: string[], frames: Record<string, ReturnType<typeof flat>> = {}): Ctx => ({ doc: { features } as never, selection: [], mode: 'face', box: null, edges: [], selectedIds: ids, sketchFrame: (id: string) => frames[id] ?? null });

describe('chainPolyline3', () => {
  it('walks lines, an arc and a spline joined by shared points from one loose end to the other, in world coordinates', () => {
    const sk = {
      id: 'A', type: 'sketch3d',
      points: [{ id: 'a', x: 0, y: 0, z: 0 }, { id: 'b', x: 10, y: 0, z: 5 }, { id: 'c', x: 20, y: 10, z: 5 }, { id: 'd', x: 30, y: 10, z: 0 }, { id: 'e', x: 40, y: 20, z: 0 }, { id: 'o', x: 20, y: 0, z: 5 }],
      // drawn out of order and one entity backwards (p1 at the far end)
      entities: [{ id: 'e3', type: 'spline', pts: ['d', 'e'] }, { id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'arc', c: 'o', p1: 'b', p2: 'c' }, { id: 'e4', type: 'line', p1: 'd', p2: 'c' }],
    };
    const r = chainPolyline3(sk as never);
    expect('line' in r).toBe(true);
    const l = (r as { line: V[] }).line;
    // it starts at the loose end of the first curve in the sketch (the spline d-e, whose loose end is e) and ends at the other loose end
    expect(l[0]).toEqual([40, 20, 0]);
    expect(l[l.length - 1]).toEqual([0, 0, 0]);
    expect(l.length).toBeGreaterThan(5);
    // the run is continuous: no jump between neighbours as large as the whole sketch
    for (let i = 1; i < l.length; i++) expect(Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1], l[i][2] - l[i - 1][2])).toBeLessThan(20);
  });
  it('says why a 3D sketch is not one open chain', () => {
    const base = { type: 'sketch3d', points: pts([[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 5, 0], [30, -5, 0], [0, 9, 0]]) };
    const why = (entities: unknown[]) => ('why' in chainPolyline3({ ...base, entities } as never) ? (chainPolyline3({ ...base, entities } as never) as { why: string }).why : null);
    expect(why([])).toContain('no curve');
    expect(why([{ id: 'x', type: 'point', p: 'p1' }])).toContain('no curve');
    expect(why([{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }, { id: 'e3', type: 'line', p1: 'p3', p2: 'p1' }])).toContain('closes on itself');
    expect(why([{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }, { id: 'e3', type: 'line', p1: 'p2', p2: 'p4' }])).toContain('branches');
    expect(why([{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p3', p2: 'p4' }])).toContain('2 separate open curves');
    expect(why([{ id: 'e1', type: 'spline', pts: ['p1', 'p2', 'p3'], closed: true }])).toContain('closed');
    // construction curves and points are not part of the chain
    expect(why([{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p3', p2: 'p4', construction: true }, { id: 'x', type: 'point', p: 'p6' }])).toBeNull();
  });
  it('sectionOfSketch: a suppressed 3D sketch is not used; a planar sketch needs its frame', () => {
    expect(sectionOfSketch({ ...sec3('A', 0), suppressed: true } as never, null)).toEqual({ why: 'is suppressed' });
    expect('line' in sectionOfSketch(sec3('A', 0) as never, null)).toBe(true);
    expect(sectionOfSketch(planar('P', 'p') as never, null)).toMatchObject({ why: expect.stringContaining('not on screen') });
    expect('line' in sectionOfSketch(planar('P', 'p') as never, flat(0))).toBe(true);
  });
});

describe('SubD panel from 3D sketches', () => {
  const feats = [sec3('A', 0, 'Front'), sec3('B', 30, 'Middle', 'spline'), sec3('C', 60, 'Rear'), planar('P', 'Plane section'), planar('Q', 'Other plane section')];
  it('is offered for 3D sketches alone and makes an open sheet that remembers them', () => {
    expect(canSubdPanel(ctx(feats, ['A', 'B', 'C']))).toBe(true);
    const f = ((subdPanelOps(ctx(feats, ['A', 'B', 'C'])) as Array<{ feature: Record<string, unknown> }>)[0].feature);
    expect(f).toMatchObject({ type: 'subd', op: 'surface', source: { kind: 'sections', sections: [{ sketch: 'A' }, { sketch: 'B' }, { sketch: 'C' }] } });
    expect((f.cage as { points: unknown[] }).points).toHaveLength(21);
    expect(panelPlan(ctx(feats, ['A', 'B', 'C'])).warnings).toEqual([]);
  });
  it('planar and 3D sections mix, in the order picked', () => {
    // planar sections whose frames put them at x = 30 and x = 90, around the 3D ones at x = 0 and 60
    const frames = { P: flat(30), Q: flat(90) };
    const p = panelPlan(ctx(feats, ['A', 'P', 'C', 'Q'], frames));
    expect(p.problem).toBeNull();
    expect(p.ids).toEqual(['A', 'P', 'C', 'Q']);
    expect(p.warnings).toEqual([]);
    expect(((subdPanelOps(ctx(feats, ['A', 'P', 'C', 'Q'], frames)) as Array<{ feature: Record<string, unknown> }>)[0].feature.cage as { points: unknown[] }).points).toHaveLength(28);
  });
  it('a 3D sketch that is not one open chain is named with the reason like a planar one', () => {
    const bad = { id: 'Z', name: 'Looped', type: 'sketch3d', points: pts([[0, 0, 0], [10, 0, 0], [20, 5, 0]]), entities: [{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }, { id: 'e3', type: 'line', p1: 'p3', p2: 'p1' }] };
    const p = panelPlan(ctx([...feats, bad], ['A', 'Z', 'B']));
    expect(p.problem).toBeNull();
    expect(p.warnings.join(' ')).toContain('Looped holds a curve that closes on itself');
    const q = panelPlan(ctx([...feats, bad], ['A', 'Z']));
    expect(q.problem).toContain('1 of the 2 picked can be used');
  });
  it('Rebuild from sections works from 3D sketches, and follows a moved 3D point', () => {
    const made = ((subdPanelOps(ctx(feats, ['A', 'B', 'C'])) as Array<{ feature: Record<string, unknown> }>)[0].feature) as Record<string, unknown> & SubdFeatureLike;
    const f = { ...made, id: 'F1' } as SubdFeatureLike;
    const same = rebuildOps(f, panelPlan(ctx(feats, ['A', 'B', 'C'])).lines)!;
    expect(same.edited).toBe(false);
    const moved = feats.map((s) => (s.id === 'B' ? { ...s, points: s.points.map((p) => (p.id === 'p3' ? { ...p, z: (p as { z: number }).z + 8 } : p)) } : s));
    const r = rebuildOps(f, panelPlan(ctx(moved, ['A', 'B', 'C'])).lines)!;
    expect(r.edited).toBe(true);
    expect(r.ops).toHaveLength(1);
  });
});
