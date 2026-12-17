// The Freeform editor's net: the net the kernel gives for the face (it already includes the feature's edits), and a drag of points written back as a Freeform edit. Pure helpers; the hook is useFreeformNet.ts.
import { isRingPoint, type NetData, type V3 } from './netEdit';

export interface FfEdit { points?: Array<[number, number]>; dx?: number; dy?: number; dz?: number; frame?: unknown; plane?: unknown; proportional?: unknown; symmetric?: unknown; disabled?: unknown; of?: unknown }

/** An edit this picture can show: world frame, one move, no spread, no mirror, not switched off. */
export const shows = (e: FfEdit): boolean => !e.frame && !e.plane && !e.proportional && !e.symmetric && !e.disabled;

/** The edits after points `ids` were dragged by `delta`: an existing plain edit of exactly those points takes the move, else a new edit is added. Ring points are left out. */
export function addDragEdit(base: NetData, edits: FfEdit[], ids: number[], delta: V3): FfEdit[] {
  const nv = base.size[1];
  const inner = ids.filter((k) => !isRingPoint(base, k)).sort((a, b) => a - b);
  if (!inner.length || Math.hypot(...delta) < 1e-9) return edits;
  const pts = inner.map((k) => [Math.floor(k / nv), k % nv] as [number, number]);
  const key = JSON.stringify(pts);
  const at = edits.findIndex((e) => shows(e) && JSON.stringify([...(e.points ?? [])].sort((a, b) => a[0] - b[0] || a[1] - b[1])) === key);
  if (at < 0) return [...edits, { points: pts, dx: delta[0], dy: delta[1], dz: delta[2] }];
  const e = edits[at]!;
  const r = (x: number): number => Math.round(x * 1e6) / 1e6;
  return edits.map((x, k) => (k === at ? { ...e, dx: r((e.dx ?? 0) + delta[0]), dy: r((e.dy ?? 0) + delta[1]), dz: r((e.dz ?? 0) + delta[2]) } : x));
}
