// Click a region of a sketch outside any editor to extrude just it (useFeatureEditor's rest picker): which region a click at (u, v)
// in the sketch's plane lands in, and the `regions` value an Extrude of only that region takes.
import { sketchShapes, shapeAtPoint } from '@kit/sketch';

type SketchLike = Parameters<typeof sketchShapes>[0];

export interface RestRegion {
  sketchId: string;
  /** The Extrude's `regions`: null when the sketch has this one shape only (the whole sketch). */
  regions: string[] | null;
  entityIds: string[];
  /** Where the click let go, for the strip. */
  at: { x: number; y: number; box: DOMRect };
}

/** The region under (u, v), among `allowed` shape ids (null: every shape), or null when the click is outside them all. */
export function restRegionTarget(sketch: SketchLike, allowed: string[] | null, u: number, v: number): { regions: string[] | null; entityIds: string[] } | null {
  const shapes = sketchShapes(sketch).filter((s) => !allowed || allowed.includes(s.id));
  const sh = shapeAtPoint(sketch, shapes, u, v);
  if (!sh) return null;
  return { regions: sketchShapes(sketch).length === 1 ? null : [sh.id], entityIds: sh.entityIds };
}
