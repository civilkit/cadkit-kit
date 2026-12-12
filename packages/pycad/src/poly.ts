// Solids with flat faces only (a convex hull of points, a faceted ball, a spike of grass): their corner points and faces, and the STEP text
// the kernel reads them from (an `importStep` feature). The kernel has no "solid through these points" feature; a STEP of planes and lines is exact.
import { cross, dot, norm3, Skip, type V3 } from './geom';

/** one closed solid: corner points and faces, each face the indices of its corners counter-clockwise seen from outside */
export interface Mesh { v: V3[]; f: number[][] }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** the convex hull of points: faces that lie in one plane are one face */
export function convexHull(points: V3[]): Mesh {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) { if (!Number.isFinite(p[i])) throw new Skip('a hull through a point that is not a finite number'); lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(size > 0)) throw new Skip('a hull through fewer than four different points');
  const eps = size * 1e-7;
  const P: V3[] = [];
  for (const p of points) if (!P.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < eps)) P.push([p[0], p[1], p[2]]);
  const n = P.length;
  if (n < 4) throw new Skip('a hull through fewer than four different points');
  if (n > 160) throw new Skip(`a hull through ${n} points (the most is 160)`);
  const faces = new Map<string, { on: number[]; nrm: V3 }>();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let nr = cross(sub(P[j], P[i]), sub(P[k], P[i]));
    const l = Math.hypot(nr[0], nr[1], nr[2]);
    if (l < eps * eps) continue;
    nr = [nr[0] / l, nr[1] / l, nr[2] / l];
    const d = dot(nr, P[i]);
    let pos = 0, neg = 0;
    const on: number[] = [];
    for (let m = 0; m < n && !(pos && neg); m++) {
      const s = dot(nr, P[m]) - d;
      if (s > eps) pos++; else if (s < -eps) neg++; else on.push(m);
    }
    if (pos && neg) continue;
    if (!pos && !neg) throw new Skip('a hull through points that all lie in one plane');
    const key = on.join(',');
    if (!faces.has(key)) faces.set(key, { on, nrm: pos ? [-nr[0], -nr[1], -nr[2]] : nr });
  }
  if (faces.size < 4) throw new Skip('a hull through points that all lie in one plane');
  const out: number[][] = [];
  for (const { on, nrm } of faces.values()) {
    // the corners of the face: the convex outline of its points in its own plane, counter-clockwise about the outward normal
    const r: V3 = Math.abs(nrm[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const ux = norm3(cross(r, nrm)), uy = cross(nrm, ux);
    const q = on.map((m) => ({ m, x: dot(ux, P[m]), y: dot(uy, P[m]) })).sort((a, b) => a.x - b.x || a.y - b.y);
    const turn = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower: typeof q = [], upper: typeof q = [];
    for (const p of q) { while (lower.length >= 2 && turn(lower[lower.length - 2], lower[lower.length - 1], p) <= eps * eps) lower.pop(); lower.push(p); }
    for (const p of [...q].reverse()) { while (upper.length >= 2 && turn(upper[upper.length - 2], upper[upper.length - 1], p) <= eps * eps) upper.pop(); upper.push(p); }
    const ring = [...lower.slice(0, -1), ...upper.slice(0, -1)].map((p) => p.m);
    if (ring.length >= 3) out.push(ring);
  }
  return compact({ v: P, f: out });
}

/** only the points the faces use */
function compact(m: Mesh): Mesh {
  const map = new Map<number, number>(), v: V3[] = [];
  const f = m.f.map((face) => face.map((i) => { let k = map.get(i); if (k === undefined) { k = v.length; map.set(i, k); v.push(m.v[i]); } return k; }));
  return { v, f };
}

/** a ball of diameter `d` standing on z = 0, drawn with `n` flat sides round and half as many up, stretched by (sx, sy, sz) about the origin */
export function facetBall(d: number, n: number, s: V3 = [1, 1, 1]): Mesh {
  const r = d / 2, m = Math.max(2, Math.round(n / 2));
  const v: V3[] = [[0, 0, 0]], f: number[][] = [];
  for (let i = 1; i < m; i++) { const ph = (Math.PI * i) / m, z = r - r * Math.cos(ph), q = r * Math.sin(ph); for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n; v.push([q * Math.cos(t), q * Math.sin(t), z]); } }
  v.push([0, 0, d]);
  const at = (i: number, k: number): number => 1 + (i - 1) * n + (k % n), top = v.length - 1;
  for (let k = 0; k < n; k++) f.push([0, at(1, k + 1), at(1, k)]);
  for (let i = 1; i < m - 1; i++) for (let k = 0; k < n; k++) f.push([at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)]);
  for (let k = 0; k < n; k++) f.push([at(m - 1, k), at(m - 1, k + 1), top]);
  return { v: v.map((p) => [p[0] * s[0], p[1] * s[1], p[2] * s[2]] as V3), f };
}

/** a full-turn revolved shape from a closed (r, z) loop (r >= 0), drawn with `n` flat sides round and stretched by (sx, sy, sz) */
export function facetRevolve(rz: Array<[number, number]>, n: number, s: V3 = [1, 1, 1]): Mesh | null {
  const pts: Array<[number, number]> = [];
  for (const [r, z] of rz) {
    const r0 = Math.max(0, r);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(r0 - prev[0], z - prev[1]) > 1e-6) pts.push([r0, z]);
  }
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6) pts.pop();
  if (pts.length < 3) return null;
  const v: V3[] = [], f: number[][] = [];
  const ringStart: number[] = [];
  const isPole: boolean[] = [];
  for (const [r, z] of pts) {
    ringStart.push(v.length);
    if (r <= 1e-6) {
      isPole.push(true);
      v.push([0, 0, z * s[2]]);
    } else {
      isPole.push(false);
      for (let k = 0; k < n; k++) {
        const t = (2 * Math.PI * k) / n;
        v.push([r * Math.cos(t) * s[0], r * Math.sin(t) * s[1], z * s[2]]);
      }
    }
  }
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    if (isPole[i] && isPole[j]) continue;
    const si = ringStart[i], sj = ringStart[j];
    if (isPole[i]) {
      for (let k = 0; k < n; k++) f.push([si, sj + ((k + 1) % n), sj + k]);
    } else if (isPole[j]) {
      for (let k = 0; k < n; k++) f.push([si + k, si + ((k + 1) % n), sj]);
    } else {
      for (let k = 0; k < n; k++) f.push([si + k, si + ((k + 1) % n), sj + ((k + 1) % n), sj + k]);
    }
  }
  if (!f.length) return null;
  const mesh: Mesh = { v, f };
  const vol = meshVolume(mesh);
  if (Math.abs(vol) < 1e-9) return null;
  if (vol < 0) for (const face of mesh.f) face.reverse();
  return mesh;
}

/** a cone or its frustum with `n` flat sides: diameter `d` at z = 0 and `d2` at z = `h` (0: a point) */
export function facetCone(d: number, h: number, d2: number, n: number): Mesh {
  const ring = (r: number, z: number): V3[] => Array.from({ length: n }, (_, k) => { const t = (2 * Math.PI * k) / n; return [r * Math.cos(t), r * Math.sin(t), z] as V3; });
  const v: V3[] = [...ring(d / 2, 0)], f: number[][] = [Array.from({ length: n }, (_, k) => n - 1 - k)];
  if (d2 > 1e-12) {
    v.push(...ring(d2 / 2, h));
    for (let k = 0; k < n; k++) f.push([k, (k + 1) % n, n + ((k + 1) % n), n + k]);
    f.push(Array.from({ length: n }, (_, k) => n + k));
  } else {
    v.push([0, 0, h]);
    for (let k = 0; k < n; k++) f.push([k, (k + 1) % n, n]);
  }
  return { v, f };
}

/** a thin spike with three sides from `root` to `tip`, `w` wide at its middle (a blade of grass as a solid) */
export function spike(root: V3, tip: V3, w: number, side: V3): Mesh {
  const ax = sub(tip, root), len = Math.hypot(ax[0], ax[1], ax[2]);
  if (!(len > 1e-9) || !(w > 0)) throw new Skip('a blade of no length or no width');
  const z = norm3(ax);
  let x = sub(side, [z[0] * dot(side, z), z[1] * dot(side, z), z[2] * dot(side, z)]);
  if (Math.hypot(x[0], x[1], x[2]) < 1e-9) x = cross(z, Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  x = norm3(x);
  const y = cross(z, x), mid: V3 = [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2, (root[2] + tip[2]) / 2], r = w / 2;
  const ring: V3[] = [0, 1, 2].map((k) => { const t = (2 * Math.PI * k) / 3, c = r * Math.cos(t), s = r * Math.sin(t) * 0.35; return [mid[0] + x[0] * c + y[0] * s, mid[1] + x[1] * c + y[1] * s, mid[2] + x[2] * c + y[2] * s] as V3; });
  return { v: [root, ...ring, tip], f: [[0, 2, 1], [0, 3, 2], [0, 1, 3], [1, 2, 4], [2, 3, 4], [3, 1, 4]] };
}

/** the volume a mesh encloses (above 0 when its faces are counter-clockwise seen from outside) */
export function meshVolume(m: Mesh): number {
  let vol = 0;
  for (const face of m.f) for (let k = 1; k + 1 < face.length; k++) { const a = m.v[face[0]], b = m.v[face[k]], c = m.v[face[k + 1]]; vol += dot(a, cross(b, c)) / 6; }
  return vol;
}

const real = (x: number): string => { const s = (Math.abs(x) < 5e-8 ? 0 : x).toFixed(7).replace(/0+$/, ''); return s; };

/** the STEP text of closed solids with flat faces (millimetres), one MANIFOLD_SOLID_BREP each */
export function stepOf(solids: Array<{ name: string; mesh: Mesh }>): string {
  const L: string[] = [];
  let id = 0;
  const E = (text: string): number => { id += 1; L.push(`#${id}=${text};`); return id; };
  const dir = (d: V3): number => E(`DIRECTION('',(${real(d[0])},${real(d[1])},${real(d[2])}))`);
  const breps: number[] = [];
  for (const { name, mesh } of solids) {
    const cp = mesh.v.map((p) => E(`CARTESIAN_POINT('',(${real(p[0])},${real(p[1])},${real(p[2])}))`));
    const vp = cp.map((c) => E(`VERTEX_POINT('',#${c})`));
    const edges = new Map<string, number>();
    const edge = (a: number, b: number): string => {
      const key = a < b ? `${a},${b}` : `${b},${a}`, fwd = a < b;
      let e = edges.get(key);
      if (e === undefined) {
        const p = mesh.v[Math.min(a, b)], q = mesh.v[Math.max(a, b)], d = sub(q, p), l = Math.hypot(d[0], d[1], d[2]);
        const vec = E(`VECTOR('',#${dir([d[0] / l, d[1] / l, d[2] / l])},1.)`);
        const line = E(`LINE('',#${cp[Math.min(a, b)]},#${vec})`);
        e = E(`EDGE_CURVE('',#${vp[Math.min(a, b)]},#${vp[Math.max(a, b)]},#${line},.T.)`);
        edges.set(key, e);
      }
      return `#${E(`ORIENTED_EDGE('',*,*,#${e},${fwd ? '.T.' : '.F.'})`)}`;
    };
    const faces: number[] = [];
    for (const face of mesh.f) {
      // the plane of the face: its normal by Newell's sum (the corners run counter-clockwise seen from outside)
      const nr: V3 = [0, 0, 0];
      for (let k = 0; k < face.length; k++) { const a = mesh.v[face[k]], b = mesh.v[face[(k + 1) % face.length]]; nr[0] += (a[1] - b[1]) * (a[2] + b[2]); nr[1] += (a[2] - b[2]) * (a[0] + b[0]); nr[2] += (a[0] - b[0]) * (a[1] + b[1]); }
      const z = norm3(nr), e0 = sub(mesh.v[face[1]], mesh.v[face[0]]);
      const x = norm3(sub(e0, [z[0] * dot(e0, z), z[1] * dot(e0, z), z[2] * dot(e0, z)]));
      const loop = E(`EDGE_LOOP('',(${face.map((a, k) => edge(a, face[(k + 1) % face.length])).join(',')}))`);
      const bound = E(`FACE_OUTER_BOUND('',#${loop},.T.)`);
      const plane = E(`PLANE('',#${E(`AXIS2_PLACEMENT_3D('',#${cp[face[0]]},#${dir(z)},#${dir(x)})`)})`);
      faces.push(E(`ADVANCED_FACE('',(#${bound}),#${plane},.T.)`));
    }
    const shell = E(`CLOSED_SHELL('',(${faces.map((f) => `#${f}`).join(',')}))`);
    breps.push(E(`MANIFOLD_SOLID_BREP('${name.replace(/[^A-Za-z0-9 _-]/g, '_')}',#${shell})`));
  }
  return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('','',(''),(''),'','','');", "FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));", 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}

// ---- noise: a smooth field from -1 to 1 --------------------------------------------------------------------------------------------------
const hash3 = (x: number, y: number, z: number, seed: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
};
const GRAD: V3[] = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];
/** gradient noise on a unit grid, the same for the same seed; from -1 to 1, 0 at the grid points */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), fx = x - x0, fy = y - y0, fz = z - z0;
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (i: number, j: number, k: number): number => { const q = GRAD[hash3(x0 + i, y0 + j, z0 + k, seed) % 12]; return q[0] * (fx - i) + q[1] * (fy - j) + q[2] * (fz - k); };
  const u = fade(fx), v = fade(fy), w = fade(fz), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  const val = mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w);
  return Math.max(-1, Math.min(1, val * 1.1));
}

// ---- an outline moved in or out ------------------------------------------------------------------------------------------------------------
/** the closed polygon `pts` with each side moved out by its own distance (in when below 0): the corners are where the moved sides meet */
export function offsetPolygon(pts: Array<[number, number]>, dist: number | number[]): Array<[number, number]> {
  const n = pts.length;
  if (n < 3) throw new Skip('an outline of fewer than three points cannot be offset');
  let area = 0;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sgn = area >= 0 ? 1 : -1;
  // side i runs from point i to point i + 1; its outward normal
  const side = pts.map((p, i) => { const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return { nx: (sgn * dy) / l, ny: (-sgn * dx) / l, d: Array.isArray(dist) ? dist[i] : dist }; });
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = side[(i + n - 1) % n], b = side[i], p = pts[i];
    // the point x with (x - p).na = da and (x - p).nb = db
    const det = a.nx * b.ny - a.ny * b.nx;
    if (Math.abs(det) < 1e-9) { const d = (a.d + b.d) / 2; out.push([p[0] + b.nx * d, p[1] + b.ny * d]); continue; }
    out.push([p[0] + (a.d * b.ny - b.d * a.ny) / det, p[1] + (a.nx * b.d - b.nx * a.d) / det]);
  }
  return out;
}
