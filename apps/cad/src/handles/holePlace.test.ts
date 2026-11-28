import { describe, expect, it } from 'vitest';
import { nearestOnFace } from './geom';
import { holePlaceSession } from './holePlace';
import { planHandles, type PlanCtx } from './plan';
import { boxMesh } from './testmesh';
import '../i18n';

// a 100 x 40 x 30 box: the side S.e1 is the plane y = 0 (x 0..100, z 0..30), its normal -y
const { mesh } = boxMesh([0, 0, 0], [100, 40, 30]);

describe('nearestOnFace', () => {
  it('projects onto the face (inside, edge and corner of a triangle), with the face normal', () => {
    const a = nearestOnFace(mesh, 'F2.S.e1', [40, -15, 12])!;
    expect(a.point.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([40, 0, 12]);
    expect(a.normal.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, -1, 0]);
    const out = nearestOnFace(mesh, 'F2.S.e1', [130, 5, 12])!;   // past the end: the nearest point of the face is its edge
    expect(out.point.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([100, 0, 12]);
    expect(nearestOnFace(mesh, 'F9.S.nope', [0, 0, 0])).toBeNull();
  });
});

describe('the hole position handle', () => {
  const ops = (at: number[]) => [{ op: 'set', id: 'F4', path: 'at', value: at } as never];
  const ctx = { id: 'F4', face: 'F2.S.e1', at: [40, -2, 12] as [number, number, number], ops };
  it('is a diamond on the face at the hole; dragging slides it on the surface, and releasing hands the new place to the editor', () => {
    const s = holePlaceSession(ctx, mesh)!;
    const live = s.live!;
    expect(s.kind).toBe('hole-place');
    expect(s.specs[0]).toMatchObject({ id: 'place', kind: 'cube', look: 'diamond', drag: 'plane' });
    expect(s.specs[0].origin).toEqual([40, 0, 12]);
    expect(live('place', 0, [20, -9, 5])!.at(0)!.origin).toEqual([60, 0, 17]);   // pulled off the face: still on it
    expect(s.preview('place', 0, [20, 0, 0])).toEqual(ops([60, 0, 12]));
    expect(s.commit('place', 0, [200, 0, 0])).toEqual({ ops: [], create: false, draft: { at: [100, 0, 12], around: null, alongAxis: null } });   // past the end: stops at the edge
  });
  it('is dragged in the plane facing the camera, so a face seen edge-on can still be dragged', () => {
    const s = holePlaceSession(ctx, mesh, [0, 0, -1])!;   // looking down -z: the face y = 0 is edge-on
    expect(s.specs[0].axis.map((v) => Math.round(v * 1e9) / 1e9 + 0)).toEqual([0, 0, 1]);
    expect(s.commit('place', 0, [10, 0, 5])).toMatchObject({ draft: { at: [50, 0, 17] } });   // the step is put back on the surface
  });
  it('is the handle while the Hole editor of that feature is open, and only then', () => {
    const base = { doc: null, selection: [], mode: 'face', edges: [], mesh, box: null, sketching: false, enabled: true, tipLimit: () => null } as unknown as PlanCtx;
    expect(planHandles({ ...base, editingId: 'F4', holePlace: ctx })?.kind).toBe('hole-place');
    expect(planHandles({ ...base, editingId: 'F7', holePlace: ctx })).toBeNull();
    expect(planHandles({ ...base, editingId: null, holePlace: ctx })).toBeNull();
    expect(planHandles({ ...base, editingId: 'F4', enabled: false, holePlace: ctx })).toBeNull();
  });
});
