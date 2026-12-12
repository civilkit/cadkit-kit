/**
 * Project body edges into the sketch (the "convert entities" tool).
 *
 * What it does: takes edges of the body on screen (world-space polylines the viewer already has: key, the two faces
 * an edge separates, points), flattens them onto the sketch plane along its normal and adds the result as REFERENCE
 * geometry:
 *  - every point is `fixed: true` (a constant for the solver: projected geometry never moves and adds no degrees of
 *    freedom); points at the same place are shared;
 *  - every entity is `construction: true` (never extruded; drawn dashed) and `ext: true` (the kernel's marker for
 *    external geometry: on a circle it makes the radius a driven constant, so a projected circle is fully defined);
 *  - a straight projection becomes a `line`, a circular one an `arc {c,p1,p2}` (counter-clockwise p1 to p2) or a
 *    `circle`, anything else (an ellipse from a tilted circle, a free-form edge) a `spline` through the polyline's
 *    vertices (at most 32, ends kept, `closed` for a loop). Recognition is by fit, within 1e-5 of the size.
 * Limits (documented, not hidden): a projected circle that is tilted is a spline approximation, not an ellipse; an
 * edge square-on to the plane (it projects to a point) is skipped; a body that changes later does not move the
 * reference (it is a snapshot, not an associative link); the edges are what the kernel tessellated, so a free-form
 * edge keeps that tessellation's accuracy.
 *
 * Choosing the edges: Enter projects what was selected in the 3D view before the sketch opened (edge keys, and the
 * boundary edges of selected faces, which includes the face the sketch is on); a click projects the edge nearest the
 * pointer (its projection, within the pick tolerance); a click on an already projected edge says so.
 */
import type { SketchDraft } from '../types';
import { angleOf, dist, TAU, TOL, wrap } from './edit-geom';
import { ptOf, withEntity, withPoint } from './edit-draft';
import type { BodyEdge, FieldSpec, PlaneFrame3, Pt, PreviewShape, Tool, ToolEnv, ToolOutput } from './types';

export type Projected =
  | { kind: 'line'; a: Pt; b: Pt }
  | { kind: 'arc'; c: Pt; r: number; p1: Pt; p2: Pt }
  | { kind: 'circle'; c: Pt; r: number }
  | { kind: 'spline'; pts: Pt[]; closed: boolean };

/** Plane coordinates (u, v) of world points, and the largest distance of any of them from the plane. */
export function flatten(frame: PlaneFrame3, pts: number[][]): { pts: Pt[]; off: number } {
  let off = 0;
  const out = pts.map((p) => {
    const d = [p[0] - frame.o[0], p[1] - frame.o[1], p[2] - frame.o[2]];
    const dotv = (a: number[]) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
    off = Math.max(off, Math.abs(dotv(frame.z)));
    return { x: dotv(frame.x), y: dotv(frame.y) };
  });
  return { pts: out, off };
}

function circumcircle(a: Pt, b: Pt, c: Pt): { c: Pt; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { c: { x: ux, y: uy }, r: Math.hypot(a.x - ux, a.y - uy) };
}

/** Recognise a projected polyline as a line, an arc, a circle or (otherwise) a spline. Null when it has no length. */
export function classifyCurve(pts: Pt[], maxSplinePts = 32): Projected | null {
  const n = pts.length;
  if (n < 2) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (size < 1e-6) return null;
  const tol = size * 1e-5;
  const first = pts[0], last = pts[n - 1];
  const closed = dist(first, last) <= tol;
  if (!closed) {
    // straight: every vertex on the chord
    const dx = last.x - first.x, dy = last.y - first.y, l = Math.hypot(dx, dy);
    if (pts.every((p) => Math.abs((p.x - first.x) * dy - (p.y - first.y) * dx) / l <= tol)) return { kind: 'line', a: first, b: last };
  }
  if (n >= 3) {
    const i1 = closed ? Math.floor(n / 3) : Math.floor(n / 2), i2 = closed ? Math.floor((2 * n) / 3) : n - 1;
    const cc = circumcircle(first, pts[i1], pts[i2]);
    if (cc && cc.r < size * 1e4 && pts.every((p) => Math.abs(dist(p, cc.c) - cc.r) <= Math.max(1e-5 * cc.r, 1e-7))) {
      // signed angle swept walking the polyline
      let sweep = 0, maxStep = 0;
      for (let i = 1; i < n; i++) {
        let da = angleOf({ x: pts[i].x - cc.c.x, y: pts[i].y - cc.c.y }) - angleOf({ x: pts[i - 1].x - cc.c.x, y: pts[i - 1].y - cc.c.y });
        if (da > Math.PI) da -= TAU; else if (da < -Math.PI) da += TAU;
        sweep += da; maxStep = Math.max(maxStep, Math.abs(da));
      }
      if (Math.abs(sweep) >= TAU - 1.5 * maxStep - 1e-9) return { kind: 'circle', c: cc.c, r: cc.r };
      return sweep > 0 ? { kind: 'arc', c: cc.c, r: cc.r, p1: first, p2: last } : { kind: 'arc', c: cc.c, r: cc.r, p1: last, p2: first };
    }
    // not exact: a noisy tessellation (float32 vertices, a coarse mesh) still reads as a circle or arc when a least-squares fit holds it
    const lsq = n >= 5 ? fitArc(pts) : null;
    if (lsq) {
      if (closed) { if (Math.abs(lsq.sweep) >= TAU - 1e-6) return { kind: 'circle', c: lsq.c, r: lsq.r }; }
      else return arcOf(pts, lsq);
    }
  }
  const keep = Math.min(n - (closed ? 1 : 0), maxSplinePts);
  const src = closed ? pts.slice(0, n - 1) : pts;
  const out: Pt[] = [];
  for (let i = 0; i < keep; i++) out.push(src[Math.round((i * (src.length - 1)) / Math.max(1, keep - 1))]);
  return out.length >= 2 && !(closed && out.length < 3) ? { kind: 'spline', pts: out, closed } : null;
}

// ---------------------------------------------------------------- least-squares circle fits and runs of short pieces

/** A circle fitted through points: centre, mean radius, the largest distance of a point from it, and the signed angle swept walking the points. */
type CircleFit = { c: Pt; r: number; sweep: number };
const MAX_STEP = Math.PI / 6;   // a polygon whose corners turn more than this is a polygon, not a tessellated curve

/** Least-squares (Kasa) circle through `pts`, accepted only when every point is within the tolerance of it (a part of the radius, with a floor for
 *  float32 noise at the points' magnitude), every step walks the same way, no step subtends more than 30 degrees and no piece is over three times the shortest. Null otherwise. */
export function fitArc(pts: Pt[]): CircleFit | null {
  const n = pts.length;
  if (n < 4) return null;
  let mx = 0, my = 0, mag = 0;
  for (const p of pts) { mx += p.x; my += p.y; mag = Math.max(mag, Math.abs(p.x), Math.abs(p.y)); }
  mx /= n; my /= n;
  let suu = 0, suv = 0, svv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0, ext = 0;
  for (const p of pts) {
    const u = p.x - mx, v = p.y - my;
    suu += u * u; suv += u * v; svv += v * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
    ext = Math.max(ext, Math.hypot(u, v));
  }
  const det = suu * svv - suv * suv;
  if (!(Math.abs(det) > 1e-12 * Math.max(1e-30, suu * svv))) return null;   // collinear
  const b1 = 0.5 * (suuu + suvv), b2 = 0.5 * (svvv + svuu);
  const uc = (b1 * svv - b2 * suv) / det, vc = (b2 * suu - b1 * suv) / det;
  const c = { x: mx + uc, y: my + vc };
  let r = 0;
  for (const p of pts) r += dist(p, c);
  r /= n;
  if (!(r > 1e-9) || r > ext * 1e4) return null;
  const tol = Math.max(2e-4 * r, 2e-6 * mag, 1e-9);
  let sweep = 0, sign = 0, shortest = Infinity, longest = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(dist(pts[i], c) - r) > tol) return null;
    if (i === 0) continue;
    const seg = dist(pts[i], pts[i - 1]);
    shortest = Math.min(shortest, seg); longest = Math.max(longest, seg);
    let da = angleOf({ x: pts[i].x - c.x, y: pts[i].y - c.y }) - angleOf({ x: pts[i - 1].x - c.x, y: pts[i - 1].y - c.y });
    if (da > Math.PI) da -= TAU; else if (da < -Math.PI) da += TAU;
    if (Math.abs(da) > MAX_STEP || Math.abs(da) < 1e-12) return null;
    if (sign === 0) sign = Math.sign(da); else if (Math.sign(da) !== sign) return null;
    sweep += da;
  }
  if (longest > 3 * shortest) return null;   // a tessellated curve is cut in even steps: a long piece beside short ones is a straight edge between curves
  return { c, r, sweep };
}

/** The arc through a run of points, counter-clockwise from p1 to p2. Its centre is moved onto the bisector of the ends, so both ends sit exactly on it. */
function arcOf(run: Pt[], f: CircleFit): Projected {
  const a = run[0], b = run[run.length - 1];
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  let c = f.c;
  if (len > 1e-12) {
    const nx = -dy / len, ny = dx / len, mxp = (a.x + b.x) / 2, myp = (a.y + b.y) / 2;
    const t = (f.c.x - mxp) * nx + (f.c.y - myp) * ny;
    c = { x: mxp + nx * t, y: myp + ny * t };
  }
  const r = dist(a, c);
  return f.sweep > 0 ? { kind: 'arc', c, r, p1: a, p2: b } : { kind: 'arc', c, r, p1: b, p2: a };
}

/** How far (index of the last point) a straight run from point `i` reaches: every point within a sliver of the chord first to last. At least i + 1. */
function lineEnd(v: Pt[], i: number, mag: number): number {
  let best = i + 1;
  for (let j = i + 2; j < v.length; j++) {
    const a = v[i], b = v[j], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    if (l < 1e-12) break;
    const tol = 2e-5 * l + 2e-6 * mag;
    let ok = true;
    for (let k = i + 1; k < j && ok; k++) ok = Math.abs((v[k].x - a.x) * dy - (v[k].y - a.y) * dx) / l <= tol;
    if (!ok) break;
    best = j;
  }
  return best;
}

/** How far a circular run from point `i` reaches (at least 4 points), or -1. */
function arcEnd(v: Pt[], i: number): number {
  let best = -1;
  for (let j = i + 3; j < v.length; j++) {
    if (!fitArc(v.slice(i, j + 1))) break;
    best = j;
  }
  return best;
}

type Run = { kind: 'line' | 'arc'; pts: Pt[] };
const runCurve = (r: Run): Projected => {
  if (r.kind === 'line') return { kind: 'line', a: r.pts[0], b: r.pts[r.pts.length - 1] };
  return arcOf(r.pts, fitArc(r.pts)!);
};
/** The one run two neighbours make together, if they fit as one (two straight runs on one line, two arcs of one circle). */
function joinRuns(a: Run, b: Run, mag: number): Run | null {
  if (a.kind !== b.kind) return null;
  const pts = [...a.pts, ...b.pts.slice(1)];
  if (a.kind === 'line') return lineEnd(pts, 0, mag) === pts.length - 1 ? { kind: 'line', pts } : null;
  return fitArc(pts) ? { kind: 'arc', pts } : null;
}

/**
 * A polyline of many short pieces (what a tessellated hole or slot outline comes as) as the fewest lines, arcs and circles that hold it: runs of
 * collinear pieces become one line, runs on one circle one arc, a loop that is all one circle a circle. Pieces that are neither stay lines.
 * `closed`: the points go round a loop and the last one is not repeated.
 */
export function segmentPolyline(pts: Pt[], closed: boolean): Projected[] {
  const v = pts;
  const mag = Math.max(1e-12, ...v.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
  if (closed) {
    const f = v.length >= 5 ? fitArc([...v, v[0]]) : null;
    if (f && Math.abs(f.sweep) >= TAU - 1e-6) return [{ kind: 'circle', c: f.c, r: f.r }];
    // start where the outline turns most, so a run is less likely to be cut by the start
    let at = 0, most = -1;
    for (let i = 0; i < v.length; i++) {
      const a = v[(i + v.length - 1) % v.length], b = v[i], c = v[(i + 1) % v.length];
      const t = Math.abs(wrap(angleOf({ x: c.x - b.x, y: c.y - b.y }) - angleOf({ x: b.x - a.x, y: b.y - a.y })));
      if (t > most + 1e-9) { most = t; at = i; }
    }
    const rot = (k: number) => [...pts.slice(k), ...pts.slice(0, k), pts[k]];
    const first = greedy(rot(at), mag);
    // a second pass from the start of the longest run: that is a true junction, so no run is left cut in two by the start
    let k = at, longest = -1, off = 0;
    for (const r of first) { if (r.pts.length > longest) { longest = r.pts.length; k = (at + off) % pts.length; } off += r.pts.length - 1; }
    let runs = greedy(rot(k), mag);
    if (runs.length >= 2) {
      const j = joinRuns(runs[runs.length - 1], runs[0], mag);
      if (j) { runs = [j, ...runs.slice(1, -1)]; }
    }
    return runs.map(runCurve);
  }
  return greedy(v, mag).map(runCurve);
}

function greedy(v: Pt[], mag: number): Run[] {
  const runs: Run[] = [];
  for (let i = 0; i < v.length - 1;) {
    const jl = lineEnd(v, i, mag), ja = arcEnd(v, i);
    if (ja > jl) { runs.push({ kind: 'arc', pts: v.slice(i, ja + 1) }); i = ja; }
    else { runs.push({ kind: 'line', pts: v.slice(i, jl + 1) }); i = jl; }
  }
  return runs;
}

/**
 * The curves for body edges, with the short pieces of one outline merged: edges that are single straight pieces and meet end to end (a vertex with
 * exactly two of them continues the outline) are fitted as lines, arcs and circles by `segmentPolyline`. Every other edge is classified on its own.
 * Same order as `edges` is not kept: merged outlines come where their first edge was.
 */
export function curvesOfEdges(frame: PlaneFrame3, edges: BodyEdge[]): Array<Projected | null> {
  type P = { i: number; a: Pt; b: Pt; ka: string; kb: string };
  const pieces: P[] = [];
  const out: Array<Array<Projected | null>> = edges.map(() => []);
  const grid = new Map<string, string>();   // a vertex's cell to the key of the first vertex seen there, so near-equal ends share one key
  const keyOf = (p: Pt): string => {
    const cx = Math.round(p.x / 1e-5), cy = Math.round(p.y / 1e-5);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = grid.get(`${cx + dx}:${cy + dy}`); if (k) return k; }
    const k = `${cx}:${cy}`;
    grid.set(k, k);
    return k;
  };
  edges.forEach((e, i) => {
    const c = edgeCurve(frame, e);
    if (c?.kind === 'line' && !e.exact) { const a = c.a, b = c.b; pieces.push({ i, a, b, ka: keyOf(a), kb: keyOf(b) }); }
    else out[i] = [c];
  });
  const at = new Map<string, P[]>();
  for (const p of pieces) for (const k of new Set([p.ka, p.kb])) at.set(k, [...(at.get(k) ?? []), p]);
  const done = new Set<P>();
  const walk = (start: P, fromKey: string): { pts: Pt[]; members: P[]; closed: boolean } => {
    const members = [start];
    done.add(start);
    const pts: Pt[] = [fromKey === start.ka ? start.a : start.b];
    let cur = start, key = fromKey;
    for (;;) {
      const far = key === cur.ka ? cur.kb : cur.ka;
      pts.push(far === cur.ka ? cur.a : cur.b);
      const here = at.get(far) ?? [];
      const nxt = here.length === 2 ? here.find((q) => q !== cur) : undefined;
      if (!nxt || nxt.ka === nxt.kb) return { pts, members, closed: false };
      if (nxt === start) { pts.pop(); return { pts, members, closed: true }; }
      if (done.has(nxt)) return { pts, members, closed: false };
      done.add(nxt); members.push(nxt);
      cur = nxt; key = far;
    }
  };
  const loose = pieces.filter((p) => (at.get(p.ka) ?? []).length !== 2 || (at.get(p.kb) ?? []).length !== 2 || p.ka === p.kb);
  const chains: Array<{ pts: Pt[]; members: P[]; closed: boolean }> = [];
  for (const p of loose) {
    if (done.has(p)) continue;
    const endKey = (at.get(p.ka) ?? []).length !== 2 ? p.ka : p.kb;
    chains.push(walk(p, endKey));
  }
  for (const p of pieces) if (!done.has(p)) chains.push(walk(p, p.ka));
  for (const ch of chains) {
    const first = ch.members.reduce((m, q) => Math.min(m, q.i), Infinity);
    if (ch.members.length < 3) { for (const q of ch.members) out[q.i] = [{ kind: 'line', a: q.a, b: q.b }]; continue; }
    const curves = segmentPolyline(ch.pts, ch.closed);
    for (const q of ch.members) out[q.i] = [];
    out[first] = curves;
  }
  return out.flat();
}

/** The edges chosen by `selection`: keys of edges, plus the boundary edges of any face named in it. */
export function edgesFor(edges: BodyEdge[], selection: string[]): BodyEdge[] {
  const sel = new Set(selection);
  return edges.filter((e) => (e.key !== undefined && sel.has(e.key)) || (e.faces ?? []).some((f) => sel.has(f)));
}

/** `ids` is every entity that now stands for the edges: the ones added and the ones that were already there. */
export type ProjectRes = { draft: SketchDraft; added: string[]; ids: string[]; existing: number; skipped: number };

const samePt = (a: Pt, b: Pt) => dist(a, b) <= 1e-6;

/** The projected entity already at this place (same kind, same fixed points), if any. */
function findExisting(draft: SketchDraft, c: Projected): string | null {
  for (const e of draft.entities) {
    if (!e.ext) continue;
    if (c.kind === 'spline' && e.type === 'spline') {
      const q = (Array.isArray(e.pts) ? e.pts : []).map((id) => ptOf(draft, String(id)));
      if (q.length === c.pts.length && q.every((a, i) => a && samePt(a, c.pts[i]))) return e.id;
    } else if (c.kind === 'line' && e.type === 'line') {
      const a = ptOf(draft, String(e.p1)), b = ptOf(draft, String(e.p2));
      if (a && b && ((samePt(a, c.a) && samePt(b, c.b)) || (samePt(a, c.b) && samePt(b, c.a)))) return e.id;
    } else if (c.kind === 'circle' && e.type === 'circle') {
      const m = ptOf(draft, String(e.c));
      if (m && samePt(m, c.c) && Math.abs(Number(e.r) - c.r) <= 1e-6) return e.id;
    } else if (c.kind === 'arc' && e.type === 'arc') {
      const m = ptOf(draft, String(e.c)), a = ptOf(draft, String(e.p1)), b = ptOf(draft, String(e.p2));
      if (m && a && b && samePt(m, c.c) && samePt(a, c.p1) && samePt(b, c.p2)) return e.id;
    }
  }
  return null;
}

/** The curve an edge projects to: the exact source spline when the edge has one, else the tessellation recognised as a line, arc, circle or fit spline. */
export function edgeCurve(frame: PlaneFrame3, edge: BodyEdge): Projected | null {
  if (edge.exact && edge.exact.pts.length >= 3 && edge.exact.pieces === 1) return { kind: 'spline', pts: flatten(frame, edge.exact.pts).pts, closed: edge.exact.closed };
  return classifyCurve(flatten(frame, edge.pts).pts);
}

/** Add the projection of `edges` onto the plane of `frame` to the draft. */
export function projectEdges(draft: SketchDraft, frame: PlaneFrame3, edges: BodyEdge[], opts: { construction?: boolean } = {}): ProjectRes {
  return projectCurves(draft, curvesOfEdges(frame, edges), opts);
}

/** Add reference curves (already flattened; null = nothing to project) as fixed geometry: construction unless `opts.construction` is false (then a real outline that an extrude can use). */
export function projectCurves(draft: SketchDraft, curves: Array<Projected | null>, opts: { construction?: boolean } = {}): ProjectRes {
  let d = draft;
  const added: string[] = [];
  const ids: string[] = [];
  let existing = 0, skipped = 0;
  const fixedPoint = (at: Pt): string => {
    const near = d.points.find((p) => p.fixed && Math.hypot(p.x - at.x, p.y - at.y) <= TOL);
    if (near) return near.id;
    const r = withPoint(d, at);
    d = { ...r.draft, points: r.draft.points.map((p) => (p.id === r.id ? { ...p, fixed: true } : p)) };
    return r.id;
  };
  const flag = opts.construction === false ? { ext: true } : { construction: true, ext: true };
  for (const c of curves) {
    if (!c) { skipped++; continue; }
    const had = findExisting(d, c);
    if (had) {
      // converting an edge that was projected as reference earlier: it becomes real outline (extrudable) instead of being refused as a duplicate
      const old = d.entities.find((x) => x.id === had);
      if (opts.construction === false && old?.construction) {
        d = { ...d, entities: d.entities.map((x) => (x.id === had ? { ...x, construction: false } : x)) };
        added.push(had); ids.push(had); continue;
      }
      existing++; ids.push(had); continue;
    }
    let fields: Record<string, unknown>;
    switch (c.kind) {
      case 'line': fields = { type: 'line', p1: fixedPoint(c.a), p2: fixedPoint(c.b), ...flag }; break;
      case 'circle': fields = { type: 'circle', c: fixedPoint(c.c), r: c.r, ...flag }; break;
      case 'arc': fields = { type: 'arc', c: fixedPoint(c.c), p1: fixedPoint(c.p1), p2: fixedPoint(c.p2), ...flag }; break;
      default: fields = { type: 'spline', pts: c.pts.map(fixedPoint), ...(c.closed ? { closed: true } : {}), ...flag };
    }
    const e = withEntity(d, fields);
    d = e.draft; added.push(e.id); ids.push(e.id);
  }
  return { draft: d, added, ids, existing, skipped };
}

// ---------------------------------------------------------------- reference chains

const rkey = (p: Pt) => `${Math.round(p.x * 1e4)}:${Math.round(p.y * 1e4)}`;

/**
 * The reference outline an edge belongs to: the edges that lie in the same plane parallel to the sketch plane and
 * join it end to end (a vertex with exactly two of them continues the chain; a branch or an open end stops it).
 * Returned in walking order, each as the flattened polyline oriented along the walk.
 */
export function referenceChain(env: ToolEnv, edge: BodyEdge): Array<{ edge: BodyEdge; pts: Pt[]; exact?: Pt[]; closed?: boolean; whole?: boolean }> {
  if (!env.body) return [];
  type Piece = { edge: BodyEdge; pts: Pt[]; off: number };
  const all: Piece[] = [];
  let seed: Piece | null = null;
  for (const e of env.body.edges) {
    const f = flatten(env.body.frame, e.pts);
    if (f.pts.length < 2 || !classifyCurve(f.pts)) continue;
    const piece = { edge: e, pts: f.pts, off: f.off };
    all.push(piece);
    if (e === edge) seed = piece;
  }
  if (!seed) return [];
  const s0 = seed;
  const group = all.filter((p) => Math.abs(p.off - s0.off) <= 1e-4);
  const ends = (p: Piece) => [rkey(p.pts[0]), rkey(p.pts[p.pts.length - 1])];
  const at = new Map<string, Piece[]>();
  for (const p of group) for (const k of new Set(ends(p))) at.set(k, [...(at.get(k) ?? []), p]);
  const closedSelf = (p: Piece) => ends(p)[0] === ends(p)[1];
  if (closedSelf(s0)) {
    const ex = s0.edge.exact;
    return [{ edge: s0.edge, pts: s0.pts, ...(ex && ex.pts.length >= 3 && ex.pieces === 1 ? { exact: flatten(env.body.frame, ex.pts).pts, closed: ex.closed } : {}) }];
  }
  // grow both ways from the seed
  function walkFrom(startPiece: Piece, farKey: string, seen: Set<Piece>): Array<{ edge: BodyEdge; pts: Pt[] }> {
    const out: Array<{ edge: BodyEdge; pts: Pt[] }> = [];
    let cur = startPiece, key = farKey;
    for (;;) {
      const here = at.get(key) ?? [];
      if (here.length !== 2) break;
      const nxt = here.find((p) => p !== cur);
      if (!nxt || seen.has(nxt) || closedSelf(nxt)) break;
      seen.add(nxt);
      const st = ends(nxt)[0] === key;
      out.push({ edge: nxt.edge, pts: st ? nxt.pts : [...nxt.pts].reverse() });
      key = st ? ends(nxt)[1] : ends(nxt)[0];
      cur = nxt;
    }
    return out;
  }
  const seenAll = new Set<Piece>([s0]);
  const fwd = walkFrom(s0, ends(s0)[1], seenAll);
  const back = walkFrom(s0, ends(s0)[0], seenAll).map((x) => ({ edge: x.edge, pts: [...x.pts].reverse() })).reverse();
  const walked = [...back, { edge: s0.edge, pts: s0.pts }, ...fwd];
  const ex = s0.edge.exact;
  // every piece of a split closed outline shares the one exact spline; it stands for the chain only when the chain is all of them
  if (ex && ex.pts.length >= 3 && ex.pieces === walked.length && walked.every((w) => w.edge.exact === ex))
    return walked.map((w) => ({ ...w, exact: flatten(env.body!.frame, ex.pts).pts, closed: ex.closed, whole: true }));
  return walked;
}

/** The curves that stand for a reference chain: each edge on its own, except that two or more free-form pieces are
 *  joined into one spline (a closed one when the outline closes), so a smooth outline made of several kernel edges is
 *  one curve that can be offset. */
export function chainCurves(chain: Array<{ pts: Pt[]; exact?: Pt[]; closed?: boolean; whole?: boolean }>): Array<Projected | null> {
  if (chain.length >= 2 && chain[0].exact && chain.every((c) => c.whole)) return [{ kind: 'spline', pts: chain[0].exact, closed: chain[0].closed === true }];
  const each = chain.map((c) => (c.exact ? { kind: 'spline' as const, pts: c.exact, closed: c.closed === true } : classifyCurve(c.pts)));
  // consecutive straight pieces (a tessellated outline) are fitted as lines, arcs and a circle
  if (chain.length >= 3 && each.every((c) => c?.kind === 'line')) {
    const pts = chain.map((c) => c.pts[0]);
    const lastP = chain[chain.length - 1].pts[chain[chain.length - 1].pts.length - 1];
    const closedLoop = dist(lastP, pts[0]) <= 1e-6;
    return segmentPolyline(closedLoop ? pts : [...pts, lastP], closedLoop);
  }
  if (chain.length < 2 || !each.every((c) => c?.kind === 'spline')) return each;
  const merged: Pt[] = [];
  for (const c of chain) for (const p of c.pts) if (!merged.length || dist(p, merged[merged.length - 1]) > 1e-9) merged.push(p);
  return [classifyCurve(merged, 48)];
}

// ---------------------------------------------------------------- the tool

export function shapesOf(c: Projected): PreviewShape[] {
  const poly = (pts: Pt[], closed: boolean): PreviewShape[] => pts.slice(0, closed ? pts.length : -1).map((p, i) => ({ kind: 'line' as const, a: p, b: pts[(i + 1) % pts.length] }));
  if (c.kind === 'line') return [{ kind: 'line', a: c.a, b: c.b }];
  if (c.kind === 'circle') return [{ kind: 'circle', c: c.c, r: c.r }];
  if (c.kind === 'spline') return poly(c.pts, c.closed);
  const a0 = angleOf({ x: c.p1.x - c.c.x, y: c.p1.y - c.c.y });
  const sw = wrap(angleOf({ x: c.p2.x - c.c.x, y: c.p2.y - c.c.y }) - a0) || TAU;
  const n = Math.max(2, Math.ceil((24 * sw) / TAU));
  const pts = Array.from({ length: n + 1 }, (_, i) => ({ x: c.c.x + c.r * Math.cos(a0 + (sw * i) / n), y: c.c.y + c.r * Math.sin(a0 + (sw * i) / n) }));
  return poly(pts, false);
}

function distToPolyline(p: Pt, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}

/** The body edge whose projection is nearest `at` (within `tol`); among ties, the one nearest the plane. */
export function edgeNear(env: ToolEnv, at: Pt): BodyEdge | null {
  if (!env.body) return null;
  const tol = env.tol ?? 0;
  let best: { e: BodyEdge; d: number; off: number } | null = null;
  for (const e of env.body.edges) {
    const f = flatten(env.body.frame, e.pts);
    const d = distToPolyline(at, f.pts);
    if (d > tol) continue;
    if (!classifyCurve(f.pts)) continue;
    if (!best || d < best.d - tol * 0.05 || (Math.abs(d - best.d) <= tol * 0.05 && f.off < best.off)) best = { e, d, off: f.off };
  }
  return best?.e ?? null;
}

/** What a click on a body edge gives another tool (Dimension): the edge's projection as a fixed reference entity in the
 *  sketch (found when it is already there, added when not, so it is never duplicated), or why there is nothing to use.
 *  `none`: no body edge under the pointer. `squareOn`: one is, but it is square-on to the plane and projects to a point. */
export type EdgePick = { draft: SketchDraft; id: string } | { none: true } | { squareOn: true };
export function projectEdgeAt(draft: SketchDraft, env: ToolEnv | undefined, at: Pt): EdgePick {
  if (!env?.body) return { none: true };
  const e = edgeNear(env, at);
  if (e) {
    const r = projectEdges(draft, env.body.frame, [e]);
    return r.ids.length ? { draft: r.draft, id: r.ids[0] } : { none: true };
  }
  const tol = env.tol ?? 0;
  const under = env.body.edges.some((x) => distToPolyline(at, flatten(env.body!.frame, x.pts).pts) <= tol);
  return under ? { squareOn: true } : { none: true };
}

export type ProjectState = Record<string, never>;
const view = (draft: SketchDraft, hint?: string, preview: PreviewShape[] = [], fields: FieldSpec[] = []): ToolOutput<ProjectState> =>
  ({ state: {}, draft, preview, fields, ...(hint ? { hint } : {}) });

/** What Enter would add: the pre-selected edges that are not in the sketch yet. While there is something pending it is
 *  always previewed, which also tells the app the tool is mid-action, so Enter reaches the tool instead of confirming the sketch. */
function pending(env: ToolEnv, draft: SketchDraft): PreviewShape[] {
  if (!env.body || !env.selection?.length) return [];
  return edgesFor(env.body.edges, env.selection).flatMap((e) => {
    const c = edgeCurve(env.body!.frame, e);
    return c && !findExisting(draft, c) ? shapesOf(c) : [];
  });
}

const after = (env: ToolEnv, r: ProjectRes): ToolOutput<ProjectState> => {
  const left = pending(env, r.draft);
  const hint = r.added.length ? undefined : r.existing ? 'app.sketch.hint.alreadyProjected' : 'app.sketch.hint.nothingProjected';
  return view(r.draft, hint ?? (left.length ? 'app.sketch.hint.projectSelection' : undefined), left);
};

/** `construction: false` makes the "Convert edges" tool: the same picking, but the copies are real, fixed outline that an extrude can use, not dashed reference. */
const makeProjectTool = (id: string, construction: boolean): Tool<ProjectState> => ({
  id,
  start: () => ({}),
  step(_state, ev, draft, _settings, env) {
    if (!env?.body) return view(draft, ev.type === 'click' || (ev.type === 'key' && ev.key === 'Enter') ? 'app.sketch.hint.noBody' : undefined);
    switch (ev.type) {
      case 'move': {
        const e = edgeNear(env, ev.at);
        const c = e ? edgeCurve(env.body.frame, e) : null;
        if (c) return view(draft, undefined, shapesOf(c));
        const left = pending(env, draft);
        return view(draft, left.length ? 'app.sketch.hint.projectSelection' : undefined, left);
      }
      case 'click': {
        const e = edgeNear(env, ev.at);
        if (!e) return view(draft, 'app.sketch.hint.pickBodyEdge', pending(env, draft));
        return after(env, projectEdges(draft, env.body.frame, [e], { construction }));
      }
      case 'key': {
        if (ev.key !== 'Enter') return view(draft, undefined, pending(env, draft));
        const edges = edgesFor(env.body.edges, env.selection ?? []);
        if (!edges.length) return view(draft, 'app.sketch.hint.nothingSelected');
        return after(env, projectEdges(draft, env.body.frame, edges, { construction }));
      }
      default:
        return view(draft, undefined, pending(env, draft));
    }
  },
});

export const projectTool = makeProjectTool('project', true);
