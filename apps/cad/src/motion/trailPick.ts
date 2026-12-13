// What a pick in the view means for a Motion trail: a vertex, or the middle of a face, of a component of the assembly, taken where the
// component stands before any motion (the body the controller holds is the unposed one; the pose is applied when it is drawn).
import { pointOfName } from '@kit/store';
import { instanceOfName } from '../assembly/model';

export interface TrailMesh { positions: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: ReadonlyArray<string> }
export interface TrailPick { comp: string; point: number[] }

/** The middle of a face: the area-weighted centroid of its triangles (the face's own centre of area, which can lie off a face with a hole). */
export function faceCentre(mesh: TrailMesh, face: string): number[] | null {
  const idx = mesh.faceIds.indexOf(face);
  if (idx < 0) return null;
  const P = mesh.positions;
  let a = 0, cx = 0, cy = 0, cz = 0;
  for (let t = 0; t < mesh.triFace.length; t++) {
    if (mesh.triFace[t] !== idx) continue;
    const k = t * 9;
    const ux = P[k + 3] - P[k], uy = P[k + 4] - P[k + 1], uz = P[k + 5] - P[k + 2], vx = P[k + 6] - P[k], vy = P[k + 7] - P[k + 1], vz = P[k + 8] - P[k + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    cx += area * (P[k] + P[k + 3] + P[k + 6]) / 3; cy += area * (P[k + 1] + P[k + 4] + P[k + 7]) / 3; cz += area * (P[k + 2] + P[k + 5] + P[k + 8]) / 3;
    a += area;
  }
  return a > 0 ? [cx / a, cy / a, cz / a] : null;
}

/** The component whose triangles have a corner at `p` (within `tol`), nearest first; null when none does. */
function componentAt(mesh: TrailMesh, inserts: ReadonlySet<string>, p: number[], tol: number): string | null {
  let best: string | null = null, bd = tol;
  const P = mesh.positions;
  for (let t = 0; t < mesh.triFace.length; t++) {
    for (let v = 0; v < 3; v++) {
      const k = t * 9 + v * 3, d = Math.hypot(P[k] - p[0], P[k + 1] - p[1], P[k + 2] - p[2]);
      if (d <= bd) { const c = instanceOfName(mesh.faceIds[mesh.triFace[t]] ?? '', inserts)?.comp; if (c) { best = c; bd = d; } }
    }
  }
  return best;
}

/** The trail point of a picked name: a vertex (`v:x,y,z`) or a face; null when it belongs to no component (a part not inserted, a sketch ...). */
export function trailPick(name: string, mesh: TrailMesh, inserts: ReadonlySet<string>): TrailPick | null {
  const v = pointOfName(name);
  if (v) { const comp = componentAt(mesh, inserts, [v[0], v[1], v[2]], 1e-3); return comp ? { comp, point: [v[0], v[1], v[2]] } : null; }
  const comp = instanceOfName(name, inserts)?.comp;
  const c = comp ? faceCentre(mesh, name) : null;
  return comp && c ? { comp, point: c } : null;
}

const PALETTE = [0xd1242f, 0x1a7f37, 0x0969da, 0x9a6700, 0x8250df, 0xbf3989, 0x0a7f8f, 0xc2410c];
/** A colour for the trail of a component: one of a few clear ones, the same for the same component every time. */
export function trailColour(comp: string): number {
  let h = 0;
  for (let i = 0; i < comp.length; i++) h = (h * 31 + comp.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
