// Geometry the handles need from the body on screen: a face's centre and outward normal, the normal of a face near a
// point, a point on a curved face. Pure functions over the kernel's mesh arrays (positions and normals, three numbers
// per vertex, nine per triangle; `triFace` gives each triangle its face).
import { V, type Vec3 } from '@kit/viewport';

export interface MeshLike { positions: ArrayLike<number>; normals: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] }
export interface FaceInfo { name: string; centroid: Vec3; normal: Vec3; planar: boolean; area: number }

function* trianglesOf(m: MeshLike, name: string): Generator<number> {
  const id = m.faceIds.indexOf(name);
  if (id < 0) return;
  for (let t = 0; t < m.triFace.length; t++) if (m.triFace[t] === id) yield t;
}
const pos = (m: MeshLike, t: number, k: number): Vec3 => [m.positions[t * 9 + k * 3], m.positions[t * 9 + k * 3 + 1], m.positions[t * 9 + k * 3 + 2]];
const nor = (m: MeshLike, t: number, k: number): Vec3 => [m.normals[t * 9 + k * 3], m.normals[t * 9 + k * 3 + 1], m.normals[t * 9 + k * 3 + 2]];

/** Area-weighted centre and mean outward normal of a face; `planar` when every vertex normal agrees. Null when the face is not on the mesh. */
export function faceInfo(m: MeshLike, name: string): FaceInfo | null {
  let area = 0;
  let c: Vec3 = [0, 0, 0], n: Vec3 = [0, 0, 0];
  let any = false;
  for (const t of trianglesOf(m, name)) {
    any = true;
    const a = pos(m, t, 0), b = pos(m, t, 1), d = pos(m, t, 2);
    const ar = V.len(V.cross(V.sub(b, a), V.sub(d, a))) / 2;
    area += ar;
    c = V.add(c, V.mul(V.add(V.add(a, b), d), ar / 3));
    for (let k = 0; k < 3; k++) n = V.add(n, V.mul(nor(m, t, k), ar / 3));
  }
  if (!any || area < 1e-12) return null;
  const normal = V.norm(n);
  let planar = true;
  for (const t of trianglesOf(m, name)) for (let k = 0; k < 3; k++) if (V.dot(V.norm(nor(m, t, k)), normal) < 0.999) planar = false;
  return { name, centroid: V.mul(c, 1 / area), normal, planar, area };
}

/** The point of a face's triangles nearest to `p` (a true projection onto the surface, not the nearest corner) and the surface normal there (the corner normals blended). Null when the face is not on the mesh. */
export function nearestOnFace(m: MeshLike, name: string, p: Vec3): { point: Vec3; normal: Vec3 } | null {
  let best: { point: Vec3; normal: Vec3 } | null = null, bd = Infinity;
  for (const t of trianglesOf(m, name)) {
    const a = pos(m, t, 0), b = pos(m, t, 1), c = pos(m, t, 2);
    const { point, w } = closestOnTriangle(p, a, b, c);
    const d = V.len(V.sub(point, p));
    if (d < bd) {
      bd = d;
      const n = V.add(V.add(V.mul(nor(m, t, 0), w[0]), V.mul(nor(m, t, 1), w[1])), V.mul(nor(m, t, 2), w[2]));
      best = { point, normal: V.len(n) > 1e-9 ? V.norm(n) : V.norm(V.cross(V.sub(b, a), V.sub(c, a))) };
    }
  }
  return best;
}
/** The point of triangle abc nearest to p, with its barycentric weights (Ericson, Real-Time Collision Detection). */
function closestOnTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): { point: Vec3; w: [number, number, number] } {
  const ab = V.sub(b, a), ac = V.sub(c, a), ap = V.sub(p, a);
  const d1 = V.dot(ab, ap), d2 = V.dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return { point: a, w: [1, 0, 0] };
  const bp = V.sub(p, b), d3 = V.dot(ab, bp), d4 = V.dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return { point: b, w: [0, 1, 0] };
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return { point: V.add(a, V.mul(ab, v)), w: [1 - v, v, 0] }; }
  const cp = V.sub(p, c), d5 = V.dot(ab, cp), d6 = V.dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return { point: c, w: [0, 0, 1] };
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return { point: V.add(a, V.mul(ac, w)), w: [1 - w, 0, w] }; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return { point: V.add(b, V.mul(V.sub(c, b), w)), w: [0, 1 - w, w] }; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return { point: V.add(a, V.add(V.mul(ab, v), V.mul(ac, w))), w: [1 - v - w, v, w] };
}

/** The vertex of the face nearest to `p` and its normal (the surface normal near that point). */
export function surfaceNear(m: MeshLike, name: string, p: Vec3): { point: Vec3; normal: Vec3 } | null {
  let best: { point: Vec3; normal: Vec3 } | null = null, bd = Infinity;
  for (const t of trianglesOf(m, name)) for (let k = 0; k < 3; k++) {
    const q = pos(m, t, k);
    const d = V.len(V.sub(q, p));
    if (d < bd) { bd = d; best = { point: q, normal: V.norm(nor(m, t, k)) }; }
  }
  return best;
}

/** The outward direction that bisects the faces meeting at an edge point: the sum of their normals there. Null when they cancel (a flat edge). */
export function bisectorAt(m: MeshLike, faces: string[], p: Vec3): Vec3 | null {
  let s: Vec3 = [0, 0, 0];
  for (const f of faces) { const near = surfaceNear(m, f, p); if (near) s = V.add(s, near.normal); }
  return V.len(s) < 1e-6 ? null : V.norm(s);
}

/** Whether a planar face lies on the outside of the body's box (a shell's outer wall) rather than inside it. */
export function onHull(info: FaceInfo, box: { min: number[]; max: number[] }, eps = 1e-3): boolean {
  const corners: Vec3[] = [];
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) corners.push([x, y, z]);
  const top = Math.max(...corners.map((c) => V.dot(c, info.normal)));
  return Math.abs(V.dot(info.centroid, info.normal) - top) < eps;
}

/**
 * The sphere a face lies on, fitted from its mesh points and normals (every point is `centre + radius * normal`), or null when
 * the face is not one: a plane, cylinder or cone has no centre that all its points agree on.
 */
export function sphereOf(m: MeshLike, name: string): { centre: Vec3; radius: number } | null {
  const pts: Array<[Vec3, Vec3]> = [];
  for (const t of trianglesOf(m, name)) for (let k = 0; k < 3; k++) pts.push([pos(m, t, k), V.norm(nor(m, t, k))]);
  if (pts.length < 6) return null;
  const step = Math.max(1, Math.floor(pts.length / 400));
  // least squares for (cx, cy, cz, r) in p = c + r n, by the normal equations
  const A = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  for (let i = 0; i < pts.length; i += step) {
    const [p, n] = pts[i];
    for (let ax = 0; ax < 3; ax++) {
      const row = [0, 0, 0, n[ax]]; row[ax] = 1;
      for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += row[a] * row[b]; A[a][4] += row[a] * p[ax]; }
    }
  }
  for (let c = 0; c < 4; c++) {
    let piv = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-12) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 4; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 5; k++) A[r][k] -= f * A[c][k]; }
  }
  const centre: Vec3 = [A[0][4] / A[0][0], A[1][4] / A[1][1], A[2][4] / A[2][2]];
  const radius = A[3][4] / A[3][3];
  if (!(radius > 1e-6)) return null;
  for (let i = 0; i < pts.length; i += step) {
    const [p, n] = pts[i];
    if (V.len(V.sub(p, V.add(centre, V.mul(n, radius)))) > 1e-3 * Math.max(radius, 1)) return null;
  }
  return { centre, radius };
}
