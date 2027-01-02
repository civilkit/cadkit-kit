// From the kernel's tessellation and a mechanism frame's forces to the stress solver's request. Units mm, N, MPa.
import { rigidOf, type V3 } from '../suspension';

export interface TriMesh { positions: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: readonly string[] }
export interface SolidMesh { points: V3[]; triangles: Array<[number, number, number]>; faceIds: number[]; names: string[] }
export interface PointLoad { at: V3; force: V3; moment?: V3 }

/** The chosen faces as a welded surface (the kernel repeats a shared vertex per triangle), faces numbered in `names`. */
export function weld(mesh: TriMesh, keep: (face: string) => boolean): SolidMesh {
  const out: SolidMesh = { points: [], triangles: [], faceIds: [], names: [] };
  const vertex = new Map<string, number>(), face = new Map<number, number>();
  for (let t = 0; t < mesh.triFace.length; t++) {
    const f = mesh.triFace[t]!, name = mesh.faceIds[f]!;
    if (!keep(name)) continue;
    const tri = [0, 1, 2].map((k) => {
      const p = [0, 1, 2].map((i) => mesh.positions[t * 9 + k * 3 + i]!) as V3;
      const key = p.map((v) => Math.round(v * 1e4)).join();
      let n = vertex.get(key);
      if (n === undefined) { n = out.points.push(p) - 1; vertex.set(key, n); }
      return n;
    }) as [number, number, number];
    if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue;
    let id = face.get(f);
    if (id === undefined) { id = out.names.push(name) - 1; face.set(f, id); }
    out.triangles.push(tri); out.faceIds.push(id);
  }
  return out;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: V3, d: V3, s: number): V3 => [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];

/** Distance from p to the triangle abc (the closest of its corners, edges or inside). */
export function distance(p: V3, a: V3, b: V3, c: V3): number {
  const to = (q: V3) => Math.hypot(...sub(p, q));
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac), d20 = dot(ap, ab), d21 = dot(ap, ac), den = d00 * d11 - d01 * d01;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  if (v >= 0 && w >= 0 && v + w <= 1) return to(along(along(a, ab, v), ac, w));
  return Math.min(...([[a, b], [b, c], [c, a]] as Array<[V3, V3]>).map(([s, e]) => { const d = sub(e, s); return to(along(s, d, Math.min(1, Math.max(0, dot(sub(p, s), d) / dot(d, d))))); }));
}

/** The number of the face closest to `at` that is not already `taken`: where a joint's force goes when no face was picked. */
export function nearestFace(m: SolidMesh, at: V3, taken: ReadonlySet<number> = new Set()): number {
  const free = taken.size < m.names.length;
  let best = 0, near = Infinity;
  m.triangles.forEach(([a, b, c], i) => { if (free && taken.has(m.faceIds[i]!)) return; const d = distance(at, m.points[a]!, m.points[b]!, m.points[c]!); if (d < near) { near = d; best = m.faceIds[i]!; } });
  return best;
}

/** A load given where the body is in a frame, as it acts on the part where it was assembled. */
export function restLoad(load: PointLoad, pose: { pos: number[]; rot: number[] }, origin: V3): PointLoad {
  const { r, t } = rigidOf(pose, origin);
  const back = (v: V3): V3 => [0, 1, 2].map((i) => r[i]! * v[0] + r[3 + i]! * v[1] + r[6 + i]! * v[2]) as V3;
  return { at: back(sub(load.at, [t[0]!, t[1]!, t[2]!])), force: back(load.force), ...(load.moment ? { moment: back(load.moment) } : {}) };
}

export interface Material { youngsModulus: number; poissonsRatio: number; yieldStrength: number }
export const MATERIALS: Record<'steel' | 'aluminium', Material> = {
  steel: { youngsModulus: 200000, poissonsRatio: 0.3, yieldStrength: 250 },
  aluminium: { youngsModulus: 69000, poissonsRatio: 0.33, yieldStrength: 270 },
};
export interface StressRequest {
  mesh: { points: V3[]; triangles: Array<[number, number, number]>; faceIds: number[] };
  material: Material;
  options: { maxSize: number };
  balanced: true;
  loads: Array<{ face: number; force: V3; at: V3; moment: V3 }>;
}

/** Each load on its own face, the nearest to where it acts (loads sharing a face are summed by the solver, and can cancel to nothing); the element size follows the part (small enough for bores, inside the solver's ceiling). */
export function stressRequest(solid: SolidMesh, loads: readonly PointLoad[], material: Material): StressRequest {
  const span = [0, 1, 2].map((i) => { let lo = Infinity, hi = -Infinity; for (const p of solid.points) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); } return hi - lo; });
  const taken = new Set<number>();
  return {
    mesh: { points: solid.points, triangles: solid.triangles, faceIds: solid.faceIds },
    material, options: { maxSize: Math.hypot(...span) / 36 }, balanced: true,
    loads: loads.map((l) => { const face = nearestFace(solid, l.at, taken); taken.add(face); return { face, force: l.force, at: l.at, moment: l.moment ?? [0, 0, 0] }; }),
  };
}
