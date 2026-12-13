/**
 * Manual placement of constraint glyph chips and of dimensions that have no drawn shape: where the user dragged the label, as an offset from its
 * automatic place in sketch units (so it follows the geometry when the view zooms). View data only: kept in the sketch's `extras` as
 * `markOffset: { [constraint id]: { du, dv } }` and carried through the kernel like `dimPlacement`. The solver never reads it.
 * (Dimensions with a drawn shape keep their level and side, see dimPlacement.ts.)
 */
import type { SketchDraft } from './types';
import type { Annotation } from './annotations';

export interface MarkOffset { du: number; dv: number }
export type MarkOffsets = Record<string, MarkOffset>;

const valid = (p: unknown): p is MarkOffset => {
  const q = p as MarkOffset | null;
  return !!q && typeof q === 'object' && Number.isFinite(q.du) && Number.isFinite(q.dv) && (q.du !== 0 || q.dv !== 0);
};

/** The stored offsets (entries that are not well formed are ignored). */
export function markOffsetsOf(d: SketchDraft): MarkOffsets {
  const raw = d.extras?.markOffset;
  const out: MarkOffsets = {};
  if (raw && typeof raw === 'object') for (const [id, p] of Object.entries(raw as Record<string, unknown>)) if (valid(p)) out[id] = { du: p.du, dv: p.dv };
  return out;
}

const withOffsets = (d: SketchDraft, list: MarkOffsets): SketchDraft => {
  const extras = { ...(d.extras ?? {}) };
  if (Object.keys(list).length) extras.markOffset = list; else delete extras.markOffset;
  return { ...d, ...(Object.keys(extras).length ? { extras } : { extras: undefined }) };
};

/** Pin a chip at an offset from its automatic place (a zero offset is the automatic place). */
export function setMarkOffset(d: SketchDraft, id: string, o: MarkOffset): SketchDraft {
  const list = markOffsetsOf(d);
  if (valid(o)) list[id] = { du: o.du, dv: o.dv }; else delete list[id];
  return withOffsets(d, list);
}

/** Back to the automatic place. */
export function resetMarkOffset(d: SketchDraft, id: string): SketchDraft {
  const list = markOffsetsOf(d);
  if (!(id in list)) return d;
  delete list[id];
  return withOffsets(d, list);
}

/** Drop the offsets of constraints that no longer exist. */
export function pruneMarkOffsets(d: SketchDraft): SketchDraft {
  const list = markOffsetsOf(d);
  const ids = new Set<string>(d.constraints.map((c) => c.id));
  if (Array.isArray(d.extras?.refDims)) for (const r of d.extras!.refDims as Array<{ id: string }>) ids.add(r.id);
  const keep = Object.fromEntries(Object.entries(list).filter(([id]) => ids.has(id)));
  const had = d.extras?.markOffset;
  if (had === undefined) return d;
  if (Object.keys(keep).length === Object.keys(list).length && Object.keys(list).length === Object.keys(had as object).length) return d;
  return withOffsets(d, keep);
}

/** Does this annotation take a free offset? Glyph marks and dimensions with no drawn shape do; shaped dimensions use a level and side. */
export const takesOffset = (a: Pick<Annotation, 'kind' | 'shape'>): boolean => a.kind === 'mark' || !a.shape;

/** The annotations with the offsets applied to the ones that take them. */
export function withMarkOffsets<T extends Annotation>(list: T[], offsets: MarkOffsets): T[] {
  if (!Object.keys(offsets).length) return list;
  return list.map((a) => {
    const o = offsets[a.id];
    return o && takesOffset(a) ? { ...a, at: { x: a.at.x + o.du, y: a.at.y + o.dv } } : a;
  });
}
