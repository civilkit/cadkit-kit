// Pure plane math for the sketch-edit mode: world <-> sketch-plane coordinates,
// pointer rays projected onto the plane, and point picking on the drag overlay.
// No Three.js, no DOM: the viewport turns pointer events into these calls.
import { sketchPolylines, type Frame, type Polyline } from './layers';

/** The shape the overlay draws: solved sketch geometry plus its frame. */
export interface SketchEditShape {
  points: Array<{ id: string; x: number; y: number }>;
  entities: Array<{ id: string; type: string; [key: string]: unknown }>;
}

/** Project a world point onto the frame's plane: [u, v] along frame.x / frame.y. */
export function planeCoords(frame: Frame, p: number[]): [number, number] {
  const d = [p[0] - frame.o[0], p[1] - frame.o[1], p[2] - frame.o[2]];
  const dot = (a: number[]) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
  return [dot(frame.x), dot(frame.y)];
}

/** Inverse of planeCoords: [u, v] in the plane to a world point. */
export function planeToWorld(frame: Frame, u: number, v: number): [number, number, number] {
  return [
    frame.o[0] + u * frame.x[0] + v * frame.y[0],
    frame.o[1] + u * frame.x[1] + v * frame.y[1],
    frame.o[2] + u * frame.x[2] + v * frame.y[2],
  ];
}

/** Intersect a world-space ray (origin + t*dir, t >= 0) with the plane.
 *  Returns plane coordinates or null when the ray misses (parallel). */
export function rayPlane(origin: number[], dir: number[], frame: Frame): [number, number] | null {
  const denom = dir[0] * frame.z[0] + dir[1] * frame.z[1] + dir[2] * frame.z[2];
  if (Math.abs(denom) < 1e-12) return null;
  const to = [frame.o[0] - origin[0], frame.o[1] - origin[1], frame.o[2] - origin[2]];
  const t = (to[0] * frame.z[0] + to[1] * frame.z[1] + to[2] * frame.z[2]) / denom;
  if (t < 0) return null;
  return planeCoords(frame, [origin[0] + t * dir[0], origin[1] + t * dir[1], origin[2] + t * dir[2]]);
}

/** Closest point id inside `radius` of (u, v) in plane coordinates, else null. */
export function nearestSketchPoint(
  u: number,
  v: number,
  points: Array<{ id: string; x: number; y: number }>,
  radius: number,
): string | null {
  let best: string | null = null;
  let bestD = radius;
  for (const p of points) {
    const d = Math.hypot(p.x - u, p.y - v);
    if (d <= bestD) {
      bestD = d;
      best = p.id;
    }
  }
  return best;
}

/** Solved entities of the sketch being edited, as world-space polylines. `which` picks all of them (the default), only
 *  the real geometry, or only the construction geometry (`construction: true`, drawn dashed and never extruded). */
export function sketchEditPolylines(sketch: SketchEditShape, frame: Frame, which: 'all' | 'solid' | 'construction' = 'all'): Polyline[] {
  const part = which === 'all' ? sketch : { ...sketch, entities: sketch.entities.filter((e) => (e.construction === true) === (which === 'construction')) };
  return sketchPolylines([{ id: '', frame, sketch: part as never }])[0]?.polylines ?? [];
}

/** World positions of every point in the sketch being edited. */
export function sketchPointWorld(
  points: Array<{ id: string; x: number; y: number }>,
  frame: Frame,
): Array<{ id: string; xyz: [number, number, number] }> {
  return points.map((p) => ({ id: p.id, xyz: planeToWorld(frame, p.x, p.y) }));
}

/**
 * The camera for Look normal: `dist` along the plane's own +normal from `target`, up along the sketch's Y. The side never depends
 * on the body (an extruded sketch and a bare one read the same way, and the sketch is never seen mirrored from behind).
 */
export function lookNormalPose(frame: Frame, target: number[], dist: number): { position: [number, number, number]; up: [number, number, number]; dir: [number, number, number] } {
  const unit = (v: number[]): [number, number, number] => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  const z = unit(frame.z as number[]), up = unit(frame.y as number[]);
  return { position: [target[0] + z[0] * dist, target[1] + z[1] * dist, target[2] + z[2] * dist], up, dir: [-z[0], -z[1], -z[2]] };
}

/** The view `Fit` frames in sketch mode: the sketch's own content (entities and its points, not the fixed origin point and not the body or the reference planes), else a 100 mm view around the plane origin. */
export const DEFAULT_SKETCH_VIEW_MM = 100;
export function sketchFitView(
  sketch: SketchEditShape,
  frame: Frame,
): { center: [number, number, number]; radius: number; empty: boolean } {
  const xs: number[] = [], ys: number[] = [];
  const take = (u: number, v: number) => { if (Number.isFinite(u) && Number.isFinite(v)) { xs.push(u); ys.push(v); } };
  for (const line of sketchEditPolylines(sketch, frame)) for (const p of line) { const uv = planeCoords(frame, p as [number, number, number]); take(uv[0], uv[1]); }
  for (const p of sketch.points as Array<{ x: number; y: number; fixed?: boolean }>) {
    if (p.fixed && p.x === 0 && p.y === 0) continue;   // the origin point every sketch has
    take(p.x, p.y);
  }
  if (!xs.length) return { center: planeToWorld(frame, 0, 0), radius: DEFAULT_SKETCH_VIEW_MM / 2, empty: true };
  const u0 = Math.min(...xs), u1 = Math.max(...xs), v0 = Math.min(...ys), v1 = Math.max(...ys);
  const radius = Math.max(Math.hypot(u1 - u0, v1 - v0) / 2, 2);   // one lone point still gets a few mm of room
  return { center: planeToWorld(frame, (u0 + u1) / 2, (v0 + v1) / 2), radius, empty: false };
}

/** What Fit frames for the sketch being edited, from the viewport's edit record (`{ featureId, frame, sketch }`): the record's `sketch` part is what `sketchFitView` reads, not the record itself. */
export function sketchEditFit(edit: { frame: Frame; sketch: SketchEditShape }): { center: [number, number, number]; radius: number; empty: boolean } {
  return sketchFitView(edit.sketch, edit.frame);
}

/** The angle in degrees between the camera's line of sight and the sketch plane's normal (0 = looking straight at the sketch, from either side). */
export function lookAngleDeg(sight: number[], normal: number[]): number {
  const dot = sight[0] * normal[0] + sight[1] * normal[1] + sight[2] * normal[2];
  const m = Math.hypot(sight[0], sight[1], sight[2]) * Math.hypot(normal[0], normal[1], normal[2]);
  if (m < 1e-12) return 0;
  return (Math.acos(Math.min(1, Math.abs(dot) / m)) * 180) / Math.PI;
}
/** Whether every projected point (normalised device coordinates, x and y in -1..1, z in -1..1 in front of the camera) lies inside the view, with a small margin. */
export function pointsInView(ndc: number[][], margin = 0.98): boolean {
  return ndc.length > 0 && ndc.every((p) => Math.abs(p[0]) <= margin && Math.abs(p[1]) <= margin && p[2] >= -1 && p[2] <= 1);
}
/** Off the normal by more than this and entering a sketch offers `Look normal`. */
export const LOOK_NORMAL_TOLERANCE_DEG = 5;

/** Whether a point drag in progress goes on when the sketch overlay is replaced: the solver's next frame of the same sketch
 *  that still has the point keeps it; no overlay, another sketch or a sketch without the point ends it. */
export function keepsSketchDrag(drag: string | null, was: { featureId: string } | null, next: { featureId: string; sketch: { points: Array<{ id: string }> } } | null): boolean {
  return !!drag && !!was && !!next && was.featureId === next.featureId && next.sketch.points.some((p) => p.id === drag);
}
