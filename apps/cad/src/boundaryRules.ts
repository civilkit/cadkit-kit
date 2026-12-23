// Pure rules of the Boundary surface form: the tolerances, what the kernel measured, and what a new one starts from. The four
// curve slots and their settings are boundarySlots.ts. No DOM (boundaryRules.test.ts). A patch value of null removes the field.
type Wire = Record<string, unknown>;

export const BOUNDARY_CONTINUITIES = ['G0', 'G1'] as const;
export type BoundaryContinuity = (typeof BOUNDARY_CONTINUITIES)[number];
export const BOUNDARY_DEFAULTS = { tolerance: 0.001, gapTolerance: 1e-5, angleTolerance: 0.1 } as const;

/** The fields this form owns; the generic editor hides them. */
export const boundaryManaged = (): Set<string> => new Set(['boundaries', 'continuity', 'neighbours', 'magnitude', 'tolerance', 'gapTolerance', 'angleTolerance']);

/** What a new Boundary surface starts from, as the four slots U1, V1, U2, V2: one or two picked edges are the U curves, three or four
 *  fill the slots in the order picked (faceEachOther then puts facing ones in U1 and U2); else the first four curves of the selected sketch. */
export function boundaryFromEdges(edges: Array<{ faces: string[]; at: [number, number, number] }>): Array<Wire | null> | null {
  if (!edges.length || edges.length > 4) return null;
  const refs = edges.map((e): Wire => ({ kind: 'edge', faces: e.faces, at: e.at }));
  const slots: Array<Wire | null> = [null, null, null, null];
  (refs.length <= 2 ? [0, 2] : [0, 1, 2, 3]).forEach((k, i) => { slots[k] = refs[i] ?? null; });
  return slots;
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
