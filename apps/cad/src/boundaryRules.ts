// Pure rules of the Boundary surface form (FeatureOptions.tsx): the four boundary curves, the continuity of each boundary with its neighbour,
// and the tolerances. No DOM, so they are tested without a browser (boundaryRules.test.ts). A patch value of null removes the field.
type Wire = Record<string, unknown>;

/** Four curves round a loop, or two profiles (the kernel builds the sides between them). */
export const BOUNDARY_COUNTS = [2, 4];
export const BOUNDARY_CONTINUITIES = ['G0', 'G1'] as const;
export type BoundaryContinuity = (typeof BOUNDARY_CONTINUITIES)[number];
export const BOUNDARY_DEFAULTS = { tolerance: 0.001, gapTolerance: 1e-5, angleTolerance: 0.1 } as const;

/** The fields this form owns; the generic editor hides them. */
export const boundaryManaged = (): Set<string> => new Set(['boundaries', 'continuity', 'neighbours', 'magnitude', 'tolerance', 'gapTolerance', 'angleTolerance']);

/** The boundary curves as references (objects), in the order round the loop; a curve given as a plain id is shown as a curve feature. */
export const boundaryRefs = (eff: Wire): Wire[] =>
  (Array.isArray(eff.boundaries) ? (eff.boundaries as unknown[]) : []).map((b): Wire =>
    typeof b === 'string' ? { kind: 'curve', id: b } : b && typeof b === 'object' && !Array.isArray(b) ? (b as Wire) : {});
export const boundaryCount = (eff: Wire): number => boundaryRefs(eff).filter((r) => typeof r.kind === 'string').length;
export const boundaryWrongCount = (eff: Wire): boolean => !BOUNDARY_COUNTS.includes(boundaryCount(eff));
/** The length of the per-boundary lists. */
const slots = (eff: Wire): number => boundaryRefs(eff).length || 4;
export const boundariesPatch = (refs: Wire[]): Wire => ({ boundaries: refs });

/** One boundary's continuity (`continuity` is one value for all four or a list of four; default G0). */
export function continuityOf(eff: Wire, k: number): BoundaryContinuity {
  const c = eff.continuity;
  const v = Array.isArray(c) ? c[k] : c;
  return v === 'G1' ? 'G1' : 'G0';
}
/** Set one boundary's continuity; all G0 removes the field (the default). */
export function continuityPatch(eff: Wire, k: number, v: BoundaryContinuity): Wire {
  const list = Array.from({ length: slots(eff) }, (_, i) => (i === k ? v : continuityOf(eff, i)));
  return list.every((x) => x === 'G0') ? { continuity: null } : { continuity: list };
}
/** The face a G1 boundary is tangent to (empty: the face of an edge reference, when it is one). */
export const neighbourOf = (eff: Wire, k: number): string => {
  const n = Array.isArray(eff.neighbours) ? eff.neighbours[k] : null;
  return typeof n === 'string' ? n : '';
};
export function neighbourPatch(eff: Wire, k: number, face: string): Wire {
  const list = Array.from({ length: slots(eff) }, (_, i) => (i === k ? (face.trim() || null) : neighbourOf(eff, i) || null));
  return list.every((x) => x === null) ? { neighbours: null } : { neighbours: list };
}
/** The boundary is the free edge of one face, so a tangent boundary uses that face. */
export function boundaryOwnFace(eff: Wire, k: number): boolean {
  const r = boundaryRefs(eff)[k];
  return !!r && r.kind === 'edge' && Array.isArray(r.faces) && (r.faces as unknown[]).length === 1;
}
/** A G1 boundary needs a face: its own edge reference names one, else `neighbours[k]` must. */
export const boundaryNeedsFace = (eff: Wire, k: number): boolean => continuityOf(eff, k) === 'G1' && !boundaryOwnFace(eff, k) && neighbourOf(eff, k) === '';

/** How strongly a tangent boundary holds its tangent (`magnitude` is one number or one per boundary; default 1). */
export function magnitudeOf(eff: Wire, k: number): number | string {
  const m = Array.isArray(eff.magnitude) ? eff.magnitude[k] : eff.magnitude;
  return typeof m === 'number' || typeof m === 'string' ? m : 1;
}
export function magnitudePatch(eff: Wire, k: number, v: number | string): Wire {
  const list = Array.from({ length: slots(eff) }, (_, i) => (i === k ? v : magnitudeOf(eff, i)));
  return list.every((x) => x === 1) ? { magnitude: null } : { magnitude: list };
}
/** Boundary `k` becomes `ref`; a face named for the old curve goes with it. */
export function replaceBoundary(eff: Wire, k: number, ref: Wire): Wire {
  const boundaries = boundaryRefs(eff).map((r, i) => (i === k ? ref : r));
  return neighbourOf(eff, k) === '' ? { boundaries } : { boundaries, ...neighbourPatch(eff, k, '') };
}

/** What a new Boundary surface starts from: two picked edges (the profiles), or four curves (picked edges in the order picked, else the first four curves of a sketch). */
export function boundaryFromEdges(edges: Array<{ faces: string[]; at: [number, number, number] }>): Wire[] | null {
  return BOUNDARY_COUNTS.includes(edges.length) ? edges.map((e) => ({ kind: 'edge', faces: e.faces, at: e.at })) : null;
}
export function boundaryFromSketch(sketch: string, entities: string[]): Wire[] | null {
  return entities.length >= 4 ? entities.slice(0, 4).map((entity) => ({ kind: 'sketchCurve', sketch, entity })) : null;
}

/** What the kernel measured on the built patch (its marker): how far the four sides lie from the boundary curves (mm), and the angle to the neighbour along each tangent boundary (degrees, null for a touching one). */
export interface BoundaryReadout { deviation: number | null; angles: Array<number | null> }
export function boundaryReadout(marker: Record<string, unknown> | null | undefined): BoundaryReadout | null {
  if (!marker || marker.kind !== 'boundary') return null;
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const angles = Array.isArray(marker.angles) ? (marker.angles as unknown[]).map(n) : [];
  return { deviation: n(marker.boundaryDeviation), angles };
}
/** A measured number for the form: a few significant digits, so 0.0000012 does not read as 0. */
export const readoutNumber = (v: number): string => (Math.abs(v) < 1e-6 ? '0' : Math.abs(v) >= 0.01 ? String(Math.round(v * 1000) / 1000) : v.toPrecision(2));
