// Pure rules of the Boundary surface form (FeatureOptions.tsx): the four boundary curves, the continuity of each boundary with its neighbour,
// and the tolerances. No DOM, so they are tested without a browser (boundaryRules.test.ts). A patch value of null removes the field.
type Wire = Record<string, unknown>;

export const BOUNDARY_COUNT = 4;
export const BOUNDARY_CONTINUITIES = ['G0', 'G1'] as const;
export type BoundaryContinuity = (typeof BOUNDARY_CONTINUITIES)[number];
export const BOUNDARY_DEFAULTS = { tolerance: 0.001, gapTolerance: 1e-5, angleTolerance: 0.1 } as const;

/** The fields this form owns; the generic editor hides them. */
export const boundaryManaged = (): Set<string> => new Set(['boundaries', 'continuity', 'neighbours', 'tolerance', 'gapTolerance', 'angleTolerance']);

/** The boundary curves as references (objects), in the order round the loop; a curve given as a plain id is shown as a curve feature. */
export const boundaryRefs = (eff: Wire): Wire[] =>
  (Array.isArray(eff.boundaries) ? (eff.boundaries as unknown[]) : []).map((b): Wire =>
    typeof b === 'string' ? { kind: 'curve', id: b } : b && typeof b === 'object' && !Array.isArray(b) ? (b as Wire) : {});
/** The surface needs exactly four boundaries. */
export const boundaryCount = (eff: Wire): number => boundaryRefs(eff).filter((r) => typeof r.kind === 'string').length;
export const boundaryNeedsFour = (eff: Wire): boolean => boundaryCount(eff) !== BOUNDARY_COUNT;
export const boundariesPatch = (refs: Wire[]): Wire => ({ boundaries: refs });

/** One boundary's continuity (`continuity` is one value for all four or a list of four; default G0). */
export function continuityOf(eff: Wire, k: number): BoundaryContinuity {
  const c = eff.continuity;
  const v = Array.isArray(c) ? c[k] : c;
  return v === 'G1' ? 'G1' : 'G0';
}
/** Set one boundary's continuity; all G0 removes the field (the default). */
export function continuityPatch(eff: Wire, k: number, v: BoundaryContinuity): Wire {
  const list = Array.from({ length: BOUNDARY_COUNT }, (_, i) => (i === k ? v : continuityOf(eff, i)));
  return list.every((x) => x === 'G0') ? { continuity: null } : { continuity: list };
}
/** The face a G1 boundary is tangent to (empty: the face of an edge reference, when it is one). */
export const neighbourOf = (eff: Wire, k: number): string => {
  const n = Array.isArray(eff.neighbours) ? eff.neighbours[k] : null;
  return typeof n === 'string' ? n : '';
};
export function neighbourPatch(eff: Wire, k: number, face: string): Wire {
  const list = Array.from({ length: BOUNDARY_COUNT }, (_, i) => (i === k ? (face.trim() || null) : neighbourOf(eff, i) || null));
  return list.every((x) => x === null) ? { neighbours: null } : { neighbours: list };
}
/** A G1 boundary needs a face: its own edge reference names one, else `neighbours[k]` must. */
export function boundaryNeedsFace(eff: Wire, k: number): boolean {
  if (continuityOf(eff, k) !== 'G1') return false;
  const r = boundaryRefs(eff)[k];
  const own = r && r.kind === 'edge' && Array.isArray(r.faces) && (r.faces as unknown[]).length === 1;
  return !own && neighbourOf(eff, k) === '';
}

/** What a new Boundary surface starts from: four curves (picked edges in the order picked, else the first four curves of a sketch). */
export function boundaryFromEdges(edges: Array<{ faces: string[]; at: [number, number, number] }>): Wire[] | null {
  return edges.length === BOUNDARY_COUNT ? edges.map((e) => ({ kind: 'edge', faces: e.faces, at: e.at })) : null;
}
export function boundaryFromSketch(sketch: string, entities: string[]): Wire[] | null {
  return entities.length >= BOUNDARY_COUNT ? entities.slice(0, BOUNDARY_COUNT).map((entity) => ({ kind: 'sketchCurve', sketch, entity })) : null;
}

/** What the kernel measured on the built patch (its marker): how far the four sides lie from the boundary curves (mm), and the angle to the neighbour along each tangent boundary (degrees, null for a touching one). */
export interface BoundaryReadout { deviation: number | null; angles: Array<number | null> }
export function boundaryReadout(marker: Record<string, unknown> | null | undefined): BoundaryReadout | null {
  if (!marker || marker.kind !== 'boundary') return null;
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const angles = Array.isArray(marker.angles) ? (marker.angles as unknown[]).map(n) : [];
  return { deviation: n(marker.boundaryDeviation), angles: Array.from({ length: BOUNDARY_COUNT }, (_, i) => angles[i] ?? null) };
}
/** A measured number for the form: a few significant digits, so 0.0000012 does not read as 0. */
export const readoutNumber = (v: number): string => (Math.abs(v) < 1e-6 ? '0' : Math.abs(v) >= 0.01 ? String(Math.round(v * 1000) / 1000) : v.toPrecision(2));
