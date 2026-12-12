// A rough triangle skin of the shapes a program has made, in the world: what snap() drops its points onto and scatter() picks its places from.
// It is worked out here, not by the kernel (the program is read before anything is built): outlines are followed by short straight pieces, a loft
// is skinned smoothly through its sections, cuts, holes and bevels are left out. Good to a fraction of the size of the shape, not exact.
import { isGroup, solidFrame, type Group, type Solid } from './builder';
import { bsplineAt, compose, cross, dot, Frame, norm3, pathCurve, pathFrames, type Loop, type V3 } from './geom';

export type Tri = [V3, V3, V3];
/** `out`: for a shape with cuts, the way out of the material at each triangle (otherwise it is taken as away from the middle of the shape) */
/** `balls`: balls cut out of the shape (dents): a point inside one is not on the surface, the ball's wall is */
export interface Skin { tris: Tri[]; lo: V3; hi: V3; mid: V3; out?: V3[]; balls?: Array<{ c: V3; r: number }> }

const arcPts = (c: [number, number], r: number, a0: number, a1: number, out: Array<[number, number]>): void => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 12)));
  for (let k = 0; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); }
};

const OUTLINES = new WeakMap<Loop, Array<[number, number]>>();
/** the outline of a loop as a closed polygon (the first point is not repeated); worked out once per loop (do not change what it gives back) */
export function outline(loop: Loop): Array<[number, number]> {
  const hit = OUTLINES.get(loop);
  if (hit) return hit;
  const pts = outline1(loop);
  OUTLINES.set(loop, pts);
  return pts;
}
function outline1(loop: Loop): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (const e of loop.ents) {
    const piece: Array<[number, number]> = [];
    if (e.t === 'circle') arcPts([e.c[0].v, e.c[1].v], e.r.v, 0, 2 * Math.PI * (1 - 1 / 48), piece);
    else if (e.t === 'ellipse') for (let k = 0; k < 48; k++) { const t = (2 * Math.PI * k) / 48; piece.push([e.c[0].v + e.a.v * Math.cos(t), e.c[1].v + e.b.v * Math.sin(t)]); }
    else if (e.t === 'line') piece.push([e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]);
    else if (e.t === 'arc') {
      const c: [number, number] = [e.c[0].v, e.c[1].v], r = Math.hypot(e.a[0].v - c[0], e.a[1].v - c[1]);
      const a0 = Math.atan2(e.a[1].v - c[1], e.a[0].v - c[0]);
      let a1 = Math.atan2(e.b[1].v - c[1], e.b[0].v - c[0]);
      if (a1 <= a0 + 1e-12) a1 += 2 * Math.PI;
      arcPts(c, r, a0, a1, piece);
    } else if (e.cv && e.knots) {
      const cv = e.cv.map((p) => [p[0].v, p[1].v]), L = e.knots[e.knots.length - 1], n = 8 * e.pts.length;
      for (let k = 0; k <= n; k++) { const q = bsplineAt(cv, e.knots, 3, Math.min((L * k) / n, L * (1 - 1e-12))); piece.push([q[0], q[1]]); }
    } else if (!e.closed && e.pts.length > 2) {
      // a spline through points: followed between them too (six pieces a span), as a smooth curve through the same points
      const c = pathCurve(e.pts.map((p) => [p[0].v, p[1].v, 0])), n = 6 * (e.pts.length - 1);
      for (let k = 0; k <= n; k++) { const q = c.at(k / n).p; piece.push([q[0], q[1]]); }
      piece[0] = [e.pts[0][0].v, e.pts[0][1].v]; piece[n] = [e.pts[e.pts.length - 1][0].v, e.pts[e.pts.length - 1][1].v];
    } else for (const p of e.pts) piece.push([p[0].v, p[1].v]);
    // an arc is kept counter-clockwise whichever way the outline goes through it: turn the piece to follow on from the last point
    if (pts.length && piece.length > 1) {
      const c = pts[pts.length - 1], d0 = Math.hypot(piece[0][0] - c[0], piece[0][1] - c[1]), l = piece[piece.length - 1], d1 = Math.hypot(l[0] - c[0], l[1] - c[1]);
      if (d1 < d0) piece.reverse();
    }
    for (const p of piece) { const l = pts[pts.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 1e-9) pts.push(p); }
  }
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
  return pts;
}

type NF = { o: V3; x: V3; y: V3; z: V3 };
const nf = (f: Frame): NF => ({ o: [f.o[0].v, f.o[1].v, f.o[2].v], x: f.x, y: f.y, z: f.z });
const at3 = (f: NF, a: number, b: number, c: number): V3 => [f.o[0] + f.x[0] * a + f.y[0] * b + f.z[0] * c, f.o[1] + f.x[1] * a + f.y[1] * b + f.z[1] * c, f.o[2] + f.x[2] * a + f.y[2] * b + f.z[2] * c];
const mean3 = (ps: V3[]): V3 => { const s: V3 = [0, 0, 0]; for (const p of ps) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return [s[0] / ps.length, s[1] / ps.length, s[2] / ps.length]; };

/** the strip between two rings of the same number of points */
const strip = (a: V3[], b: V3[], out: Tri[]): void => { const n = a.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; out.push([a[i], a[j], b[j]], [a[i], b[j], b[i]]); } };
/** a flat end closed by a fan about its middle */
const fan = (ring: V3[], out: Tri[]): void => { const c = mean3(ring), n = ring.length; for (let i = 0; i < n; i++) out.push([c, ring[i], ring[(i + 1) % n]]); };

const RING = 32;
/** `RING` points of an outline at even angles about its middle, starting along the outline's own x: the same count and start for every section of a loft */
function evenRing(poly: Array<[number, number]>): Array<[number, number]> {
  const c = [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  return Array.from({ length: RING }, (_, k) => {
    const t = (2 * Math.PI * k) / RING, d = [Math.cos(t), Math.sin(t)];
    let best = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], e = [q[0] - p[0], q[1] - p[1]], den = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(den) < 1e-14) continue;
      const w = [p[0] - c[0], p[1] - c[1]], s = (w[0] * e[1] - w[1] * e[0]) / den, u = (w[0] * d[1] - w[1] * d[0]) / den;
      if (s > best && u >= -1e-9 && u <= 1 + 1e-9) best = s;
    }
    return [c[0] + d[0] * best, c[1] + d[1] * best] as [number, number];
  });
}

/** the triangles of one shape placed by `F` (its joined shapes are not followed here) */
function skinOf(s: Solid, F: Frame, out: Tri[]): void {
  const f = nf(F);
  if (s.kind === 'sphere') {
    const r = s.d.v / 2, rings: V3[][] = [];
    for (let i = 0; i <= 12; i++) { const ph = (Math.PI * i) / 12 - Math.PI / 2; rings.push(Array.from({ length: 24 }, (_, k) => { const t = (2 * Math.PI * k) / 24; return at3(f, r * Math.cos(ph) * Math.cos(t), r * Math.cos(ph) * Math.sin(t), r + r * Math.sin(ph)); })); }
    for (let i = 0; i < 12; i++) strip(rings[i], rings[i + 1], out);
    return;
  }
  if (s.kind === 'poly') {
    for (const m of s.mesh ?? []) { const w = m.v.map((p) => at3(f, p[0], p[1], p[2])); for (const face of m.f) for (let k = 1; k + 1 < face.length; k++) out.push([w[face[0]], w[face[k]], w[face[k + 1]]]); }
    return;
  }
  if (s.kind === 'extrude') {
    const lp = s.profile.loops[0];
    if (!lp || !(Math.abs(s.h.v) > 1e-12)) return;
    const poly = outline(lp), z0 = s.both ? -s.h.v / 2 : 0, z1 = s.both ? s.h.v / 2 : s.h.v;
    if (poly.length < 3) return;
    const a = poly.map(([x, y]) => at3(f, x, y, z0)), b = poly.map(([x, y]) => at3(f, x, y, z1));
    strip(a, b, out); fan(a, out); fan(b, out);
    return;
  }
  if (s.kind === 'revolve') {
    const lp = s.profile.loops[0];
    if (!lp) return;
    const poly = outline(lp), full = Math.abs(s.angle.v - 360) < 1e-9, n = 32, m = full ? n : n + 1;
    const rings = poly.map(([r, z]) => Array.from({ length: m }, (_, k) => { const t = (((s.angle.v * Math.PI) / 180) * k) / n; return at3(f, r * Math.cos(t), r * Math.sin(t), z); }));
    for (let i = 0; i < rings.length; i++) {
      const a = rings[i], b = rings[(i + 1) % rings.length];
      for (let k = 0; k < (full ? n : n); k++) { const j = full ? (k + 1) % n : k + 1; out.push([a[k], a[j], b[j]], [a[k], b[j], b[k]]); }
    }
    return;
  }
  if (s.kind === 'wire') {
    const P = (s.path ?? []).map(([x, y, z]) => at3(f, x, y, z));
    if (P.length < 2 || !(s.d.v > 0)) return;
    const curve = pathCurve(P, !!s.straight), n = Math.max(8, 6 * (P.length - 1)), r = s.d.v / 2;
    const fr = pathFrames(curve, Array.from({ length: n + 1 }, (_, k) => k / n));
    const rings = fr.map((q) => { const y = cross(q.z, q.x); return Array.from({ length: 16 }, (_, k) => { const t = (2 * Math.PI * k) / 16, c = r * Math.cos(t), sn = r * Math.sin(t); return [q.o[0] + q.x[0] * c + y[0] * sn, q.o[1] + q.x[1] * c + y[1] * sn, q.o[2] + q.x[2] * c + y[2] * sn] as V3; }); });
    for (let i = 0; i < n; i++) strip(rings[i], rings[i + 1], out);
    fan(rings[0], out); fan(rings[n], out);
    return;
  }
  // a loft: a ring of matching points on every section, joined smoothly from one section to the next
  const secs = s.sections ?? [];
  if (secs.length < 2) return;
  const rings: V3[][] = [], flat: boolean[] = [];
  for (const sec of secs) {
    const sf = nf(compose(F, solidFrame(sec)));
    const lp = sec.profile.loops[0];
    if (sec.point || !lp) { rings.push(Array.from({ length: RING }, () => [...sf.o] as V3)); flat.push(false); continue; }
    rings.push(evenRing(outline(lp)).map(([x, y]) => at3(sf, x, y, 0))); flat.push(true);
  }
  const K = 4, all: V3[][] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    const p0 = rings[Math.max(i - 1, 0)], p1 = rings[i], p2 = rings[i + 1], p3 = rings[Math.min(i + 2, rings.length - 1)];
    for (let k = 0; k < K; k++) {
      const t = k / K, t2 = t * t, t3 = t2 * t;
      all.push(p1.map((_, j) => [0, 1, 2].map((c) => 0.5 * (2 * p1[j][c] + (p2[j][c] - p0[j][c]) * t + (2 * p0[j][c] - 5 * p1[j][c] + 4 * p2[j][c] - p3[j][c]) * t2 + (3 * p1[j][c] - p0[j][c] - 3 * p2[j][c] + p3[j][c]) * t3)) as V3));
    }
  }
  all.push(rings[rings.length - 1]);
  for (let i = 0; i + 1 < all.length; i++) strip(all[i], all[i + 1], out);
  if (flat[0]) fan(rings[0], out);
  if (flat[flat.length - 1]) fan(rings[rings.length - 1], out);
}

/** every shape in a value (shapes, groups, lists of them), each with the frame that places it in the world; shapes joined into one come with it */
export function placedShapes(v: unknown, outer: Frame | null = null, out: Array<[Solid, Frame, Array<[Solid, Frame]>?]> = []): Array<[Solid, Frame, Array<[Solid, Frame]>?]> {
  if (Array.isArray(v)) { for (const x of v) placedShapes(x, outer, out); return out; }
  if (isGroup(v)) { const g = v as Group, F = outer ? compose(outer, solidFrame(g)) : solidFrame(g); for (const m of g.members) placedShapes(m, F, out); return out; }
  if (v && typeof v === 'object' && 'kind' in v && 'profile' in v) {
    const s = v as Solid;
    if (s.section) return out;
    const F = outer ? compose(outer, solidFrame(s)) : solidFrame(s);
    // the straight-sided holes cut into a straight-sided shape come with it (their walls and floors are surface too)
    const cuts: Array<[Solid, Frame]> = [];
    if (s.kind === 'extrude') for (const e of s.attached ?? []) if ('s' in e && e.kind === 'cut' && e.s.kind === 'extrude' && !e.with) cuts.push([e.s, compose(F, e.rel)]);
    out.push([s, F, cuts.length ? cuts : undefined]);
    for (const e of s.attached ?? []) if ('s' in e && e.kind === 'add') out.push([e.s, compose(F, e.rel)]);
  }
  return out;
}

/** one skin per shape; a shape that cannot be skinned is left out */
export function skins(v: unknown): Skin[] {
  const out: Skin[] = [];
  for (const [s, F, cuts] of placedShapes(v)) {
    const tris: Tri[] = [];
    try { skinOf(s, F, tris); } catch { continue; }
    const flatOk = (t: Tri): boolean => { const n = cross(sub3(t[1], t[0]), sub3(t[2], t[0])); return Math.hypot(n[0], n[1], n[2]) > 1e-12; };
    let good = tris.filter(flatOk);
    if (!good.length) continue;
    let outs: V3[] | undefined;
    if (cuts?.length) {
      // small triangles of the shape that are not inside a hole, and of each hole's walls that are inside the shape (facing into the hole)
      const mid0 = mean3(good.flat()), b0 = bounds(good), L = Math.hypot(b0[1][0] - b0[0][0], b0[1][1] - b0[0][1], b0[1][2] - b0[0][2]) / 24;
      const nrm = (t: Tri): V3 => norm3(cross(sub3(t[1], t[0]), sub3(t[2], t[0])));
      const cen = (t: Tri): V3 => mean3(t);
      const kept: Tri[] = []; outs = [];
      for (const t of fine(good, L)) { if (cuts.some(([c, cf]) => inPrism(cen(t), c, cf, 1e-6))) continue; let n = nrm(t); if (dot(n, sub3(cen(t), mid0)) < 0) n = [-n[0], -n[1], -n[2]]; kept.push(t); outs.push(n); }
      for (const [c, cf] of cuts) {
        const ct: Tri[] = [];
        try { skinOf(c, cf, ct); } catch { continue; }
        const cg = ct.filter(flatOk);
        if (!cg.length) continue;
        const cm = mean3(cg.flat());
        for (const t of fine(cg, L)) {
          const p = cen(t);
          if (!inPrism(p, s, F, -1e-6) || cuts.some(([c2, cf2]) => c2 !== c && inPrism(p, c2, cf2, 1e-6))) continue;
          let n = nrm(t); if (dot(n, sub3(p, cm)) > 0) n = [-n[0], -n[1], -n[2]];
          kept.push(t); outs.push(n);
        }
      }
      if (!kept.length) continue;
      good = kept;
    }
    const lo: V3 = [1e300, 1e300, 1e300], hi: V3 = [-1e300, -1e300, -1e300], sum: V3 = [0, 0, 0];
    for (const t of good) for (const p of t) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); sum[i] += p[i]; }
    const balls: Array<{ c: V3; r: number }> = [];
    for (const e of s.attached ?? []) if ('s' in e && e.kind === 'cut' && e.s.kind === 'sphere' && e.s.d && !e.with) {
      // a ball sits on its frame: its middle is a radius along the frame's z
      const bf = nf(compose(F, e.rel)), r = e.s.d.v / 2;
      balls.push({ c: [bf.o[0] + bf.z[0] * r, bf.o[1] + bf.z[1] * r, bf.o[2] + bf.z[2] * r], r });
    }
    out.push({ tris: good, lo, hi, mid: [sum[0] / (3 * good.length), sum[1] / (3 * good.length), sum[2] / (3 * good.length)], ...(outs ? { out: outs } : {}), ...(balls.length ? { balls } : {}) });
  }
  return out;
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const bounds = (ts: Tri[]): [V3, V3] => { const lo: V3 = [1e300, 1e300, 1e300], hi: V3 = [-1e300, -1e300, -1e300]; for (const t of ts) for (const p of t) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } return [lo, hi]; };
/** the triangles cut up until no side is longer than `L` */
function fine(ts: Tri[], L: number): Tri[] {
  const out: Tri[] = [], todo = [...ts];
  const len = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  while (todo.length) {
    const t = todo.pop() as Tri, l = [len(t[0], t[1]), len(t[1], t[2]), len(t[2], t[0])], k = l.indexOf(Math.max(...l));
    if (l[k] <= L || out.length + todo.length > 400000) { out.push(t); continue; }
    const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], m: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    todo.push([a, m, c], [m, b, c]);
  }
  return out;
}
const BOXES = new WeakMap<Array<[number, number]>, number[]>();
/** whether the point is inside a straight-sided (extruded) shape placed by `F`, its sides and ends moved out by `grow` */
function inPrism(p: V3, s: Solid, F: Frame, grow: number): boolean {
  const lp = s.profile.loops[0];
  if (!lp) return false;
  const f = nf(F), d = sub3(p, f.o), x = dot(d, f.x), y = dot(d, f.y), z = dot(d, f.z);
  const z0 = s.both ? -s.h.v / 2 : 0, z1 = s.both ? s.h.v / 2 : s.h.v;
  if (z < Math.min(z0, z1) - grow || z > Math.max(z0, z1) + grow) return false;
  const poly = outline(lp);
  let box = BOXES.get(poly);
  if (!box) { box = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of poly) { box[0] = Math.min(box[0], q[0]); box[1] = Math.min(box[1], q[1]); box[2] = Math.max(box[2], q[0]); box[3] = Math.max(box[3], q[1]); } BOXES.set(poly, box); }
  if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; }
  return inside;
}

/** the first place the ray from `p` along the unit direction `d` meets the skins: the point and the surface normal there, facing back along the ray */
export function castRay(sk: Skin[], p: V3, d: V3): { p: V3; n: V3 } | null {
  let best = Infinity, bn: V3 | null = null, bs: Skin | null = null;
  for (const s of sk) {
    // the box of the shape, grown a little: a ray that misses it misses the shape
    let t0 = 0, t1 = best, miss = false;
    for (let i = 0; i < 3 && !miss; i++) {
      const lo = s.lo[i] - 1e-6, hi = s.hi[i] + 1e-6;
      if (Math.abs(d[i]) < 1e-12) { if (p[i] < lo || p[i] > hi) miss = true; continue; }
      let a = (lo - p[i]) / d[i], b = (hi - p[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) miss = true;
    }
    if (miss) continue;
    for (const [a, b, c] of s.tris) {
      const e1 = sub3(b, a), e2 = sub3(c, a), h = cross(d, e2), det = dot(e1, h);
      if (Math.abs(det) < 1e-14) continue;
      const q = sub3(p, a), u = dot(q, h) / det;
      if (u < -1e-9 || u > 1 + 1e-9) continue;
      const w = cross(q, e1), v = dot(d, w) / det;
      if (v < -1e-9 || u + v > 1 + 1e-9) continue;
      const t = dot(e2, w) / det;
      if (t < -1e-9 || t >= best) continue;
      best = t; bn = norm3(cross(e1, e2)); bs = s;
    }
  }
  if (!bn) return null;
  if (dot(bn, d) > 0) bn = [-bn[0], -bn[1], -bn[2]];
  const q: V3 = [p[0] + d[0] * best, p[1] + d[1] * best, p[2] + d[2] * best];
  // a hit inside a ball cut out of the shape is in the hollow: the ray goes on to where it leaves the ball, which is the hollow's wall
  const ball = (bs as Skin | null)?.balls?.find((b) => dist(q, b.c) < b.r - 1e-6);   // (bs is set inside the forEach above, so TS reads it as never here)
  if (ball) {
    const w = sub3(q, ball.c), bq = dot(w, d), t2 = -bq + Math.sqrt(Math.max(0, bq * bq - (dot(w, w) - ball.r * ball.r)));
    const q2: V3 = [q[0] + d[0] * t2, q[1] + d[1] * t2, q[2] + d[2] * t2];
    return { p: q2, n: norm3(sub3(ball.c, q2)) };
  }
  return { p: q, n: bn };
}

/** The nearest point of the skins to `p`, with the normal of its triangle facing out of its shape (as scatterOn() takes it) */
export function nearestOn(sk: Skin[], p: V3): { p: V3; n: V3 } | null {
  let best = Infinity, bp: V3 | null = null, bn: V3 | null = null, bs: Skin | null = null;
  for (const s of sk) {
    // a box further than the best point so far cannot hold a nearer one
    let gap = 0;
    for (let i = 0; i < 3; i++) { const g = Math.max(s.lo[i] - p[i], 0, p[i] - s.hi[i]); gap += g * g; }
    if (gap >= best) continue;
    s.tris.forEach(([a, b, c], k) => {
      const q = closestOnTri(p, a, b, c), dd = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
      if (dd >= best) return;
      best = dd; bp = q;
      let n = norm3(cross(sub3(b, a), sub3(c, a)));
      const m: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      if (s.out) n = s.out[k];
      else if (dot(n, sub3(m, s.mid)) < 0) n = [-n[0], -n[1], -n[2]];
      bn = n; bs = s;
    });
  }
  if (!bp || !bn) return null;
  // the nearest point inside a ball cut out of the shape is in the hollow: the nearest point of the hollow's wall instead
  const q: V3 = bp, ball = (bs as Skin | null)?.balls?.find((b) => dist(q, b.c) < b.r - 1e-6);   // (bs is set inside the forEach above, so TS reads it as never here)
  if (ball) {
    const from = dist(p, ball.c) > 1e-9 ? p : q, w = norm3(sub3(from, ball.c)), q2: V3 = [ball.c[0] + w[0] * ball.r, ball.c[1] + w[1] * ball.r, ball.c[2] + w[2] * ball.r];
    return { p: q2, n: [-w[0], -w[1], -w[2]] };
  }
  return { p: bp, n: bn };
}

// the nearest point of a triangle (Ericson, Real-Time Collision Detection 5.1.5)
function closestOnTri(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub3(b, a), ac = sub3(c, a), ap = sub3(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub3(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v]; }
  const cp = sub3(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

/** `n` places spread evenly by area over the skins, each with the normal facing out of its shape; `rnd` gives numbers from 0 to 1 */
export function scatterOn(sk: Skin[], n: number, rnd: () => number): Array<{ p: V3; n: V3 }> {
  const list: Array<{ t: Tri; nrm: V3; area: number }> = [];
  let total = 0;
  for (const s of sk) for (let ti = 0; ti < s.tris.length; ti++) {
    const t = s.tris[ti];
    const c = cross(sub3(t[1], t[0]), sub3(t[2], t[0])), l = Math.hypot(c[0], c[1], c[2]);
    let nrm: V3 = [c[0] / l, c[1] / l, c[2] / l];
    const m: V3 = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
    if (s.out) nrm = s.out[ti];
    else if (dot(nrm, sub3(m, s.mid)) < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]];
    total += l / 2;
    list.push({ t, nrm, area: total });
  }
  const out: Array<{ p: V3; n: V3 }> = [];
  if (!list.length) return out;
  for (let k = 0; k < n; k++) {
    const want = rnd() * total;
    let lo = 0, hi = list.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].area < want) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const [a, b, c] = list[lo].t;
    out.push({ p: [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * u + (c[i] - a[i]) * v) as V3, n: list[lo].nrm });
  }
  return out;
}
