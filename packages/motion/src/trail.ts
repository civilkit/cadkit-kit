// The trail of a point of a component: where the point goes while a study plays. Computed from the rig transforms the study's solve gave
// (one set of per-component motions per frame), so it takes no kernel call.
import { movePoint, type Rigid, type V3 } from './model';

/** One trail: the component, and the point (a vertex, or the middle of a face) where it stands before any motion. */
export interface TrailTarget { comp: string; point: number[] }

/** The point's place at every frame (a component that does not move in a frame stays where it is). */
export function trailOf(deltas: ReadonlyArray<ReadonlyMap<string, Rigid>>, t: TrailTarget): V3[] {
  const out: V3[] = [];
  for (const d of deltas) {
    const rig = d.get(t.comp);
    out.push(rig ? movePoint(rig, t.point) : [t.point[0], t.point[1], t.point[2]]);
  }
  return out;
}

/** The trail without runs of the same place (a point that sits still for many frames is one vertex): the line is lighter to draw. */
export function simplifyTrail(path: ReadonlyArray<V3>, tol = 1e-6): V3[] {
  const out: V3[] = [];
  for (const p of path) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > tol) out.push(p);
  }
  return out;
}

/** The length of a trail along its line (mm). */
export function trailLength(path: ReadonlyArray<V3>): number {
  let n = 0;
  for (let i = 1; i < path.length; i++) n += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  return n;
}
