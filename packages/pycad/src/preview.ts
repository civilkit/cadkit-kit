// A rough triangle picture of a Python CAD program, made from the shapes the importer reads and without the kernel: what the app shows in the
// first seconds while the kernel builds the exact solids. One mesh per part (positions in the part's own frame, with its placement), one run of
// triangles per body with its feature id, colour and source line.
//
// What it draws: boxes and other extrudes (with a taper, a tube with its bore), cylinders, spheres, cones and other revolves, wires along their
// paths, lofts through their sections. What it leaves out: cuts, holes, pockets, bevels and intersections (a body is drawn whole, as it is before
// them), and bend, displace and noise (the importer does not make those either). Round outlines are polygons whose number of sides follows the
// size of the shape in the scene; a loft through polygons (stations inside facets(n)) keeps the polygons as given.
import { solidFrame, type Solid } from './builder';
import { bsplineAt, compose, cross, Frame, pathCurve, pathFrames, type Loop, type V3 } from './geom';

export interface PreviewBody {
  /** the feature id of the body in the exact part (its faces there start with `id.`) */
  id: string;
  name: string;
  /** the line of the program (from 1) that made the shape */
  line?: number;
  /** #rrggbb, when the program gave a material or a colour */
  color?: string;
  finish?: string;
  /** its triangles: `count` of them from triangle `first` of the part's `indices` */
  first: number; count: number;
}
export interface PreviewPlace { o: number[]; x: number[]; y: number[]; z: number[] }
export interface PreviewPart {
  /** the part's name in the assembly ('' for a program that is one part) */
  label: string;
  /** the id of the part's component in the assembly (undefined for a program that is one part) */
  id?: string;
  /** the line of the program (from 1) that made the part's group */
  line?: number;
  /** where the part sits in the world: a point p of the mesh is at o + x p[0] + y p[1] + z p[2] */
  place: PreviewPlace;
  positions: Float32Array;
  /** one per vertex: smooth along round sides, apart at corners and rims */
  normals: Float32Array;
  indices: Uint32Array;
  bodies: PreviewBody[];
  /** the box of the part in the world */
  box: { min: number[]; max: number[] };
}
export interface PyCadPreview {
  parts: PreviewPart[];
  triangles: number;
  bodies: number;
  box: { min: number[]; max: number[] };
  /** the size of the chord error allowed on a round outline, as a fraction of the diagonal of the scene (it doubles until the triangles fit the budget) */
  tolerance: number;
  /** what the picture does not show */
  notes: string[];
}

/** most triangles a preview holds before its round outlines are made coarser */
export const PREVIEW_BUDGET = 300_000;
const IDENT: PreviewPlace = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

type P2 = [number, number];
type NF = { o: V3; x: V3; y: V3; z: V3 };
const nf = (f: Frame): NF => ({ o: [f.o[0].v, f.o[1].v, f.o[2].v], x: f.x, y: f.y, z: f.z });
const at3 = (f: NF, a: number, b: number, c: number): V3 => [f.o[0] + f.x[0] * a + f.y[0] * b + f.z[0] * c, f.o[1] + f.x[1] * a + f.y[1] * b + f.z[1] * c, f.o[2] + f.x[2] * a + f.y[2] * b + f.z[2] * c];

/** how coarse: `tol` is the chord error allowed (in model units), `min` the fewest sides of a round outline */
interface Quality { tol: number; min: number }
const sides = (r: number, q: Quality, max = 48): number => {
  if (!(r > 0)) return q.min;
  const n = q.tol >= r ? q.min : Math.ceil(Math.PI / Math.acos(1 - q.tol / r));
  return Math.min(max, Math.max(q.min, n + (n & 1)));
};

// ---- outlines -----------------------------------------------------------------------------------------------------------------------------
interface Outline { pts: P2[]; /** a corner: the side walls are not shaded smoothly across it */ sharp: boolean[] }
const unit2 = (x: number, y: number): P2 => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** a loop as a closed polygon (the first point is not repeated), with its corners marked */
function outlineOf(loop: Loop, q: Quality): Outline {
  const pts: P2[] = [], sharp: boolean[] = [];
  let tin: P2 | null = null, tFirst: P2 | null = null;
  for (const e of loop.ents) {
    let piece: P2[] = [], t0: P2, t1: P2;
    if (e.t === 'circle') { const r = e.r.v, n = sides(r, q); for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n; pts.push([e.c[0].v + r * Math.cos(t), e.c[1].v + r * Math.sin(t)]); sharp.push(false); } continue; }
    if (e.t === 'ellipse') { const n = sides(Math.max(e.a.v, e.b.v), q); for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n; pts.push([e.c[0].v + e.a.v * Math.cos(t), e.c[1].v + e.b.v * Math.sin(t)]); sharp.push(false); } continue; }
    if (e.t === 'line') { piece = [[e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]]; t0 = t1 = unit2(piece[1][0] - piece[0][0], piece[1][1] - piece[0][1]); }
    else if (e.t === 'arc') {
      const c: P2 = [e.c[0].v, e.c[1].v], r = Math.hypot(e.a[0].v - c[0], e.a[1].v - c[1]);
      const a0 = Math.atan2(e.a[1].v - c[1], e.a[0].v - c[0]);
      let a1 = Math.atan2(e.b[1].v - c[1], e.b[0].v - c[0]);
      if (a1 <= a0 + 1e-12) a1 += 2 * Math.PI;
      const n = Math.max(1, Math.ceil((sides(r, q) * (a1 - a0)) / (2 * Math.PI)));
      for (let k = 0; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; piece.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); }
      t0 = [-Math.sin(a0), Math.cos(a0)]; t1 = [-Math.sin(a1), Math.cos(a1)];
    } else {
      if (e.cv && e.knots) {
        const cv = e.cv.map((p) => [p[0].v, p[1].v]), L = e.knots[e.knots.length - 1], n = 6 * e.pts.length;
        for (let k = 0; k <= n; k++) { const p = bsplineAt(cv, e.knots, 3, Math.min((L * k) / n, L * (1 - 1e-12))); piece.push([p[0], p[1]]); }
      } else for (const p of e.pts) piece.push([p[0].v, p[1].v]);
      if (e.closed) { for (const p of piece) { pts.push(p); sharp.push(false); } continue; }   // a whole loop on its own
      if (piece.length < 2) continue;
      const m = piece.length;
      t0 = unit2(piece[1][0] - piece[0][0], piece[1][1] - piece[0][1]); t1 = unit2(piece[m - 1][0] - piece[m - 2][0], piece[m - 1][1] - piece[m - 2][1]);
    }
    // an arc is kept counter-clockwise whichever way the outline goes through it: turn the piece to follow on from the last point
    if (pts.length && piece.length > 1) {
      const c = pts[pts.length - 1], a = piece[0], b = piece[piece.length - 1];
      if (Math.hypot(b[0] - c[0], b[1] - c[1]) < Math.hypot(a[0] - c[0], a[1] - c[1])) { piece.reverse(); [t0, t1] = [[-t1[0], -t1[1]], [-t0[0], -t0[1]]]; }
    }
    const corner = (a: P2 | null, b: P2): boolean => !!a && a[0] * b[0] + a[1] * b[1] < 0.9;   // more than some 25 degrees between the two directions
    piece.forEach((p, k) => {
      const l = pts[pts.length - 1];
      if (l && Math.hypot(p[0] - l[0], p[1] - l[1]) < 1e-9) { if (k === 0) sharp[sharp.length - 1] = corner(tin, t0); return; }
      pts.push(p); sharp.push(k === 0 ? corner(tin, t0) : false);
    });
    tFirst ??= t0; tin = t1;
  }
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) { pts.pop(); sharp.pop(); }
  if (tin && tFirst && pts.length) sharp[0] = tin[0] * tFirst[0] + tin[1] * tFirst[1] < 0.9;
  return { pts, sharp };
}

/** `n` points of an outline at even angles about its middle, starting along the outline's own x: the same count and start for every section of a loft */
function evenRing(poly: P2[], n: number): P2[] {
  const c = [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  return Array.from({ length: n }, (_, k) => {
    const t = (2 * Math.PI * k) / n, d = [Math.cos(t), Math.sin(t)];
    let best = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], w = poly[(i + 1) % poly.length], e = [w[0] - p[0], w[1] - p[1]], den = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(den) < 1e-14) continue;
      const g = [p[0] - c[0], p[1] - c[1]], s = (g[0] * e[1] - g[1] * e[0]) / den, u = (g[0] * d[1] - g[1] * d[0]) / den;
      if (s > best && u >= -1e-9 && u <= 1 + 1e-9) best = s;
    }
    return [c[0] + d[0] * best, c[1] + d[1] * best] as P2;
  });
}

/** the triangles of a flat polygon, as indices into it (a fan when it bulges out everywhere, ears cut off otherwise) */
function triangulate(poly: P2[]): number[] {
  const n = poly.length, out: number[] = [];
  if (n < 3) return out;
  let area = 0;
  for (let i = 0; i < n; i++) { const p = poly[i], w = poly[(i + 1) % n]; area += p[0] * w[1] - w[0] * p[1]; }
  const sg = area >= 0 ? 1 : -1;
  const turn = (a: P2, b: P2, c: P2): number => sg * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  let convex = true;
  for (let i = 0; i < n && convex; i++) if (turn(poly[i], poly[(i + 1) % n], poly[(i + 2) % n]) < -1e-12) convex = false;
  if (convex) { for (let i = 1; i + 1 < n; i++) out.push(0, i, i + 1); return out; }
  const idx = Array.from({ length: n }, (_, i) => i);
  let guard = 0;
  while (idx.length > 3 && guard++ < 4 * n) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length], a = poly[ia], b = poly[ib], c = poly[ic];
      if (turn(a, b, c) <= 1e-14) continue;
      let inside = false;
      for (const j of idx) { if (j === ia || j === ib || j === ic) continue; const p = poly[j]; if (turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0) { inside = true; break; } }
      if (inside) continue;
      out.push(ia, ib, ic); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) break;
  }
  for (let i = 1; i + 1 < idx.length; i++) out.push(idx[0], idx[i], idx[i + 1]);   // what is left (a triangle, or a polygon no ear was found on)
  return out;
}

// ---- the mesh of one part ---------------------------------------------------------------------------------------------------------------
/** a ring of vertices; `gap[k]`: no wall between entry k and the next (they are one corner point, twice, so the walls each side are shaded apart) */
interface Ring { ids: number[]; gap: boolean[] }
class Mesh {
  pos: number[] = [];
  idx: number[] = [];
  v(p: V3): number { this.pos.push(p[0], p[1], p[2]); return this.pos.length / 3 - 1; }
  private same(a: number, b: number): boolean { const p = this.pos; return a === b || (Math.abs(p[a * 3] - p[b * 3]) < 1e-12 && Math.abs(p[a * 3 + 1] - p[b * 3 + 1]) < 1e-12 && Math.abs(p[a * 3 + 2] - p[b * 3 + 2]) < 1e-12); }
  tri(a: number, b: number, c: number): void { if (this.same(a, b) || this.same(b, c) || this.same(a, c)) return; this.idx.push(a, b, c); }
  ring(pts: V3[], sharp?: boolean[]): Ring {
    const ids: number[] = [], gap: boolean[] = [];
    pts.forEach((p, i) => { ids.push(this.v(p)); gap.push(false); if (sharp?.[i]) { gap[gap.length - 1] = true; ids.push(this.v(p)); gap.push(false); } });
    return { ids, gap };
  }
  /** the wall between two rings of the same make (round the loop, or open from the first entry to the last) */
  strip(a: Ring, b: Ring, closed = true, flip = false): void {
    const n = a.ids.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      if (a.gap[i]) continue;
      const j = (i + 1) % n;
      if (flip) { this.tri(a.ids[i], b.ids[j], a.ids[j]); this.tri(a.ids[i], b.ids[i], b.ids[j]); }
      else { this.tri(a.ids[i], a.ids[j], b.ids[j]); this.tri(a.ids[i], b.ids[j], b.ids[i]); }
    }
  }
  /** a flat end: its own vertices, so the rim is a crease; `up`: wound as the outline is */
  cap(pts: V3[], poly: P2[], up: boolean): void {
    const ids = pts.map((p) => this.v(p)), t = triangulate(poly);
    for (let i = 0; i < t.length; i += 3) { if (up) this.tri(ids[t[i]], ids[t[i + 1]], ids[t[i + 2]]); else this.tri(ids[t[i]], ids[t[i + 2]], ids[t[i + 1]]); }
  }
}

/** the triangles of one shape placed by `F` (cuts, holes and bevels on it are not followed) */
function meshShape(s: Solid, F: Frame, m: Mesh, q: Quality): void {
  const f = nf(F);
  if (s.kind === 'sphere') {
    const r = s.d.v / 2, n = Math.max(8, 4 * Math.ceil(sides(r, q) / 4)), nr = n >> 1;   // a multiple of four round and a ring on the equator: the ball reaches its full size along each axis
    const rings: Ring[] = [];
    for (let i = 0; i <= nr; i++) {
      const ph = (Math.PI * i) / nr - Math.PI / 2;
      if (i === 0 || i === nr) { const id = m.v(at3(f, 0, 0, r + r * Math.sin(ph))); rings.push({ ids: Array(n).fill(id), gap: Array(n).fill(false) }); continue; }
      rings.push(m.ring(Array.from({ length: n }, (_, k) => { const t = (2 * Math.PI * k) / n; return at3(f, r * Math.cos(ph) * Math.cos(t), r * Math.cos(ph) * Math.sin(t), r + r * Math.sin(ph)); })));
    }
    for (let i = 0; i < nr; i++) m.strip(rings[i], rings[i + 1]);
    return;
  }
  if (s.kind === 'extrude') {
    const lp = s.profile.loops[0];
    if (!lp || !(Math.abs(s.h.v) > 1e-12)) return;
    const o = outlineOf(lp, q), z0 = s.both ? -s.h.v / 2 : 0, z1 = s.both ? s.h.v / 2 : s.h.v;
    if (o.pts.length < 3) return;
    // a taper: the far end is the outline drawn in (or out) about its middle by the depth times the tangent of the angle
    let top = o.pts;
    if (s.taper?.v) {
      const c: P2 = [o.pts.reduce((a, p) => a + p[0], 0) / o.pts.length, o.pts.reduce((a, p) => a + p[1], 0) / o.pts.length];
      const rm = o.pts.reduce((a, p) => a + Math.hypot(p[0] - c[0], p[1] - c[1]), 0) / o.pts.length;
      const k = Math.max(0.02, 1 - (Math.abs(s.h.v) * Math.tan((s.taper.v * Math.PI) / 180)) / (rm || 1));
      top = o.pts.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k] as P2);
    }
    const a3 = o.pts.map(([x, y]) => at3(f, x, y, z0)), b3 = top.map(([x, y]) => at3(f, x, y, z1));
    m.strip(m.ring(a3, o.sharp), m.ring(b3, o.sharp));
    const bore = s.profile.loops.length === 2 && lp.kind === 'circle' && s.profile.loops[1].kind === 'circle' ? s.profile.loops[1].ents[0] : null;
    if (bore && bore.t === 'circle' && !s.taper?.v) {
      // a tube: the wall of the bore, and each end as the band between the two circles
      const n = o.pts.length, r = bore.r.v;
      const inner = (z: number): V3[] => Array.from({ length: n }, (_, k) => { const t = (2 * Math.PI * k) / n; return at3(f, bore.c[0].v + r * Math.cos(t), bore.c[1].v + r * Math.sin(t), z); });
      m.strip(m.ring(inner(z0)), m.ring(inner(z1)), true, true);
      m.strip(m.ring(a3), m.ring(inner(z0)), true, true);
      m.strip(m.ring(b3), m.ring(inner(z1)));
      return;
    }
    m.cap(a3, o.pts, false); m.cap(b3, top, true);
    return;
  }
  if (s.kind === 'revolve') {
    const lp = s.profile.loops[0];
    if (!lp) return;
    const o = outlineOf(lp, q);
    if (o.pts.length < 3) return;
    const full = Math.abs(s.angle.v - 360) < 1e-9, ang = (s.angle.v * Math.PI) / 180;
    const n = Math.max(full ? 3 : 1, Math.ceil((sides(Math.max(...o.pts.map((p) => Math.abs(p[0]))), q) * Math.abs(ang)) / (2 * Math.PI)));
    const at = (k: number): V3[] => { const t = (ang * k) / n; return o.pts.map(([r, z]) => at3(f, r * Math.cos(t), r * Math.sin(t), z)); };
    const rings: Ring[] = [];
    for (let k = 0; k < (full ? n : n + 1); k++) rings.push(m.ring(at(k), o.sharp));
    for (let k = 0; k < n; k++) m.strip(rings[k], rings[(k + 1) % rings.length]);
    if (!full) { m.cap(at(0), o.pts, false); m.cap(at(n), o.pts, true); }
    return;
  }
  if (s.kind === 'wire') {
    const P = (s.path ?? []).map(([x, y, z]) => at3(f, x, y, z));
    if (P.length < 2 || !(s.d.v > 0)) return;
    const r = s.d.v / 2, n = sides(r, q, 24);
    const curve = pathCurve(P, !!s.straight);
    let us: number[];
    if (s.straight || P.length === 2) {
      // straight pieces: a ring at every point of the path
      const d = [0];
      for (let i = 1; i < P.length; i++) d.push(d[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
      us = d.map((x) => x / d[d.length - 1]);
    } else { const k = (n >= 16 ? 6 : n >= 8 ? 4 : 3) * (P.length - 1); us = Array.from({ length: k + 1 }, (_, i) => i / k); }
    const fr = pathFrames(curve, us);
    const ring3 = (g: { o: V3; x: V3; z: V3 }): V3[] => { const y = cross(g.z, g.x); return Array.from({ length: n }, (_, k) => { const t = (2 * Math.PI * k) / n, c = r * Math.cos(t), sn = r * Math.sin(t); return [g.o[0] + g.x[0] * c + y[0] * sn, g.o[1] + g.x[1] * c + y[1] * sn, g.o[2] + g.x[2] * c + y[2] * sn] as V3; }); };
    const circle = Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n), Math.sin((2 * Math.PI * k) / n)] as P2);
    const pts = fr.map(ring3), rings = pts.map((p) => m.ring(p));
    for (let i = 0; i + 1 < rings.length; i++) m.strip(rings[i], rings[i + 1]);
    m.cap(pts[0], circle, false); m.cap(pts[pts.length - 1], circle, true);
    return;
  }
  // a loft: a ring of matching points on every section
  const secs = s.sections ?? [];
  if (secs.length < 2) return;
  const outs = secs.map((sec) => (sec.point || !sec.profile.loops[0] ? null : outlineOf(sec.profile.loops[0], q)));
  const frames = secs.map((sec) => nf(compose(F, solidFrame(sec))));
  const made = outs.filter((x): x is Outline => !!x);
  if (!made.length) return;
  // sections that are all polygons of the same number of straight sides are joined corner to corner, as given (stations inside facets(n), rectangles)
  const asGiven = made.every((x) => x.pts.length === made[0].pts.length) && secs.every((sec) => sec.point || !!sec.profile.loops[0]?.ents.every((e) => e.t === 'line'));
  const rmax = Math.max(...made.map((x) => { const c = [x.pts.reduce((a, p) => a + p[0], 0) / x.pts.length, x.pts.reduce((a, p) => a + p[1], 0) / x.pts.length]; return Math.max(...x.pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))); }));
  const n = asGiven ? made[0].pts.length : sides(rmax, q, 32);
  const sharp = asGiven ? made[0].sharp.map((_, i) => made.some((x) => x.sharp[i])) : undefined;
  const polys: Array<P2[] | null> = outs.map((x) => (x ? (asGiven ? x.pts : evenRing(x.pts, n)) : null));
  const pts3: V3[][] = polys.map((p, i) => (p ? p.map(([x, y]) => at3(frames[i], x, y, 0)) : [[...frames[i].o] as V3]));
  // between the sections a smooth loft is followed by a curve through them (one or two rings more per span); polygons are joined straight
  const K = asGiven ? 1 : n >= 20 ? 3 : n >= 10 ? 2 : 1;
  const ringOf = (p: V3[]): Ring => (p.length === 1 ? ((id) => ({ ids: Array(n).fill(id), gap: Array(n).fill(false) }))(m.v(p[0])) : m.ring(p, sharp));
  const full = (p: V3[]): V3[] => (p.length === 1 ? Array.from({ length: n }, () => p[0]) : p);
  let prev = ringOf(pts3[0]);
  for (let i = 0; i + 1 < pts3.length; i++) {
    const p0 = full(pts3[Math.max(i - 1, 0)]), p1 = full(pts3[i]), p2 = full(pts3[i + 1]), p3 = full(pts3[Math.min(i + 2, pts3.length - 1)]);
    for (let k = 1; k < K; k++) {
      const t = k / K, t2 = t * t, t3 = t2 * t;
      const next = m.ring(p1.map((_, j) => [0, 1, 2].map((c) => 0.5 * (2 * p1[j][c] + (p2[j][c] - p0[j][c]) * t + (2 * p0[j][c] - 5 * p1[j][c] + 4 * p2[j][c] - p3[j][c]) * t2 + (3 * p1[j][c] - p0[j][c] - 3 * p2[j][c] + p3[j][c]) * t3)) as V3), sharp);
      m.strip(prev, next); prev = next;
    }
    const next = ringOf(pts3[i + 1]);
    m.strip(prev, next); prev = next;
  }
  if (polys[0]) m.cap(pts3[0], polys[0], false);
  const last = polys.length - 1;
  if (polys[last]) m.cap(pts3[last], polys[last]!, true);
}

/** the triangles from index `from` on face outwards: a closed skin wound inside out has a volume below 0 and is turned over */
function faceOut(m: Mesh, from: number): void {
  const p = m.pos, ix = m.idx;
  if (ix.length === from) return;
  // measured from a point of the shape itself, so a shape far from the origin does not lose the sign in rounding
  const o = ix[from] * 3, ox = p[o], oy = p[o + 1], oz = p[o + 2];
  let vol = 0;
  for (let i = from; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    const ax = p[a] - ox, ay = p[a + 1] - oy, az = p[a + 2] - oz, bx = p[b] - ox, by = p[b + 1] - oy, bz = p[b + 2] - oz, cx = p[c] - ox, cy = p[c + 1] - oy, cz = p[c + 2] - oz;
    vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  if (vol < 0) for (let i = from; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
}

function vertexNormals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const nr = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;   // as long as twice the triangle's area: a large triangle counts for more
    for (const k of [a, b, c]) { nr[k] += nx; nr[k + 1] += ny; nr[k + 2] += nz; }
  }
  for (let i = 0; i < nr.length; i += 3) { const l = Math.hypot(nr[i], nr[i + 1], nr[i + 2]) || 1; nr[i] /= l; nr[i + 1] /= l; nr[i + 2] /= l; }
  return nr;
}

export type Emitted = { s: Solid; label: string };

/** The picture of the shapes an import built (`shapes`: what the importer's `shape` option was told, in order), placed by the parts of `part`. */
export function previewOf(part: Record<string, unknown>, shapes: Emitted[], lines: Record<string, number> = {}, budget = PREVIEW_BUDGET, /** the chord error to start from, as a fraction of the diagonal of the scene */ tolerance = 1 / 5000): PyCadPreview {
  const comps = new Map<string, { id: string; place: PreviewPlace }>();
  for (const c of ((part.features as Array<{ type: string; id: string; name: string; place?: PreviewPlace }> | undefined) ?? [])) if (c.type === 'insertPart' && c.place) comps.set(c.name, { id: c.id, place: c.place });
  const asm = (part as { kind?: string }).kind === 'assembly';
  // the shapes of each part, in the order of the parts; a part of an assembly that was not built has no component and is left out
  const byPart = new Map<string, Emitted[]>();
  for (const e of shapes) { if (asm && !comps.has(e.label)) continue; (byPart.get(e.label) ?? byPart.set(e.label, []).get(e.label)!).push(e); }
  const placeOf = (label: string): PreviewPlace => comps.get(label)?.place ?? IDENT;
  const world = (pl: PreviewPlace, p: ArrayLike<number>, i = 0): V3 => [0, 1, 2].map((k) => pl.o[k] + pl.x[k] * p[i] + pl.y[k] * p[i + 1] + pl.z[k] * p[i + 2]) as V3;
  // the size of the scene, from the boxes the builder worked out for the bodies
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const [label, list] of byPart) for (const { s } of list) {
    if (!s.bb || !s.bb[0].every(Number.isFinite) || !s.bb[1].every(Number.isFinite)) continue;
    const pl = placeOf(label);
    for (let k = 0; k < 8; k++) { const w = world(pl, [k & 1 ? s.bb[1][0] : s.bb[0][0], k & 2 ? s.bb[1][1] : s.bb[0][1], k & 4 ? s.bb[1][2] : s.bb[0][2]]); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], w[i]); hi[i] = Math.max(hi[i], w[i]); } }
  }
  const diag = Number.isFinite(lo[0]) ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1 : 1;
  const build = (frac: number, min: number): { meshes: Array<{ label: string; m: Mesh; bodies: PreviewBody[] }>; tris: number } => {
    const q: Quality = { tol: diag * frac, min };
    const meshes: Array<{ label: string; m: Mesh; bodies: PreviewBody[] }> = [];
    let tris = 0;
    for (const [label, list] of byPart) {
      const m = new Mesh(), bodies: PreviewBody[] = [];
      for (const { s } of list) {
        const from = m.idx.length, v0 = m.pos.length;
        try { meshShape(s, solidFrame(s), m, q); } catch { m.idx.length = from; m.pos.length = v0; continue; }   // a shape that cannot be drawn is left out of the picture
        if (m.pos.slice(v0).some((x) => !Number.isFinite(x))) { m.idx.length = from; m.pos.length = v0; continue; }
        if (m.idx.length === from) continue;
        faceOut(m, from);
        bodies.push({ id: s.fid ?? '', name: s.name || 'Body', ...(s.line ? { line: s.line } : {}), ...(s.color ? { color: s.color } : {}), ...(s.finish ? { finish: s.finish } : {}), first: from / 3, count: (m.idx.length - from) / 3 });
      }
      tris += m.idx.length / 3;
      meshes.push({ label, m, bodies });
    }
    return { meshes, tris };
  };
  // from a chord error of 1/5000 of the scene: twice as coarse each time until the triangles fit (the last tries let a round outline have five and four sides)
  let frac = tolerance, min = 6, got = build(frac, min);
  for (let k = 0; got.tris > budget && k < 7; k++) { frac *= 2; min = k >= 5 ? 4 : k >= 3 ? 5 : 6; got = build(frac, min); }
  const parts: PreviewPart[] = [];
  const blo = [Infinity, Infinity, Infinity], bhi = [-Infinity, -Infinity, -Infinity];
  for (const { label, m, bodies } of got.meshes) {
    if (!bodies.length) continue;
    const place = placeOf(label), positions = new Float32Array(m.pos), indices = new Uint32Array(m.idx);
    const plo = [Infinity, Infinity, Infinity], phi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) { const w = world(place, positions, i); for (let k = 0; k < 3; k++) { plo[k] = Math.min(plo[k], w[k]); phi[k] = Math.max(phi[k], w[k]); } }
    for (let k = 0; k < 3; k++) { blo[k] = Math.min(blo[k], plo[k]); bhi[k] = Math.max(bhi[k], phi[k]); }
    const id = comps.get(label)?.id;
    parts.push({ label, ...(id ? { id } : {}), ...(id && lines[id] ? { line: lines[id] } : {}), place, positions, normals: vertexNormals(positions, indices), indices, bodies, box: { min: plo, max: phi } });
  }
  const feats = (asm ? ((part.features as Array<{ type: string; part?: { features: Array<{ type: string; op?: string }> } }>).flatMap((c) => c.part?.features ?? [])) : (part.features as Array<{ type: string; op?: string }>));
  const notes: string[] = [];
  const cuts = feats.filter((x) => x.op === 'cut' || x.type === 'hole').length, bevels = feats.filter((x) => x.type === 'fillet' || x.type === 'chamfer').length, combos = feats.filter((x) => x.type === 'combine').length;
  if (cuts) notes.push(`${cuts} cut(s), hole(s) or pocket(s) are not in the preview: those bodies are drawn whole`);
  if (bevels) notes.push(`${bevels} bevel(s) are not in the preview: those edges are drawn sharp`);
  if (combos) notes.push(`${combos} boolean(s) of whole bodies are not in the preview: each of their shapes is drawn whole`);
  const nb = parts.reduce((a, p) => a + p.bodies.length, 0);
  return { parts, triangles: got.tris, bodies: nb, box: parts.length ? { min: blo, max: bhi } : { min: [0, 0, 0], max: [0, 0, 0] }, tolerance: frac, notes };
}

/** How many bodies the part of an import has (an assembly: over all its parts): what decides whether a preview is shown first. */
export function bodyCount(part: Record<string, unknown>): number {
  const SOLID = new Set(['extrude', 'revolve', 'sphere', 'loft', 'sweep']);
  const count = (fs: Array<{ type: string; op?: string; part?: { features: unknown[] } }>): number => fs.reduce((n, x) => n + (x.type === 'insertPart' && x.part ? count(x.part.features as never) : SOLID.has(x.type) && x.op !== 'cut' ? 1 : 0), 0);
  return count(((part.features as never) ?? []) as never);
}

/** How many bodies an import makes, for what the user is told: a solid that joins an earlier one (`op: 'add'`) is not another body, so a part counts its `newBody` solids (at least one when it has any solid at all). `bodyCount` stays the work estimate that decides the preview. */
export function bodiesMade(part: Record<string, unknown>): number {
  const SOLID = new Set(['extrude', 'revolve', 'sphere', 'loft', 'sweep']);
  const count = (fs: Array<{ type: string; op?: string; part?: { features: unknown[] } }>): number => {
    let made = 0, solids = 0;
    for (const x of fs) {
      if (x.type === 'insertPart' && x.part) { made += count(x.part.features as never); continue; }
      if (!SOLID.has(x.type) || x.op === 'cut') continue;
      solids++;
      if (x.op === 'newBody') made++;
    }
    return made || (solids ? 1 : 0);
  };
  return count(((part.features as never) ?? []) as never);
}

