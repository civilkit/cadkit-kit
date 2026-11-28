// The position handle of a hole that sits on a face (the Hole tool on a curved face): a diamond on the surface at the hole. Dragging it slides the
// hole round the face, always on the surface; the preview shows the hole there and releasing hands the new place (`at`) to the open Hole editor as a
// draft patch, the way the thread length handle does. The kernel snaps `at` to the face, so a point a little off it is fine.
import type { EditOp } from '@ck/session';
import { V, type HandleSpec, type Vec3 } from '@kit/viewport';
import { t } from '../i18n';
import { nearestOnFace, type MeshLike } from './geom';
import type { HandleSession } from './session';

export interface HolePlaceCtx {
  /** The hole feature being edited, the face it sits on and where. */
  id: string; face: string; at: Vec3;
  /** The ops that preview the hole at this place together with the rest of the editor's draft. */
  ops(at: Vec3): EditOp[];
}
const round = (p: Vec3): Vec3 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000, Math.round(p[2] * 1000) / 1000];

/** `viewDir` is the direction the camera looks along: the handle is dragged in the plane facing the camera (the surface's own tangent plane can be edge-on to it, and then a drag could not start); each step is then put back on the surface. */
export function holePlaceSession(c: HolePlaceCtx, mesh: MeshLike, viewDir?: Vec3 | null): HandleSession | null {
  const on = nearestOnFace(mesh, c.face, c.at);
  if (!on) return null;
  const facing: Vec3 = viewDir && V.len(viewDir) > 1e-9 ? V.norm(V.mul(viewDir, -1)) : on.normal;
  const tangent: Vec3 = V.norm(V.cross(facing, Math.abs(facing[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const spec = (point: Vec3, _normal: Vec3): HandleSpec => ({ id: 'place', kind: 'cube', look: 'diamond', drag: 'plane', origin: point, axis: facing, u: tangent, sizePx: 6, color: '#ff4d4d', label: t('handles.holePlace.label'), follow: true });
  const to = (vec: Vec3) => nearestOnFace(mesh, c.face, V.add(on.point, vec)) ?? on;
  return {
    kind: 'hole-place', target: c.id, specs: [spec(on.point, on.normal)],
    preview: (_id, _q, vec) => c.ops(round(to(vec).point)),
    live: (_id, _q, vec) => { const h = to(vec); return [spec(h.point, h.normal)]; },
    commit: (_id, _q, vec) => ({ ops: [], create: false, draft: { at: round(to(vec).point), around: null, alongAxis: null } }),
    format: () => t('handles.holePlace'),
  };
}
