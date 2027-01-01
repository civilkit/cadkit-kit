// A kernel reply's body taken apart into faces and edges, each with its own numbers: what a live frame compares and sends to the card.
import type { FrameChange } from './types';

/** Names as the live buffers use them: a name that comes twice gets a number behind it (see SlotBuffer). */
export function uniqueNames(list: Array<string | undefined>, word: string): string[] {
  const seen = new Map<string, number>();
  return list.map((n0, i) => { const n = n0 ?? `${word}#${i}`, k = seen.get(n) ?? 0; seen.set(n, k + 1); return k ? `${n}\u0000${k}` : n; });
}

export interface ReplyBody {
  box: { min: number[]; max: number[] };
  faces: Array<{ id: string; planar?: boolean; normal?: number[]; kind?: string }>;
  edges: Array<{ key?: string; pts: number[][] | Num }>;
  mesh: { positions: Num; normals: Num; triFace: Num };
}
type Num = ArrayLike<number> | { data: ArrayLike<number> };
const num = (v: Num): ArrayLike<number> => ('data' in (v as object) ? (v as { data: ArrayLike<number> }).data : (v as ArrayLike<number>));

export interface FaceGeo { positions: Float32Array; normals: Float32Array }
export interface Shape { faces: Map<string, FaceGeo>; edges: Map<string, Float32Array> }

/** Take a reply body apart. The names are those the viewport uses (`face#N`, `edge#N` when the kernel gave none). */
export function shapeOf(body: ReplyBody): Shape {
  const tf = num(body.mesh.triFace), p = num(body.mesh.positions), n = num(body.mesh.normals);
  const nf = body.faces.length, count = new Int32Array(nf);
  for (let t = 0; t < tf.length; t++) count[tf[t]]++;
  const geo: FaceGeo[] = Array.from({ length: nf }, (_, f) => ({ positions: new Float32Array(count[f] * 9), normals: new Float32Array(count[f] * 9) }));
  const at = new Int32Array(nf);
  for (let t = 0; t < tf.length; t++) {
    const f = tf[t], k = at[f], g = geo[f];
    for (let j = 0; j < 9; j++) { g.positions[k + j] = p[t * 9 + j]; g.normals[k + j] = n[t * 9 + j]; }
    at[f] = k + 9;
  }
  const faces = new Map<string, FaceGeo>(), edges = new Map<string, Float32Array>();
  const fn = uniqueNames(body.faces.map((f) => f.id), 'face'), en = uniqueNames(body.edges.map((e) => e.key), 'edge');
  geo.forEach((g, i) => { if (count[i]) faces.set(fn[i], g); });
  body.edges.forEach((e, i) => { edges.set(en[i], segments(e.pts)); });
  return { faces, edges };
}

function segments(pts: number[][] | Num): Float32Array {
  const nested = Array.isArray(pts) && Array.isArray(pts[0]);
  const flat = nested ? (pts as number[][]).flat() : num(pts as Num);
  const n = Math.max(0, flat.length / 3 - 1), out = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) out[i * 6 + j] = flat[i * 3 + j];
  return out;
}

/** Whether two builds have the same faces and edges with the same number of triangles and points each, so points can be paired one to one. */
export function sameLayout(a: Shape, b: Shape): boolean {
  if (a.faces.size !== b.faces.size || a.edges.size !== b.edges.size) return false;
  for (const [n, f] of a.faces) if (b.faces.get(n)?.positions.length !== f.positions.length) return false;
  for (const [n, e] of a.edges) if (b.edges.get(n)?.length !== e.length) return false;
  return true;
}

const equal = (a: Float32Array, b: Float32Array): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

/** The names of the faces and edges that are not the same in both. */
export function moving(a: Shape, b: Shape): { faces: string[]; edges: string[] } {
  return {
    faces: [...a.faces].filter(([n, f]) => { const g = b.faces.get(n); return !g || !equal(f.positions, g.positions) || !equal(f.normals, g.normals); }).map(([n]) => n),
    edges: [...a.edges].filter(([n, e]) => { const g = b.edges.get(n); return !g || !equal(e, g); }).map(([n]) => n),
  };
}

/** The largest distance between `mid` and the point a fraction `t` of the way from `a` to `b`, over every corner and edge point. */
export function deviation(a: Shape, b: Shape, mid: Shape, t: number): number {
  let worst = 0;
  const scan = (p: Float32Array, q: Float32Array, m: Float32Array) => {
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] + (q[i] - p[i]) * t - m[i], y = p[i + 1] + (q[i + 1] - p[i + 1]) * t - m[i + 1], z = p[i + 2] + (q[i + 2] - p[i + 2]) * t - m[i + 2];
      const d = x * x + y * y + z * z;
      if (d > worst) worst = d;
    }
  };
  for (const [n, f] of a.faces) scan(f.positions, b.faces.get(n)!.positions, mid.faces.get(n)!.positions);
  for (const [n, e] of a.edges) scan(e, b.edges.get(n)!, mid.edges.get(n)!);
  return Math.sqrt(worst);
}

/** Everything needed to go from what is on screen (`from`) to `to`. */
export function difference(from: Shape, to: Shape): FrameChange {
  const c: FrameChange = { faces: [], edges: [] };
  for (const [name, f] of to.faces) { const o = from.faces.get(name); if (!o || o !== f && (!equal(o.positions, f.positions) || !equal(o.normals, f.normals))) c.faces.push({ name, ...f }); }
  for (const [name, e] of to.edges) { const o = from.edges.get(name); if (!o || o !== e && !equal(o, e)) c.edges.push({ name, segments: e }); }
  const faces = [...from.faces.keys()].filter((n) => !to.faces.has(n)), edges = [...from.edges.keys()].filter((n) => !to.edges.has(n));
  if (faces.length || edges.length) c.gone = { faces, edges };
  return c;
}
