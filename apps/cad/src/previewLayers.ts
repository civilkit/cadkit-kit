// The view of a preview that has no solid and no sketch, curve or plane, only sheets (a spline sheet from points and what is built on it).
// The kernel answers such a preview with its sheets and no `layers`, so the controller makes the empty layer view the sheets are drawn on.
import { meshFromBody } from '@ck/mesh';

export interface LayerLike { mesh: unknown; edges: unknown[]; box: { min: number[]; max: number[] }; sketches: unknown[]; curves: unknown[]; planes: unknown[]; markers: unknown[] }

/** `r.layers` when the kernel sent it; else, when the reply carries sheets, an empty view (no mesh, no edges, a zero box) to draw them on; else null. */
export function previewLayers(r: { layers?: unknown; surfaces?: unknown; sketches?: unknown[]; curves?: unknown[]; planes?: unknown[]; markers?: unknown[] }): unknown {
  if (r.layers) return r.layers;
  if (!Array.isArray(r.surfaces) || !r.surfaces.length) return null;
  const view: LayerLike = { mesh: meshFromBody({} as never), edges: [], box: { min: [0, 0, 0], max: [0, 0, 0] }, sketches: r.sketches ?? [], curves: r.curves ?? [], planes: r.planes ?? [], markers: r.markers ?? [] };
  return view;
}
