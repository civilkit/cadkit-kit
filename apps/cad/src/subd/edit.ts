// The edits of the Edit SubD mode, as pure functions from a subd feature (and what is selected) to edit ops: the cage, creases and
// corners of the feature are replaced as a whole (the cage is the source of truth), so undo and redo go through the feature tree
// like any other edit. The cage maths is @ck/part-model's `subd` namespace; the picking and drawing are the viewport's.
import { subd, type SubdCage, type SubdCrease, type SubdData } from '@ck/part-model';
import type { EditOp } from '@ck/session';
import type { CageEdge, CageShape } from '@kit/viewport';
import { t } from '../i18n';
import { panelCage, symmetryPlane, symmetryPlaneRef, SYMMETRY_PLANES, type PanelSource, type PlaneId, type SymmetryField } from './sections';

export interface SubdFeatureLike {
  id: string; type?: string; cage?: SubdCage; creases?: SubdCrease[]; corners?: number[]; level?: number; suppressed?: boolean;
  /** `surface` makes a sheet (an open cage is fine); `add`, `cut`, `newBody` make a solid */
  op?: string;
  /** the cage is one half of a mirrored panel */
  symmetry?: SymmetryField;
  /** a panel's skin: the thickness and the side of the faces it grows on */
  thickness?: { t: number; side?: 'back' | 'front' };
  /** what a panel was made from (the section sketches), for Rebuild from sections */
  source?: PanelSource;
}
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

/**
 * The cage with `ids` moved by `delta`. On a mirrored panel the points on the symmetry plane (the seam) only slide along it: the kernel refuses
 * a half whose seam points leave the plane, so the part of the move across the plane is dropped for them.
 */
export interface MoveOpts {
  /** Proportional edit falloff radius (mm); 0 disables soft selection. */
  softRadius?: number;
  /** Optional surface snap ("Slide on mesh"): projects moved points onto a Reference Mesh. */
  snapFn?: (p: [number, number, number]) => [number, number, number] | null;
}

export function movedData(f: SubdFeatureLike, ids: number[], delta: [number, number, number], opts?: MoveOpts): SubdData {
  const d = dataOf(f);
  const plane = f.symmetry ? symmetryPlane(f.symmetry) : null;
  const n = plane ? (() => { const l = Math.hypot(...plane.normal); return plane.normal.map((x) => x / l) as [number, number, number]; })() : null;
  const tol = plane?.tolerance ?? 1e-3;
  const onSeam = (p: readonly number[]): boolean => !!plane && !!n && Math.abs(p.reduce((a, v, k) => a + (v - plane.origin[k]) * n[k], 0)) <= tol;
  const projectToSeam = (p: [number, number, number]): [number, number, number] => {
    if (!plane || !n) return p;
    const dist = p.reduce((a, v, k) => a + (v - plane.origin[k]) * n[k], 0);
    return [p[0] - n[0] * dist, p[1] - n[1] * dist, p[2] - n[2] * dist];
  };
  const along = n ? (delta.map((v, k) => v - n[k] * (delta[0] * n[0] + delta[1] * n[1] + delta[2] * n[2])) as [number, number, number]) : delta;
  const selSet = new Set(ids);
  const softR = opts?.softRadius && opts.softRadius > 0 ? opts.softRadius : 0;
  const snap = opts?.snapFn;
  const pts = d.cage.points.map((orig, i): [number, number, number] => {
    let w = selSet.has(i) ? 1 : 0;
    if (w === 0 && softR > 0) {
      let minDist = Infinity;
      for (const s of ids) {
        const sp = d.cage.points[s];
        const dist = Math.hypot(orig[0] - sp[0], orig[1] - sp[1], orig[2] - sp[2]);
        if (dist < minDist) minDist = dist;
      }
      if (minDist < softR) w = 0.5 * (1 + Math.cos((Math.PI * minDist) / softR));
    }
    if (w <= 1e-9) return [orig[0], orig[1], orig[2]];
    const seam = onSeam(orig);
    const dv = seam ? along : delta;
    let next: [number, number, number] = [orig[0] + dv[0] * w, orig[1] + dv[1] * w, orig[2] + dv[2] * w];
    if (snap) {
      const snapped = snap(next);
      if (snapped) next = seam ? projectToSeam(snapped) : snapped;
    }
    return next;
  });
  return { ...d, cage: { ...d.cage, points: pts } };
}

export function moveOps(f: SubdFeatureLike, sel: CageSelection, delta: [number, number, number], opts?: MoveOpts): EditOp[] | null {
  const ids = selectedPoints(f, sel);
  if (!ids.length || delta.every((v) => v === 0)) return null;
  return opsFor(f.id, movedData(f, ids, delta, opts));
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

/** The card's crease Weight runs from 0 (smooth) to 1 (a full crease); the kernel's sharpness counts the subdivision
 *  levels an edge stays sharp for, so a weight w below 1 is w x WEIGHT_LEVELS levels (fractions blend, as in OpenSubdiv). */
export const WEIGHT_LEVELS = 4;
export const weightToSharpness = (w: number): number | undefined => (w >= 1 ? undefined : w <= 0 ? 0 : w * WEIGHT_LEVELS);
export const sharpnessToWeight = (s: number | undefined): number => (s === undefined || !Number.isFinite(s) ? 1 : Math.max(0, Math.min(1, s / WEIGHT_LEVELS)));

/** The crease weight the picked edges share (0 when none is creased), or null with no edge picked or when they differ. */
export function edgeWeight(f: SubdFeatureLike, edges: CageEdge[]): number | null {
  if (!edges.length) return null;
  const by = new Map((f.creases ?? []).map((c) => [c[0] < c[1] ? `${c[0]}_${c[1]}` : `${c[1]}_${c[0]}`, sharpnessToWeight(c[2])]));
  const ws = edges.map(([a, b]) => by.get(a < b ? `${a}_${b}` : `${b}_${a}`) ?? 0);
  return ws.every((w) => Math.abs(w - ws[0]) < 1e-9) ? ws[0] : null;
}

/** Give the picked edges a crease weight (0 clears the crease, 1 is a full crease). Null with no edge picked. */
export const weightOps = (f: SubdFeatureLike, edges: CageEdge[], w: number): EditOp[] | null => creaseOps(f, edges, weightToSharpness(w));

export const levelOps = (f: SubdFeatureLike, level: number): EditOp[] => [set(f.id, 'level', Math.max(1, Math.min(4, Math.round(level))))];

/** A panel feature: a sheet (`surface`), a thickened skin, a mirrored half or one made from sections. Plain SubD solids are not. */
export const isPanel = (f: SubdFeatureLike): boolean => f.op === 'surface' || !!f.thickness || !!f.symmetry || f.source?.kind === 'sections';
/** The cage may be open: a sheet, or a skin grown from an open cage. */
const openAllowed = (f: SubdFeatureLike): boolean => f.op === 'surface' || !!f.thickness;

/** Why the cage cannot be sent to the kernel (empty when it can): the kernel refuses an inconsistently oriented cage, and an open one unless the feature is a sheet or a thickened skin. */
export const cageProblems = (f: SubdFeatureLike): string[] => {
  const sym = symmetryPlane(f.symmetry);
  // a mirrored half is checked as the whole cage the kernel builds from it (the half is open along the seam, the whole may be closed)
  if (sym) { try { return subd.checkCage(subd.mirrorCage(dataOf(f), sym).data.cage, { open: openAllowed(f) }); } catch { /* the mirror's own problem is shown by the card */ } }
  return subd.checkCage(dataOf(f).cage, { open: openAllowed(f) });
};

/** Why the half cage cannot be mirrored in `plane` (a sentence from the cage maths), or null when it can. */
export function mirrorProblem(f: SubdFeatureLike, plane: PlaneId | null = null): string | null {
  const sym = plane ? SYMMETRY_PLANES[plane] : symmetryPlane(f.symmetry);
  if (!sym) return null;
  try { subd.mirrorCage(dataOf(f), sym); return null; } catch (e) { return (e as Error).message; }
}

/** True when no point of the half cage lies on the symmetry plane: the mirror image then stands apart from the half as a second panel (nothing joins them). */
export function mirrorStandsApart(f: SubdFeatureLike): boolean {
  const sym = symmetryPlane(f.symmetry);
  const pts = f.cage?.points ?? [];
  if (!sym || !pts.length) return false;
  const l = Math.hypot(...sym.normal), tol = sym.tolerance ?? 1e-3;
  return !pts.some((p) => Math.abs(p.reduce((a, v, k) => a + (v - sym.origin[k]) * (sym.normal[k] / l), 0)) <= tol);
}

const replaceOps = (f: SubdFeatureLike, patch: Record<string, unknown>, drop: string[] = []): EditOp[] => {
  const next: Record<string, unknown> = { ...(f as unknown as Record<string, unknown>), ...patch };
  for (const k of drop) delete next[k];
  return [{ op: 'replace', id: f.id, feature: next } as EditOp];
};
const isOpenCage = (c: SubdCage): boolean => subd.checkCage(c).length > 0 && subd.checkCage(c, { open: true }).length === 0;

/** Turn the mirror on (in the plane `plane`, Y = 0 by default) or off. The cage then stands for one half. */
export function mirrorOps(f: SubdFeatureLike, on: boolean, plane: PlaneId = 'xz'): EditOp[] {
  if (!on) return replaceOps(f, {}, ['symmetry']);
  // a corner tag on the seam would keep the whole panel's centre line sharp: the seam is inner points once mirrored, so those tags go
  const sym = SYMMETRY_PLANES[plane], l = Math.hypot(...sym.normal), tol = 1e-3;
  const onSeam = (i: number): boolean => { const p = f.cage?.points[i]; return !!p && Math.abs(p.reduce((a, v, k) => a + (v - sym.origin[k]) * (sym.normal[k] / l), 0)) <= tol; };
  return replaceOps(f, { symmetry: { plane: symmetryPlaneRef(plane) }, corners: (f.corners ?? []).filter((i) => !onSeam(i)) });
}

/**
 * Cut a closed cage in half at a plane through the origin and mirror the half back, so shaping one half shapes both: a loop of points is
 * made on the plane when none is there yet (an edge loop through the edges that cross it, its new points snapped onto the plane), the
 * faces on the side not kept are deleted, and the mirror is turned on in that plane. `keep` is the side kept: +1 the side the plane's
 * normal points to (Y > 0 for the centre plane), -1 the other. `problem` says why it cannot be done (nothing is changed then).
 */
export function halfMirrorOps(f: SubdFeatureLike, plane: PlaneId, keep: 1 | -1 = 1): { ops: EditOp[] | null; problem: string | null } {
  const fail = (problem: string) => ({ ops: null, problem });
  const sym = SYMMETRY_PLANES[plane], l = Math.hypot(...sym.normal), tol = 1e-3;
  const dist = (p: number[]): number => p.reduce((a, v, k) => a + (v - sym.origin[k]) * (sym.normal[k] / l), 0);
  let d = dataOf(f);
  if (!d.cage.points.length) return fail(t('subd.half.noPoints'));
  if (f.symmetry || f.thickness || f.source?.kind === 'sections') return fail(t('subd.half.alreadyPanel'));   // a flat sheet (a SubD plane) can be cut: only a mirrored, thickened or section panel cannot
  const label = plane === 'xz' ? t('subd.panel.plane.xz') : plane === 'yz' ? t('subd.panel.plane.yz') : t('subd.panel.plane.xy');
  const ds0 = d.cage.points.map(dist);
  if (!(ds0.some((x) => x > tol) && ds0.some((x) => x < -tol))) return fail(t('subd.half.noCross', { plane: label }));
  // a loop of points on the plane: through the edges that cross it (the loop's new points are snapped onto the plane)
  for (let guard = 0; guard < 4; guard++) {
    const ds = d.cage.points.map(dist);
    const crossing = subd.cageEdges(d.cage).filter(([a, b]) => Math.abs(ds[a]) > tol && Math.abs(ds[b]) > tol && ds[a] * ds[b] < 0);
    if (!crossing.length) break;
    const [a, b] = crossing[0];
    const n0 = d.cage.points.length;
    const next = subd.insertEdgeLoop(d, [a, b], ds[a] / (ds[a] - ds[b]));
    if (next.cage.points.length === n0) return fail(t('subd.half.noLoop'));
    d = { ...next, cage: { ...next.cage, points: next.cage.points.map((p, i) => (i >= n0 ? (p.map((v, k) => v - dist(p) * (sym.normal[k] / l)) as [number, number, number]) : p)) } };
  }
  const ds = d.cage.points.map(dist);
  if (subd.cageEdges(d.cage).some(([a, b]) => Math.abs(ds[a]) > tol && Math.abs(ds[b]) > tol && ds[a] * ds[b] < 0)) return fail(t('subd.half.stillCross'));
  const drop = d.cage.faces.map((q, i) => i).filter((i) => d.cage.faces[i].every((v) => keep * ds[v] <= tol) && d.cage.faces[i].some((v) => keep * ds[v] < -tol));
  if (!drop.length || drop.length === d.cage.faces.length) return fail(t('subd.half.nothing'));
  let half: SubdData;
  try { half = subd.deleteFaces(d, drop); } catch (e) { return fail((e as Error).message); }
  try { subd.mirrorCage(half, sym); } catch (e) { return fail((e as Error).message); }
  const onSeam = (i: number): boolean => Math.abs(dist(half.cage.points[i])) <= tol;
  return { problem: null, ops: replaceOps(f, { cage: half.cage, creases: half.creases ?? [], corners: (half.corners ?? []).filter((i) => !onSeam(i)), symmetry: { plane: symmetryPlaneRef(plane) } }) };
}

/**
 * Delete the picked cage faces. A face another feature points at is not deleted (the card says which feature); deleting from a closed solid
 * opens the cage, so the feature becomes a surface (a sheet), a mirrored half included, unless it already is one or is a skin: give it a Thickness to make it solid again.
 */
export function deleteFaceOps(f: SubdFeatureLike, faces: number[], referenced?: Map<number, string[]>): { ops: EditOp[] | null; problem: string | null } {
  if (!faces.length) return { ops: null, problem: t('subd.delete.need') };
  let d: SubdData;
  try { d = subd.deleteFaces(dataOf(f), faces, referenced ? { referenced } : {}); } catch (e) { return { ops: null, problem: (e as Error).message }; }
  if (!d.cage.faces.length) return { ops: null, problem: t('subd.delete.all') };
  const open = isOpenCage(d.cage) && !f.thickness && f.op !== 'surface';   // a mirrored solid too: its half is open at the plane, and a hole in it is a hole in the body
  return { problem: null, ops: replaceOps(f, { cage: d.cage, creases: d.creases ?? [], corners: d.corners ?? [], ...(open ? { op: 'surface' } : {}) }) };
}

/** The edges of the cage that carry a crease (full or semi-sharp), as a selection. */
export function creasedEdges(f: SubdFeatureLike): CageEdge[] {
  return (f.creases ?? []).map((c): CageEdge => [c[0], c[1]]);
}

/** The side of the plane `plane` the selection lies on: +1 or -1, +1 when nothing is selected or it straddles. */
export function sideOfSelection(f: SubdFeatureLike, sel: CageSelection, plane: PlaneId): 1 | -1 {
  const sym = SYMMETRY_PLANES[plane], l = Math.hypot(...sym.normal);
  const pts = subd.pointsOf(dataOf(f), sel).map((i) => f.cage?.points[i]).filter((p): p is [number, number, number] => !!p);
  const sum = pts.reduce((a, p) => a + p.reduce((q, v, k) => q + (v - sym.origin[k]) * (sym.normal[k] / l), 0), 0);
  return sum < 0 ? -1 : 1;
}

/**
 * Give the sheet a thickness `t` (mm) on `side`, which makes it a solid (a new body); `t` of 0 or less takes the skin off again and the open cage is a
 * sheet. A closed cage keeps its operation: the kernel refuses a thickness on it.
 */
export function thicknessOps(f: SubdFeatureLike, t: number, side: 'back' | 'front'): EditOp[] {
  const open = isOpenCage(dataOf(f).cage);
  if (t > 0) return replaceOps(f, { thickness: { t, side }, ...(open && f.op === 'surface' ? { op: 'newBody' } : {}) });
  return replaceOps(f, open ? { op: 'surface' } : {}, ['thickness']);
}

/**
 * Soften sharp creases and tight interior bends so an open SubD sheet can offset cleanly to `t` mm
 * (like stamped sheet steel, which never has a zero-radius mathematical crease). Seam points on a
 * mirrored panel stay locked to the symmetry plane; boundary points stay put.
 */
export function relaxThicknessOps(f: SubdFeatureLike, t: number, side: 'back' | 'front'): EditOp[] {
  const d = dataOf(f);
  const pts = d.cage.points.map((p) => [...p] as [number, number, number]);
  const adj = pts.map(() => new Set<number>());
  const edgeCount = new Map<string, number>();
  for (const face of d.cage.faces) {
    for (let k = 0; k < face.length; k++) {
      const a = face[k], b = face[(k + 1) % face.length];
      adj[a].add(b); adj[b].add(a);
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
    }
  }
  const boundary = new Set<number>();
  for (const [key, n] of edgeCount) if (n === 1) { const [a, b] = key.split(':').map(Number); boundary.add(a); boundary.add(b); }
  const plane = f.symmetry ? symmetryPlane(f.symmetry) : null;
  const pn = plane ? (() => { const l = Math.hypot(...plane.normal) || 1; return plane.normal.map((x) => x / l) as [number, number, number]; })() : null;
  const tol = plane?.tolerance ?? 1e-3;
  const onSeam = (i: number): boolean => !!plane && !!pn && Math.abs(pts[i].reduce((s, v, k) => s + (v - plane.origin[k]) * pn[k], 0)) <= tol;

  // Two gentle Laplacian relaxation passes on non-boundary vertices (seam vertices slide only in-plane)
  let cur = pts;
  for (let pass = 0; pass < 2; pass++) {
    const next = cur.map((p) => [...p] as [number, number, number]);
    for (let i = 0; i < cur.length; i++) {
      if (boundary.has(i) && !onSeam(i)) continue;
      const nbrs = [...adj[i]];
      if (nbrs.length < 2) continue;
      let mx = 0, my = 0, mz = 0;
      for (const j of nbrs) { mx += cur[j][0]; my += cur[j][1]; mz += cur[j][2]; }
      mx /= nbrs.length; my /= nbrs.length; mz /= nbrs.length;
      const dx = (mx - cur[i][0]) * 0.35, dy = (my - cur[i][1]) * 0.35, dz = (mz - cur[i][2]) * 0.35;
      if (onSeam(i) && pn) {
        const dot = dx * pn[0] + dy * pn[1] + dz * pn[2];
        next[i] = [cur[i][0] + dx - dot * pn[0], cur[i][1] + dy - dot * pn[1], cur[i][2] + dz - dot * pn[2]];
      } else if (!boundary.has(i)) {
        next[i] = [cur[i][0] + dx, cur[i][1] + dy, cur[i][2] + dz];
      }
    }
    cur = next;
  }
  const open = isOpenCage(d.cage);
  const patch: Record<string, unknown> = { cage: { points: cur, faces: d.cage.faces }, creases: [], corners: [] };
  if (t > 0) {
    patch.thickness = { t, side };
    if (open && f.op === 'surface') patch.op = 'newBody';
  }
  return replaceOps(f, patch);
}

const sameCage = (a: SubdCage, b: SubdCage): boolean =>
  a.points.length === b.points.length && a.faces.length === b.faces.length && a.points.every((p, i) => p.every((v, k) => Math.abs(v - b.points[i][k]) < 1e-6));

export interface Rebuilt { ops: EditOp[]; residual: number; /** ends that do not quite line up, a large miss of the section points */ warnings: string[]; /** the cage differs from the one the sections give: hand edits would be replaced */ edited: boolean }
/**
 * The cage rebuilt from the section sketches (their world polylines, in the order of `source`): the cage, corners and creases of the feature are
 * replaced, so the hand edits of the cage are gone. Null when the feature has no sections source. Throws a sentence when the cage cannot be made.
 */
export function rebuildOps(f: SubdFeatureLike, lines: Array<Array<[number, number, number]>>): Rebuilt | null {
  if (f.source?.kind !== 'sections') return null;
  const { data, residual, warnings } = panelCage(lines, { pointsPerSection: f.source.pointsPerSection, spacing: f.source.spacing, symmetry: f.symmetry ? symmetryPlane(f.symmetry) : null });
  const edited = !sameCage(dataOf(f).cage, data.cage);
  return { ops: replaceOps(f, { cage: data.cage, corners: data.corners ?? [], creases: data.creases ?? [] }), residual, warnings, edited };
}

/**
 * Turn the mirror on (in `plane`) or off for a panel that is not hand edited: the cage is made again from the sections for the new setting (the surface is
 * interpolated through the section points on the whole mirrored cage, as the helper intends), so it still equals what Rebuild from sections would give and
 * is not taken for a hand edit. `problem` says why the half cannot be mirrored in that plane (nothing is changed then); null `ops` when the feature has no sections.
 */
export function mirrorRebuildOps(f: SubdFeatureLike, on: boolean, plane: PlaneId, lines: Array<Array<[number, number, number]>>): { ops: EditOp[] | null; problem: string | null } {
  if (f.source?.kind !== 'sections') return { ops: null, problem: null };
  const sym = on ? SYMMETRY_PLANES[plane] : null;
  let data: SubdData;
  try { data = panelCage(lines, { pointsPerSection: f.source.pointsPerSection, spacing: f.source.spacing, symmetry: sym }).data; } catch (e) { return { ops: null, problem: (e as Error).message }; }
  if (sym) { try { subd.mirrorCage(data, sym); } catch (e) { return { ops: null, problem: (e as Error).message }; } }
  const next = { ...(f as unknown as Record<string, unknown>), cage: data.cage, corners: data.corners ?? [], creases: data.creases ?? [] } as Record<string, unknown>;
  if (sym) next.symmetry = { plane: symmetryPlaneRef(plane) }; else delete next.symmetry;
  return { ops: [{ op: 'replace', id: f.id, feature: next } as EditOp], problem: null };
}

/** A new panel feature from the sections: an open sheet, level 1, remembering what it was made from. */
export function panelFeature(data: SubdData, source: PanelSource): Record<string, unknown> {
  return { type: 'subd', op: 'surface', level: 1, cage: data.cage, corners: data.corners ?? [], creases: data.creases ?? [], source };
}
