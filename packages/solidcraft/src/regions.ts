// The closed regions of a SolidCraft sketch, listed in their order, so an extrude that names its profiles by index can be carried: the curves
// are cut where they meet, the faces traced, and the chosen ones handed back as an outline to draw (lines and arcs stay exact).
// The order (their sketch profile list): by the first curve, in sketch order, on a region's outer loop; then the larger region first.
import { Unsupported, type Geo, type P2 } from './geom';

const TAU = 2 * Math.PI, TOL = 1e-6;
interface Prim { geo: Geo; /** arcs and circles: the start angle and the counter-clockwise sweep */ a0: number; sweep: number }
interface Edge { prim: number; t0: number; t1: number; u: number; v: number }
interface Loop { edges: number[]; area: number; poly: P2[]; comp: number; key: number }
export interface Region { area: number; first: number; /** edge ids of the outer loop and the holes */ edges: number[]; pieces: Geo[] }
export type Regions = Region[];

const mod = (a: number) => ((a % TAU) + TAU) % TAU;
const dist = (p: P2, q: P2) => Math.hypot(p[0] - q[0], p[1] - q[1]);

function primOf(geo: Geo): Prim {
  if (geo.type === 'line') return { geo, a0: 0, sweep: 0 };
  if (geo.type === 'circle') return { geo, a0: 0, sweep: TAU };
  const a0 = Math.atan2(geo.a[1] - geo.c[1], geo.a[0] - geo.c[0]);
  return { geo, a0, sweep: mod(Math.atan2(geo.b[1] - geo.c[1], geo.b[0] - geo.c[0]) - a0) || TAU };
}
const radius = (g: Geo): number => (g.type === 'circle' ? g.r : g.type === 'arc' ? dist(g.a, g.c) : 0);
function pointAt(p: Prim, t: number): P2 {
  const g = p.geo;
  if (g.type === 'line') return [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t];
  const r = radius(g), a = p.a0 + p.sweep * t;
  return [g.c[0] + r * Math.cos(a), g.c[1] + r * Math.sin(a)];
}
/** The parameter (0..1) of a point on the curve, or null when it is not on it. */
function paramOf(p: Prim, q: P2): number | null {
  const g = p.geo;
  if (g.type === 'line') {
    const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], len2 = dx * dx + dy * dy;
    const t = ((q[0] - g.a[0]) * dx + (q[1] - g.a[1]) * dy) / len2;
    return t >= -TOL / Math.sqrt(len2) && t <= 1 + TOL / Math.sqrt(len2) && dist(pointAt(p, t), q) <= TOL ? Math.min(1, Math.max(0, t)) : null;
  }
  const r = radius(g);
  if (Math.abs(dist(q, g.c) - r) > TOL) return null;
  const off = mod(Math.atan2(q[1] - g.c[1], q[0] - g.c[0]) - p.a0), slack = TOL / r;
  if (off <= p.sweep + slack) return Math.min(1, off / p.sweep);
  return off >= TAU - slack ? 0 : null;
}

/** Where two curves can meet: the crossings of their whole lines or circles (the caller keeps those lying on both). */
function meetings(p: Prim, q: Prim): P2[] {
  const g = p.geo, h = q.geo;
  if (g.type === 'line' && h.type === 'line') {
    const d: P2 = [g.b[0] - g.a[0], g.b[1] - g.a[1]], e: P2 = [h.b[0] - h.a[0], h.b[1] - h.a[1]], den = d[0] * e[1] - d[1] * e[0];
    if (Math.abs(den) > 1e-10 * Math.hypot(...d) * Math.hypot(...e)) {
      const t = ((h.a[0] - g.a[0]) * e[1] - (h.a[1] - g.a[1]) * e[0]) / den;
      return [pointAt(p, t)];
    }
    return [g.a, g.b, h.a, h.b];   // parallel: they can only touch at ends (lying along each other is refused below)
  }
  if (g.type === 'line' || h.type === 'line') {
    const [l, c] = g.type === 'line' ? [g, h as Exclude<Geo, { type: 'line' }>] : [h as Extract<Geo, { type: 'line' }>, g as Exclude<Geo, { type: 'line' }>];
    const r = radius(c), d: P2 = [l.b[0] - l.a[0], l.b[1] - l.a[1]], len = Math.hypot(...d), u: P2 = [d[0] / len, d[1] / len];
    const s = (c.c[0] - l.a[0]) * u[0] + (c.c[1] - l.a[1]) * u[1], foot: P2 = [l.a[0] + u[0] * s, l.a[1] + u[1] * s], off = dist(foot, c.c);
    if (off > r + TOL) return [];
    const half = Math.sqrt(Math.max(0, r * r - off * off));
    return half <= TOL ? [foot] : [[foot[0] - u[0] * half, foot[1] - u[1] * half], [foot[0] + u[0] * half, foot[1] + u[1] * half]];
  }
  const a = g.c, b = h.c, r = radius(g), s = radius(h), d = dist(a, b);
  if (d <= TOL) return Math.abs(r - s) <= TOL ? [pointAt(p, 0), pointAt(p, 1), pointAt(q, 0), pointAt(q, 1)] : [];
  if (d > r + s + TOL || d < Math.abs(r - s) - TOL) return [];
  const x = (d * d + r * r - s * s) / (2 * d), y = Math.sqrt(Math.max(0, r * r - x * x)), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
  const m: P2 = [a[0] + ux * x, a[1] + uy * x];
  return y <= TOL ? [m] : [[m[0] - uy * y, m[1] + ux * y], [m[0] + uy * y, m[1] - ux * y]];
}

/** Inside a polygon (the arcs of a loop sampled finely enough for a point of another loop, which touches it nowhere). */
function inside(poly: P2[], q: P2): boolean {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

export function profileRegions(curves: Array<{ id: string; geo: Geo }>): Regions {
  const prims = curves.filter((c) => !(c.geo.type === 'line' && dist(c.geo.a, c.geo.b) <= TOL)).map((c) => primOf(c.geo));
  const verts: P2[] = [];
  const vertex = (q: P2): number => { const i = verts.findIndex((v) => dist(v, q) <= 10 * TOL); return i >= 0 ? i : verts.push(q) - 1; };
  const cuts = prims.map((p) => (p.geo.type === 'circle' ? [] : [0, 1]) as number[]);
  for (let i = 0; i < prims.length; i++) for (let j = i + 1; j < prims.length; j++) {
    for (const q of meetings(prims[i], prims[j])) {
      const s = paramOf(prims[i], q), t = paramOf(prims[j], q);
      if (s !== null && t !== null) { cuts[i].push(s); cuts[j].push(t); }
    }
  }
  const edges: Edge[] = [];
  const whole: number[] = [];
  prims.forEach((p, i) => {
    let ts = [...cuts[i]].sort((a, b) => a - b);
    if (p.geo.type === 'circle') {
      ts = ts.map((t) => (t > 1 - 1e-9 ? 0 : t)).sort((a, b) => a - b).filter((t, k, all) => !k || t - all[k - 1] > 1e-9);
      if (!ts.length) { whole.push(i); return; }
      if (ts.length === 1) ts = [ts[0], mod((ts[0] + 0.5) * TAU) / TAU].sort((a, b) => a - b);
      ts.push(ts[0] + 1);
    }
    for (let k = 1; k < ts.length; k++) {
      const u = vertex(pointAt(p, ts[k - 1])), v = vertex(pointAt(p, ts[k]));
      if (u === v && (p.geo.type === 'line' || (ts[k] - ts[k - 1]) * p.sweep * radius(p.geo) < 100 * TOL)) continue;
      edges.push({ prim: i, t0: ts[k - 1], t1: ts[k], u, v });
    }
  });
  const mid = (e: Edge) => pointAt(prims[e.prim], (e.t0 + e.t1) / 2);
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const a = edges[i], b = edges[j];
    if (((a.u === b.u && a.v === b.v) || (a.u === b.v && a.v === b.u)) && dist(mid(a), mid(b)) <= 10 * TOL) throw new Unsupported('a profile picked by index in a sketch with curves lying along each other');
  }
  // drop dangling pieces: they bound nothing
  const live = new Set(edges.map((_, i) => i));
  for (let cut = true; cut;) {
    cut = false;
    const degree = new Map<number, number>();
    for (const i of live) for (const v of [edges[i].u, edges[i].v]) degree.set(v, (degree.get(v) ?? 0) + 1);
    for (const i of live) if (degree.get(edges[i].u)! < 2 || degree.get(edges[i].v)! < 2) { live.delete(i); cut = true; }
  }
  // connected pieces
  const root = verts.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const i of live) root[find(edges[i].u)] = find(edges[i].v);

  // half edge h: edge h >> 1, backwards when h & 1
  const tail = (h: number) => (h & 1 ? edges[h >> 1].v : edges[h >> 1].u);
  const heading = (h: number): { angle: number; curve: number } => {
    const e = edges[h >> 1], p = prims[e.prim], back = !!(h & 1);
    if (p.geo.type === 'line') { const a = pointAt(p, back ? e.t1 : e.t0), b = pointAt(p, back ? e.t0 : e.t1); return { angle: mod(Math.atan2(b[1] - a[1], b[0] - a[0])), curve: 0 }; }
    const at = p.a0 + p.sweep * (back ? e.t1 : e.t0), r = radius(p.geo);
    return { angle: mod(at + (back ? -Math.PI / 2 : Math.PI / 2)), curve: (back ? -1 : 1) / r };
  };
  const out = new Map<number, number[]>();
  for (const i of live) for (const h of [2 * i, 2 * i + 1]) out.set(tail(h), [...(out.get(tail(h)) ?? []), h]);
  for (const list of out.values()) {
    const at = new Map(list.map((h) => { const d = heading(h); return [h, { ...d, angle: d.angle > TAU - 1e-7 ? 0 : d.angle }]; }));
    list.sort((a, b) => { const x = at.get(a)!, y = at.get(b)!; return Math.abs(x.angle - y.angle) > 1e-7 ? x.angle - y.angle : x.curve - y.curve; });
  }
  const sample = (h: number): P2[] => {
    const e = edges[h >> 1], p = prims[e.prim], n = p.geo.type === 'line' ? 1 : Math.max(2, Math.ceil(((e.t1 - e.t0) * p.sweep * 128) / TAU));
    return Array.from({ length: n }, (_, k) => { const f = k / n; return pointAt(p, h & 1 ? e.t1 - (e.t1 - e.t0) * f : e.t0 + (e.t1 - e.t0) * f); });
  };
  const signedArea = (h: number): number => {
    const e = edges[h >> 1], p = prims[e.prim], a = verts[tail(h)], b = verts[tail(h ^ 1)];
    const chord = (a[0] * b[1] - b[0] * a[1]) / 2;
    if (p.geo.type === 'line') return chord;
    const turn = (e.t1 - e.t0) * p.sweep * (h & 1 ? -1 : 1), r = radius(p.geo);
    return chord + (r * r * (turn - Math.sin(turn))) / 2;
  };
  const faces: Loop[] = [], outlines: Loop[] = [];
  const seen = new Set<number>();
  for (const i of [...live].sort((a, b) => a - b)) for (const start of [2 * i, 2 * i + 1]) {
    if (seen.has(start)) continue;
    const hs: number[] = [];
    for (let h = start; !seen.has(h);) {
      seen.add(h); hs.push(h);
      const list = out.get(tail(h ^ 1))!;
      h = list[(list.indexOf(h ^ 1) - 1 + list.length) % list.length];
    }
    const area = hs.reduce((s, h) => s + signedArea(h), 0);
    (area > 0 ? faces : outlines).push({ edges: hs.map((h) => h >> 1), area: Math.abs(area), poly: hs.flatMap(sample), comp: find(tail(start)), key: prims.length + i });
  }
  // a circle nothing touches is a face of its own and an outline for whatever lies around it
  for (const i of whole) {
    const g = prims[i].geo, id = edges.push({ prim: i, t0: 0, t1: 1, u: -1, v: -1 }) - 1;
    const loop: Loop = { edges: [id], area: Math.PI * radius(g) ** 2, poly: Array.from({ length: 128 }, (_, k) => pointAt(prims[i], k / 128)), comp: -1 - i, key: i };
    faces.push(loop); outlines.push(loop);
  }
  const holes = new Map<Loop, Loop[]>();
  for (const o of outlines) {
    let parent: Loop | undefined;
    for (const f of faces) if (f.comp !== o.comp && f.area > o.area && (!parent || f.area < parent.area) && inside(f.poly, o.poly[0])) parent = f;
    if (parent) holes.set(parent, [...(holes.get(parent) ?? []), o]);
  }
  const piece = (id: number): Geo => {
    const e = edges[id], p = prims[e.prim];
    if (p.geo.type === 'circle' && e.u < 0) return p.geo;
    const a = pointAt(p, e.t0), b = pointAt(p, e.t1);
    return p.geo.type === 'line' ? { type: 'line', a, b } : { type: 'arc', a, b, c: p.geo.c };
  };
  return faces.sort((a, b) => a.key - b.key).map((f) => {
    const inner = holes.get(f) ?? [];
    const all = [...f.edges, ...inner.flatMap((h) => h.edges)];
    return { area: f.area - inner.reduce((s, h) => s + h.area, 0), first: Math.min(...f.edges.map((e) => edges[e].prim)), edges: all, pieces: all.map(piece) };
  }).sort((a, b) => a.first - b.first || b.area - a.area);
}

/** The outline of the regions at `indices`: their loops together, without the sides two of them share. */
export function pickRegions(regions: Regions, indices: number[]): Geo[] {
  const count = new Map<number, number>(), piece = new Map<number, Geo>();
  for (const i of new Set(indices)) {
    const r = regions[i];
    if (!r) throw new Unsupported(`an extrude of profile ${i} of a sketch that has ${regions.length}`);
    r.edges.forEach((e, k) => { count.set(e, (count.get(e) ?? 0) + 1); piece.set(e, r.pieces[k]); });
  }
  return [...piece].filter(([e]) => count.get(e) === 1).map(([, g]) => g);
}

/** The points and curves of a sketch drawn from an outline: `map` places a point of their sketch on our plane, `flipped` says that mirrors the plane (arcs then run the other way). */
export function outlineSketch(outline: Geo[], map: (q: P2) => P2, flipped: boolean) {
  const points: Array<{ id: string; x: number; y: number; fixed?: boolean }> = [{ id: 'O', x: 0, y: 0, fixed: true }], at = new Map<string, string>();
  const m = (q: P2): string => {
    const [x, y] = map(q), key = `${x.toFixed(6)},${y.toFixed(6)}`;
    let id = at.get(key);
    if (!id) { id = `q${points.length}`; points.push({ id, x, y }); at.set(key, id); }
    return id;
  };
  const entities = outline.map((g, i) => {
    const id = `c${i + 1}`;
    if (g.type === 'circle') return { id, type: 'circle', c: m(g.c), r: g.r };
    if (g.type === 'line') return { id, type: 'line', p1: m(g.a), p2: m(g.b) };
    const [a, b] = flipped ? [g.b, g.a] : [g.a, g.b];
    return { id, type: 'arc', c: m(g.c), p1: m(a), p2: m(b) };
  });
  return { points, entities };
}

/** The outline of the profiles at `indices` of a sketch with these (not construction) curves, in sketch order. */
export function indexedOutline(drawn: string[], geo: Map<string, Geo>, indices: number[]): Geo[] {
  if (drawn.some((id) => !geo.has(id))) throw new Unsupported('a profile picked by index in a sketch with splines, ellipses or lettering');
  return pickRegions(profileRegions(drawn.map((id) => ({ id, geo: geo.get(id)! }))), indices);
}
