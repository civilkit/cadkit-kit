// The edits of the Edit SubD mode, as pure functions from a subd feature (and what is selected) to edit ops: the cage, creases and
// corners of the feature are replaced as a whole (the cage is the source of truth), so undo and redo go through the feature tree
// like any other edit. The cage maths is @ck/part-model's `subd` namespace; the picking and drawing are the viewport's.
import { subd, type SubdCage, type SubdCrease, type SubdData } from '@ck/part-model';
import type { EditOp } from '@ck/session';
import type { CageEdge, CageShape } from '@kit/viewport';

export interface SubdFeatureLike { id: string; type?: string; cage?: SubdCage; creases?: SubdCrease[]; corners?: number[]; level?: number; suppressed?: boolean }
export interface CageSelection { points?: number[]; edges?: CageEdge[]; faces?: number[] }

/** A feature just added by a command: a SubD solid is shaped in Edit SubD (its cage and card), every other feature opens its property form. */
export const opensInEditSubd = (f: { type?: string } | null | undefined): boolean => isSubd(f);
export const isSubd = (f: { type?: string } | null | undefined): f is SubdFeatureLike => f?.type === 'subd';
export const dataOf = (f: SubdFeatureLike): SubdData => ({ cage: f.cage ?? { points: [], faces: [] }, creases: f.creases ?? [], corners: f.corners ?? [] });
const set = (id: string, path: string, value: unknown): EditOp => ({ op: 'set', id, path, value } as EditOp);

/** The ops that make the feature carry `d` (the three fields an edit can change). */
export function opsFor(id: string, d: SubdData): EditOp[] {
  return [set(id, 'cage', d.cage), set(id, 'creases', d.creases ?? []), set(id, 'corners', d.corners ?? [])];
}

/** What the viewport draws for the feature and the selection. */
export function shapeOf(f: SubdFeatureLike, sel: CageSelection): CageShape {
  const d = dataOf(f);
  return { points: d.cage.points, faces: d.cage.faces, creases: d.creases, selected: sel };
}

/** The points an edit acts on: those picked, the ends of the picked edges and the corners of the picked faces. */
export const selectedPoints = (f: SubdFeatureLike, sel: CageSelection): number[] => subd.pointsOf(dataOf(f), sel);

export function moveOps(f: SubdFeatureLike, sel: CageSelection, delta: [number, number, number]): EditOp[] | null {
  const ids = selectedPoints(f, sel);
  if (!ids.length || delta.every((v) => v === 0)) return null;
  return opsFor(f.id, subd.movePoints(dataOf(f), ids, delta));
}

/** Extrude the picked faces; `faces` is the new selection (the point numbers can change). Null with no face picked or no distance. */
export function extrudeOps(f: SubdFeatureLike, faces: number[], distance: number): { ops: EditOp[]; faces: number[] } | null {
  if (!faces.length || !(Math.abs(distance) > 0)) return null;
  const r = subd.extrudeFaces(dataOf(f), faces, distance);
  return { ops: opsFor(f.id, r.data), faces: r.faces };
}

export function loopOps(f: SubdFeatureLike, edge: CageEdge, t = 0.5): EditOp[] {
  return opsFor(f.id, subd.insertEdgeLoop(dataOf(f), edge, t));
}

/** Crease the picked edges (`sharpness` undefined = fully sharp, 0 = clear, else semi-sharp). Null with no edge picked. */
export function creaseOps(f: SubdFeatureLike, edges: CageEdge[], sharpness?: number): EditOp[] | null {
  if (!edges.length) return null;
  return opsFor(f.id, subd.setCreases(dataOf(f), edges, sharpness));
}

export const levelOps = (f: SubdFeatureLike, level: number): EditOp[] => [set(f.id, 'level', Math.max(1, Math.min(4, Math.round(level))))];

/** Why the cage cannot be sent to the kernel (empty when it can): the kernel refuses an open or inconsistently oriented cage. */
export const cageProblems = (f: SubdFeatureLike): string[] => subd.checkCage(dataOf(f).cage);
