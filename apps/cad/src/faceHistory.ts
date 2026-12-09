// Per-surface history: which features touched a face. The face name says who made it (`F4.S.e1` is the extrude F4's side); every later feature that
// names that face (a fillet's edges, a hole's face, a shell, a sketch placed on it) or, for a surface body, its feature id (a trim, knit or thicken of the
// surface) touched it too. Read-only: this module only reads the document.
import { SURFACE_TYPES } from '@kit/viewdata';
import { nameOwner } from '@kit/viewport';

export interface HistFeature { id: string; type?: string; name?: string; suppressed?: boolean; [k: string]: unknown }
export interface HistoryEntry {
  /** feature id; the editor opens on it */
  id: string; type: string; name?: string;
  /** `created`: the face is one of this feature's own; `used`: the feature's settings name the face (or the surface body) */
  role: 'created' | 'used'; suppressed: boolean;
}

/** Every string inside a feature's settings (depth-limited; a settings object is small). */
function strings(v: unknown, out: string[], depth = 0): void {
  if (typeof v === 'string') { out.push(v); return; }
  if (depth > 6 || v === null || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) strings(x, out, depth + 1); return; }
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) { if (k === 'id' && depth === 0) continue; strings(x, out, depth + 1); }
}

/** The face names a string refers to: the name itself, or the faces of an edge name (`A|B#3`). */
const refsOf = (s: string): string[] => (s.includes('|') ? s.replace(/#\d+$/, '').split('|') : [s]);

/** For each wanted face: the features that made it or name it, in document order (a feature listed once, `created` winning over `used`). Features after `upTo` are not looked at. */
export function buildFaceHistory(features: readonly HistFeature[], faces: readonly string[]): Map<string, HistoryEntry[]> {
  const want = new Set(faces);
  const byId = new Map(features.map((f) => [f.id, f]));
  const out = new Map<string, HistoryEntry[]>(faces.map((f) => [f, []]));
  const add = (face: string, f: HistFeature, role: HistoryEntry['role']): void => {
    const list = out.get(face);
    if (!list) return;
    const have = list.find((e) => e.id === f.id);
    if (have) { if (role === 'created') have.role = 'created'; return; }
    list.push({ id: f.id, type: f.type ?? '', ...(f.name ? { name: f.name } : {}), role, suppressed: !!f.suppressed });
  };
  // who made each face
  for (const face of faces) { const o = nameOwner(face); const f = o ? byId.get(o) : undefined; if (f) add(face, f, 'created'); }
  const surfaceFaces = new Map<string, string[]>();   // surface feature id -> its faces among the wanted
  for (const face of faces) { const o = nameOwner(face); const f = o ? byId.get(o) : undefined; if (f && SURFACE_TYPES.includes(f.type ?? '')) surfaceFaces.set(f.id, [...(surfaceFaces.get(f.id) ?? []), face]); }
  for (const f of features) {
    const s: string[] = [];
    strings(f, s);
    const seen = new Set<string>();
    for (const str of s) {
      for (const r of refsOf(str)) {
        if (want.has(r) && !seen.has(r)) { seen.add(r); if (nameOwner(r) !== f.id) add(r, f, 'used'); }
        const sf = surfaceFaces.get(r);   // a surface body named by its feature id
        if (sf && r !== f.id) for (const face of sf) if (!seen.has(face)) { seen.add(face); add(face, f, 'used'); }
      }
    }
  }
  // document order (a feature that created the face may come before or after the others by id; the document order is the history)
  const order = new Map(features.map((f, i) => [f.id, i]));
  for (const list of out.values()) list.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return out;
}

export interface Anchor { at: [number, number, number]; normal: [number, number, number]; area: number }
interface MeshLike { positions: ArrayLike<number>; normals: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] }

/** A point on each named face (the centre of the triangle nearest its area centroid, so a curved face gets a point on its surface) and the normal there. */
export function anchorsOf(mesh: MeshLike, names: readonly string[]): Map<string, Anchor> {
  const idx = new Map<string, number>(), wanted = new Set(names);
  mesh.faceIds.forEach((n, i) => { if (wanted.has(n)) idx.set(n, i); });
  const byIndex = new Map<number, string>([...idx].map(([n, i]) => [i, n]));
  const acc = new Map<number, { c: [number, number, number]; area: number; tris: Array<{ c: [number, number, number]; n: [number, number, number]; area: number }> }>();
  const P = mesh.positions, N = mesh.normals;
  for (let t = 0; t < mesh.triFace.length; t++) {
    const fi = mesh.triFace[t];
    if (!byIndex.has(fi)) continue;
    const o = t * 9;
    const ax = P[o], ay = P[o + 1], az = P[o + 2], bx = P[o + 3], by = P[o + 4], bz = P[o + 5], cx = P[o + 6], cy = P[o + 7], cz = P[o + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const c: [number, number, number] = [(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3];
    const n: [number, number, number] = [(N[o] + N[o + 3] + N[o + 6]) / 3, (N[o + 1] + N[o + 4] + N[o + 7]) / 3, (N[o + 2] + N[o + 5] + N[o + 8]) / 3];
    let a = acc.get(fi);
    if (!a) acc.set(fi, (a = { c: [0, 0, 0], area: 0, tris: [] }));
    a.area += area; a.c[0] += c[0] * area; a.c[1] += c[1] * area; a.c[2] += c[2] * area;
    a.tris.push({ c, n, area });
  }
  const out = new Map<string, Anchor>();
  for (const [fi, a] of acc) {
    if (a.area <= 0) continue;
    const m: [number, number, number] = [a.c[0] / a.area, a.c[1] / a.area, a.c[2] / a.area];
    let best = a.tris[0], bd = Infinity;
    for (const tr of a.tris) { const d = (tr.c[0] - m[0]) ** 2 + (tr.c[1] - m[1]) ** 2 + (tr.c[2] - m[2]) ** 2; if (d < bd) { bd = d; best = tr; } }
    const l = Math.hypot(...best.n) || 1;
    out.set(byIndex.get(fi)!, { at: best.c, normal: [best.n[0] / l, best.n[1] / l, best.n[2] / l], area: a.area });
  }
  return out;
}

export interface FaceDot { face: string; at: [number, number, number]; normal: [number, number, number]; count: number }
/** The dots to draw: faces with a history beyond their own making (`created` plus at least one `used`), the busiest first, at most `max`. */
export function dotsFor(history: ReadonlyMap<string, HistoryEntry[]>, anchors: ReadonlyMap<string, Anchor>, max = 80): FaceDot[] {
  const dots: FaceDot[] = [];
  for (const [face, list] of history) {
    const a = anchors.get(face);
    if (!a || list.length < 2 || !list.some((e) => e.role === 'used')) continue;
    dots.push({ face, at: a.at, normal: a.normal, count: list.length });
  }
  return dots.sort((x, y) => y.count - x.count || x.face.localeCompare(y.face)).slice(0, max);
}

/** Whether a dot faces the camera at `eye` (its normal points towards it): a dot on the far side of the part is not drawn. */
export function facesEye(at: readonly number[], normal: readonly number[], eye: readonly number[]): boolean {
  return (eye[0] - at[0]) * normal[0] + (eye[1] - at[1]) * normal[1] + (eye[2] - at[2]) * normal[2] > 0;
}
