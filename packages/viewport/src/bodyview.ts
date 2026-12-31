// Per-body appearance and visibility in the viewport. A body is a connected set of faces (the app finds them and gives each a stable
// key); this module holds the pure parts: the finishes, which bodies are drawn in the transparent pass and in what order, which
// faces a hidden body takes with it, and which hit of a ray is the one a click means (pass-through below PICK_OPACITY).
import type { BodyMesh } from './meshgeom';
import type { KnurlView } from './knurlview';
import type { SurfaceTexture } from './styles';

export type Finish = 'matte' | 'plastic' | 'chrome' | 'glass' | 'brushed';
export const FINISHES: readonly Finish[] = ['matte', 'plastic', 'chrome', 'glass', 'brushed'];

/** `metallic` and `roughness` (0..1) are the PBR values of the material: they replace the finish's own when set. `clearcoat` (0..1) is a glossy layer on top and
 *  `texture` an image from the online library: those two are drawn with a material of their own (see `separateBodies`). */
export interface BodyLookSpec { color?: string; opacity?: number; finish?: Finish; metallic?: number; roughness?: number; clearcoat?: number; texture?: SurfaceTexture }
export interface ViewBodyDef { key: string; faces: string[]; edges?: string[] }
/** What the viewport needs to draw bodies individually: the bodies, the look of those that have one (keyed by body key), the hidden keys. */
export interface BodyViewSpec {
  bodies: ViewBodyDef[]; looks: Record<string, BodyLookSpec>; hidden: string[];
  /** colour and finish of single faces by face name (they win over their body's; the opacity of a face is ignored) */
  faces?: Record<string, BodyLookSpec>;
  /** cosmetic knurls: shading on the matching cylinders, no geometry (see knurlview.ts) */
  knurls?: KnurlView[];
}

/** Faces of a body whose opacity is below this are skipped by a click when something lies behind them. */
export const PICK_OPACITY = 0.35;
export const MIN_OPACITY = 0.05;

export const clampBodyOpacity = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? Math.min(1, Math.max(MIN_OPACITY, v)) : 1);

export function finishParams(f: Finish | undefined): { roughness: number; metalness: number } {
  switch (f) {
    case 'chrome': return { roughness: 0.06, metalness: 1 };
    case 'brushed': return { roughness: 0.32, metalness: 0.9 };
    case 'glass': return { roughness: 0.04, metalness: 0 };
    case 'plastic': return { roughness: 0.42, metalness: 0 };
    case 'matte': return { roughness: 0.85, metalness: 0 };
    default: return { roughness: 0.24, metalness: 0.45 };   // the part's default satin metal
  }
}

/** The colour of a body with no look of its own (the part's default appearance; DEFAULT_APPEARANCE in styles.ts). */
export const DEFAULT_BODY_COLOR = '#c3ccd8';
export function isHex(v: unknown): v is string { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); }
/** A library texture of a look, strictly checked; undefined when it is not one. */
export function sanitizeTexture(raw: unknown): SurfaceTexture | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if ((r.source !== 'polyhaven' && r.source !== 'file') || typeof r.id !== 'string' || !/^[a-z0-9_]{1,80}$/.test(r.id)) return undefined;
  const txt = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined);
  const scale = typeof r.scale === 'number' && isFinite(r.scale) ? Math.min(5000, Math.max(10, r.scale)) : undefined;
  const relief = typeof r.relief === 'number' && isFinite(r.relief) ? Math.min(1, Math.max(0, r.relief)) : undefined;
  return { source: r.source, id: r.id, ...(r.detile === true ? { detile: true } : {}), ...(scale !== undefined ? { scale } : {}), ...(relief !== undefined ? { relief } : {}), ...(txt(r.name) ? { name: txt(r.name)! } : {}), ...(txt(r.author) ? { author: txt(r.author)! } : {}) };
}

export const clampUnit = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined);

/** Roughness and metalness a look asks for: the PBR values when set, else its finish's, else null (the part's material stands). */
export function lookMaterial(l: BodyLookSpec | undefined): { roughness: number | null; metalness: number | null } {
  const f = l?.finish ? finishParams(l.finish) : null;
  return { roughness: clampUnit(l?.roughness) ?? f?.roughness ?? null, metalness: clampUnit(l?.metallic) ?? f?.metalness ?? null };
}
/** Whether a look changes the colour or the material at all (opacity is drawn separately). */
export const looksTinted = (l: BodyLookSpec | undefined): boolean => !!l && (l.color !== undefined || l.finish !== undefined || l.metallic !== undefined || l.roughness !== undefined);

/** The opacity a look draws with (1 when it sets none). */
export const lookOpacity = (l: BodyLookSpec | undefined): number => clampBodyOpacity(l?.opacity ?? 1);

/** Whether a look needs a material of its own: a texture or a clear coat (neither fits the one material with per-vertex tints). */
export const needsOwnMaterial = (l: BodyLookSpec | undefined): boolean => !!l && (l.texture !== undefined || (l.clearcoat !== undefined && l.clearcoat > 0));

/** The bodies that are drawn as meshes of their own: first those with a texture or clear coat (opaque, visible), then the transparent ones (see `transparentBodies`).
 *  Every other body stays in the shared mesh (rank 0). `keys` lists both groups in rank order, `own` says how many of them are the first group; `rank` is face -> 1-based index. */
export function separateBodies(spec: BodyViewSpec): { keys: string[]; own: number; rank: Map<string, number> } {
  const hid = new Set(spec.hidden);
  const mine = spec.bodies.filter((b) => !hid.has(b.key) && lookOpacity(spec.looks[b.key]) >= 1 && needsOwnMaterial(spec.looks[b.key]));
  const t = transparentBodies(spec);
  const keys = [...mine.map((b) => b.key), ...t.keys];
  const rank = new Map<string, number>();
  mine.forEach((b, i) => { for (const f of b.faces) rank.set(f, i + 1); });
  for (const [f, r] of t.rank) rank.set(f, r + mine.length);
  return { keys, own: mine.length, rank };
}

/** Faces that belong to a hidden body, and the edge keys with them. */
export function hiddenSets(spec: BodyViewSpec): { faces: Set<string>; edges: Set<string> } {
  const hid = new Set(spec.hidden);
  const faces = new Set<string>(), edges = new Set<string>();
  for (const b of spec.bodies) if (hid.has(b.key)) { for (const f of b.faces) faces.add(f); for (const e of b.edges ?? []) edges.add(e); }
  return { faces, edges };
}

/** The mesh and edges without the given faces and edge keys (a hidden body: nothing is rebuilt, the kernel body is untouched). */
export function withoutFaces<E extends { key?: string }>(mesh: BodyMesh, edges: E[], faces: ReadonlySet<string>, edgeKeys: ReadonlySet<string>): { mesh: BodyMesh; edges: E[] } {
  const keptEdges = edges.filter((e) => !(e.key && edgeKeys.has(e.key)));
  const hide = mesh.faceIds.map((n) => faces.has(n));
  if (!hide.some(Boolean)) return { mesh, edges: keptEdges };
  const tf = mesh.triFace, n = tf.length;
  let kept = 0;
  for (let t = 0; t < n; t++) if (!hide[tf[t]]) kept++;
  const positions = new Float32Array(kept * 9), normals = new Float32Array(kept * 9), triFace = new Int32Array(kept);
  // copied in runs of kept triangles (a face's triangles are mostly together), not one subarray per triangle
  let k = 0;
  for (let t = 0; t < n;) {
    if (hide[tf[t]]) { t++; continue; }
    let e = t + 1;
    while (e < n && !hide[tf[e]]) e++;
    positions.set(mesh.positions.subarray(t * 9, e * 9), k * 9);
    normals.set(mesh.normals.subarray(t * 9, e * 9), k * 9);
    triFace.set(tf.subarray(t, e), k);
    k += e - t; t = e;
  }
  return { mesh: { positions, normals, triFace, faceIds: mesh.faceIds }, edges: keptEdges };
}

/** The bodies drawn in the transparent pass (visible, opacity below 1), in a fixed order; the face -> 1-based index of that list.
 *  Faces of every other body are not in the map (rank 0: the opaque pass). */
export function transparentBodies(spec: BodyViewSpec): { keys: string[]; rank: Map<string, number> } {
  const hid = new Set(spec.hidden);
  const keys: string[] = [];
  const rank = new Map<string, number>();
  for (const b of spec.bodies) {
    if (hid.has(b.key) || lookOpacity(spec.looks[b.key]) >= 1) continue;
    keys.push(b.key);
    for (const f of b.faces) rank.set(f, keys.length);
  }
  return { keys, rank };
}

/** Indices of `centres` ordered farthest from the camera first: the order transparent bodies must be drawn in. Ties keep their order. */
export function backToFront(centres: ReadonlyArray<readonly [number, number, number]>, cam: readonly [number, number, number]): number[] {
  const d = centres.map((c) => (c[0] - cam[0]) ** 2 + (c[1] - cam[1]) ** 2 + (c[2] - cam[2]) ** 2);
  return centres.map((_, i) => i).sort((a, b) => d[b] - d[a] || a - b);
}

/** Which hit a click means: hits are sorted nearest first; a hit on a body below `threshold` opacity is skipped when anything lies behind
 *  it, but it is taken when it is the only hit (or every hit is that clear). Returns the index into `hits`, or -1 for none. */
export function pickThrough(hits: ReadonlyArray<{ opacity: number }>, threshold = PICK_OPACITY): number {
  if (!hits.length) return -1;
  const i = hits.findIndex((h) => h.opacity >= threshold);
  return i >= 0 ? i : 0;
}

/** The centre of the vertices of one contiguous triangle range of a position array (a transparent body's sort key). */
export function rangeCentre(positions: ArrayLike<number>, startVertex: number, vertexCount: number): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (let v = startVertex; v < startVertex + vertexCount; v++) { x += positions[v * 3]; y += positions[v * 3 + 1]; z += positions[v * 3 + 2]; }
  const n = Math.max(1, vertexCount);
  return [x / n, y / n, z / n];
}

/** The bounding sphere of one contiguous vertex range of a position array. A geometry that shares a big buffer through a draw range has to
 *  be given this: three.js would otherwise take the sphere of the whole buffer, and no body's draw could ever be culled on its own. */
export function rangeSphere(positions: ArrayLike<number>, startVertex: number, vertexCount: number): { centre: [number, number, number]; radius: number } {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let v = startVertex; v < startVertex + vertexCount; v++) for (let k = 0; k < 3; k++) { const p = positions[v * 3 + k]; if (p < lo[k]) lo[k] = p; if (p > hi[k]) hi[k] = p; }
  if (vertexCount <= 0) return { centre: [0, 0, 0], radius: 0 };
  const c: [number, number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  let r2 = 0;
  for (let v = startVertex; v < startVertex + vertexCount; v++) r2 = Math.max(r2, (positions[v * 3] - c[0]) ** 2 + (positions[v * 3 + 1] - c[1]) ** 2 + (positions[v * 3 + 2] - c[2]) ** 2);
  return { centre: c, radius: Math.sqrt(r2) };
}

/** Centroids (3 numbers per triangle) of the triangles of a vertex range of a non-indexed position array. */
export function triangleCentroids(positions: ArrayLike<number>, startVertex: number, vertexCount: number): Float32Array {
  const n = Math.floor(vertexCount / 3), out = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const b = (startVertex + t * 3) * 3 + k;
    out[t * 3 + k] = (positions[b] + positions[b + 3] + positions[b + 6]) / 3;
  }
  return out;
}

/** Fill `index` (3 entries per triangle, `base` + the triangle's own vertex numbers) with the triangles of `centroids` ordered farthest first, so that
 *  blending them without depth writes composes correctly even for a body that is not convex or that encloses another. The camera is a point
 *  (perspective) or, when `dir` is given, a direction the camera looks along (orthographic: the depth along it). A counting sort over 16-bit
 *  keys, linear in the triangle count; triangles closer together than the key step keep their order. */
export function sortTrianglesBackToFront(centroids: Float32Array, cam: readonly [number, number, number], dir: readonly [number, number, number] | null, base: number, index: Uint32Array): void {
  const n = centroids.length / 3;
  const key = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let t = 0; t < n; t++) {
    const x = centroids[t * 3] - cam[0], y = centroids[t * 3 + 1] - cam[1], z = centroids[t * 3 + 2] - cam[2];
    const d = dir ? x * dir[0] + y * dir[1] + z * dir[2] : Math.sqrt(x * x + y * y + z * z);
    key[t] = d;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  const B = 65536, scale = hi > lo ? (B - 1) / (hi - lo) : 0;
  const count = new Uint32Array(B + 1);
  const bucket = new Uint16Array(n);
  // farthest first: bucket 0 holds the largest keys
  for (let t = 0; t < n; t++) { const b = B - 1 - Math.round((key[t] - lo) * scale); bucket[t] = b; count[b + 1]++; }
  for (let b = 0; b < B; b++) count[b + 1] += count[b];
  for (let t = 0; t < n; t++) {
    const o = count[bucket[t]]++ * 3, v = base + t * 3;
    index[o] = v; index[o + 1] = v + 1; index[o + 2] = v + 2;
  }
}
