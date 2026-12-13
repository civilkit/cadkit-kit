/**
 * An origin axis as a mirror line. The draft has no axis entities, so "mirror about X / Y" and "symmetric about the
 * X / Y axis" use a construction line lying on the axis with both ends fixed (it is never extruded and the kernel
 * treats it as any other line). An axis line that is already there (same fixed ends, construction) is reused, so
 * asking twice adds nothing. `x` is the horizontal axis (y = 0), `y` the vertical axis (x = 0).
 */
import type { SketchDraft } from '../types';
import type { PreviewShape, SnapHit } from './types';
import type { Pick } from './constraints';
import { withEntity } from './edit-draft';
import { nextId } from './builders';

export type AxisName = 'x' | 'y';
export const AXIS_KEYS: Record<string, AxisName> = { x: 'x', y: 'y' };

export function axisLine(d: SketchDraft, axis: AxisName): { draft: SketchDraft; id: string } {
  const along = (p: { x: number; y: number }) => (axis === 'x' ? p.x : p.y);
  const across = (p: { x: number; y: number }) => (axis === 'x' ? p.y : p.x);
  for (const e of d.entities) {
    if (e.type !== 'line' || !e.construction) continue;
    const a = d.points.find((p) => p.id === e.p1), b = d.points.find((p) => p.id === e.p2);
    if (a?.fixed && b?.fixed && Math.abs(across(a)) < 1e-9 && Math.abs(across(b)) < 1e-9 && along(a) !== along(b)) return { draft: d, id: e.id };
  }
  const reach = Math.max(50, ...d.points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])) * 1.5;
  const mk = (t: number) => (axis === 'x' ? { x: t, y: 0 } : { x: 0, y: t });
  let out = d;
  const ids: string[] = [];
  for (const t of [-reach, reach]) {
    const id = nextId(out, 'p');
    out = { ...out, points: [...out.points, { id, ...mk(t), fixed: true }] };
    ids.push(id);
  }
  const add = withEntity(out, { type: 'line', p1: ids[0], p2: ids[1], construction: true });
  return { draft: add.draft, id: add.id };
}

/** The origin axis the pointer is on (within `tol`), as a snap hit: the point on the axis under the pointer. */
export function axisHitAt(at: { x: number; y: number }, tol: number): SnapHit | undefined {
  const dx = Math.abs(at.x), dy = Math.abs(at.y);
  if (dy > tol && dx > tol) return undefined;
  return dy <= dx ? { kind: 'axis', at: { x: at.x, y: 0 }, axisName: 'x' } : { kind: 'axis', at: { x: 0, y: at.y }, axisName: 'y' };
}

/** The axis drawn across the sketch (a hover highlight), as far as the sketch reaches. */
export function axisShape(d: SketchDraft, axis: AxisName): PreviewShape {
  const reach = Math.max(50, ...d.points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])) * 1.5;
  return axis === 'x' ? { kind: 'line', a: { x: -reach, y: 0 }, b: { x: reach, y: 0 } } : { kind: 'line', a: { x: 0, y: -reach }, b: { x: 0, y: reach } };
}

/** A click on an origin axis (a snap hit with `axisName`): the draft with the axis line added (or the one already there), and `made` when this call added it. */
export function axisPick(d: SketchDraft, snap: SnapHit | undefined): { pick: Pick; draft: SketchDraft; made?: string } | undefined {
  if (!snap?.axisName) return undefined;
  const r = axisLine(d, snap.axisName);
  return { pick: { kind: 'line', id: r.id }, draft: r.draft, ...(r.draft !== d ? { made: r.id } : {}) };
}

/** Axis lines a tool added for a pick that came to nothing go again: those in `made` that no constraint uses and no pick in `keep` holds (with their two end points). */
export function pruneAxes(d: SketchDraft, made: readonly string[], keep: readonly Pick[]): SketchDraft {
  let out = d;
  for (const id of made) {
    const e = out.entities.find((x) => x.id === id);
    if (!e || keep.some((k) => k.id === id) || out.constraints.some((c) => c.refs?.includes(id))) continue;
    const ends = [String(e.p1), String(e.p2)];
    const used = out.entities.some((x) => x.id !== id && [x.p1, x.p2, x.c, x.p].some((r) => ends.includes(String(r)))) || out.constraints.some((c) => c.refs?.some((r) => ends.includes(r)));
    out = { ...out, entities: out.entities.filter((x) => x.id !== id), points: used ? out.points : out.points.filter((p) => !ends.includes(p.id)) };
  }
  return out;
}
