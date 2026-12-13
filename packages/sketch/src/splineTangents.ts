/**
 * Tangent handles of a fit spline. A fit spline passes through its points; the kernel lets each point carry a tangent:
 * `tangents: [{ p: <fit point id>, d: [dx, dy] }]` on the spline entity, `d` the curve's first derivative at that point with respect to
 * chord length (|d| = 1 is natural speed). A point without an entry keeps the natural tangent, which the kernel reports for every fit point as
 * `fitTangents: [[dx, dy], ...]` (in `pts` order) on the solved entity.
 *
 * Here: reading and writing the entries, the handle of a fit point (a spot beside the point, `HANDLE_SCALE` times the tangent), and the tangent
 * a dragged handle means. Pure; the drawing and the dragging are the app's.
 */
import { fitCurve } from './tools/splineMath';
import type { DraftEntity, SketchDraft } from './types';

export type Vec2 = [number, number];
export interface TangentEntry { p: string; d: Vec2 }

/** A handle sits at this fraction of the spline's mean chord, per unit of tangent length (a natural tangent puts it about a quarter of a span out). */
export const HANDLE_FRACTION = 0.25;
/** The scale used when a spline has no length to measure from (mm per unit of tangent). */
export const HANDLE_SCALE = 10;
/** A tangent shorter than this is none: dragging a handle onto its point does not make a zero tangent. */
export const MIN_TANGENT = 1e-6;

const isVec = (d: unknown): d is Vec2 => Array.isArray(d) && d.length === 2 && d.every((x) => typeof x === 'number' && Number.isFinite(x));

/** The tangent entries of a spline entity, read defensively (a malformed or repeated entry is skipped). */
export function tangentsOf(e: DraftEntity | undefined): TangentEntry[] {
  const raw = (e as { tangents?: unknown } | undefined)?.tangents;
  if (!Array.isArray(raw)) return [];
  const out: TangentEntry[] = [];
  for (const t of raw as Array<{ p?: unknown; d?: unknown }>) {
    if (!t || typeof t.p !== 'string' || !isVec(t.d) || out.some((o) => o.p === t.p)) continue;
    out.push({ p: t.p, d: [t.d[0], t.d[1]] });
  }
  return out;
}

/** The draft with the tangent of fit point `pointId` of spline `id` set to `d`, or removed (back to the natural one) when `d` is null or too short. */
export function withTangent(draft: SketchDraft, id: string, pointId: string, d: Vec2 | null): SketchDraft {
  const e = draft.entities.find((x) => x.id === id);
  if (!e || e.type !== 'spline' || !(e.pts as string[]).includes(pointId)) return draft;
  const keep = tangentsOf(e).filter((t) => t.p !== pointId);
  const next = d && isVec(d) && Math.hypot(d[0], d[1]) >= MIN_TANGENT ? [...keep, { p: pointId, d: [d[0], d[1]] as Vec2 }] : keep;
  // entries stay in the order of the points, so the file does not change when a handle is dragged twice
  const order = (e.pts as string[]);
  next.sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p));
  const { tangents: _old, ...rest } = e as DraftEntity & { tangents?: unknown };
  const entity = (next.length ? { ...rest, tangents: next } : rest) as DraftEntity;
  return { ...draft, entities: draft.entities.map((x) => (x.id === id ? entity : x)) };
}

/** The natural tangent of fit point `i` estimated from its neighbours (chord-length central difference), for when the kernel did not report `fitTangents`. */
export function naturalTangent(pts: ReadonlyArray<{ x: number; y: number }>, i: number, closed: boolean): Vec2 {
  const n = pts.length;
  const prev = i > 0 ? pts[i - 1] : closed ? pts[n - 1] : null;
  const next = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
  const a = prev ?? pts[i], b = next ?? pts[i];
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (len < 1e-12) return [1, 0];
  return [dx / len, dy / len];   // unit speed: the direction of the chord through the neighbours
}

/** Sketch units a handle sits from its point per unit of tangent length: a fraction of the spline's mean chord, so the handles of a small spline are small. */
export function handleScale(draft: SketchDraft, id: string): number {
  const e = draft.entities.find((x) => x.id === id);
  if (!e || e.type !== 'spline') return HANDLE_SCALE;
  const pts = (e.pts as string[]).map((p) => draft.points.find((q) => q.id === p)).filter((q): q is NonNullable<typeof q> => !!q);
  let len = 0, n = 0;
  for (let i = 1; i < pts.length; i++) { len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); n++; }
  const mean = n ? len / n : 0;
  return mean > 1e-9 ? mean * HANDLE_FRACTION : HANDLE_SCALE;
}

export interface TangentHandle {
  /** the fit point and the spot of its handle, in sketch units */
  point: string; at: { x: number; y: number }; handle: { x: number; y: number };
  /** the tangent the handle shows (the entry, else the kernel's `fitTangents`, else an estimate) and whether it was set by the user */
  d: Vec2; set: boolean;
}

/** The handles of spline `id`: one per fit point. `fit` is the kernel's `fitTangents` of that spline when it gave them. */
export function handlesOf(draft: SketchDraft, id: string, fit?: ReadonlyArray<Vec2> | null): TangentHandle[] {
  const e = draft.entities.find((x) => x.id === id);
  if (!e || e.type !== 'spline') return [];
  const ids = e.pts as string[];
  const pts = ids.map((p) => draft.points.find((q) => q.id === p));
  if (pts.some((p) => !p)) return [];
  const set = new Map(tangentsOf(e).map((t) => [t.p, t.d] as const));
  const closed = e.closed === true;
  const k = handleScale(draft, id);
  return ids.map((p, i) => {
    const q = pts[i]!;
    const d = set.get(p) ?? (fit && isVec(fit[i]) ? fit[i] : naturalTangent(pts as Array<{ x: number; y: number }>, i, closed));
    return { point: p, at: { x: q.x, y: q.y }, handle: { x: q.x + d[0] * k, y: q.y + d[1] * k }, d: [d[0], d[1]], set: set.has(p) };
  });
}

/** The tangent a handle dragged to `to` means for the fit point at `at` (`scale` from `handleScale`). */
export const tangentFromHandle = (at: { x: number; y: number }, to: { x: number; y: number }, scale: number): Vec2 => [(to.x - at.x) / scale, (to.y - at.y) / scale];

/** Ids of the handle points shown in the view: `~tan:<spline id>:<fit point id>`. They exist only on screen, never in the document. */
export const TAN_PREFIX = '~tan:';
export const handlePointId = (spline: string, point: string): string => `${TAN_PREFIX}${spline}:${point}`;
export function parseHandlePoint(id: string): { spline: string; point: string } | null {
  if (!id.startsWith(TAN_PREFIX)) return null;
  const rest = id.slice(TAN_PREFIX.length), at = rest.indexOf(':');
  return at > 0 && at < rest.length - 1 ? { spline: rest.slice(0, at), point: rest.slice(at + 1) } : null;
}

/** The sketch as the view draws it: the same plus, for every spline, a handle point and a thin construction line to it from each fit point. */
export function withHandleShapes(sketch: SketchDraft, fit: Record<string, ReadonlyArray<Vec2> | null> | undefined): SketchDraft {
  const points = [...sketch.points], entities = [...sketch.entities];
  for (const e of sketch.entities) {
    if (e.type !== 'spline') continue;
    for (const h of handlesOf(sketch, e.id, fit?.[e.id] ?? null)) {
      const id = handlePointId(e.id, h.point);
      points.push({ id, x: h.handle.x, y: h.handle.y });
      entities.push({ id: `${id}:arm`, type: 'line', p1: h.point, p2: id, construction: true, handleArm: true } as never);
    }
  }
  return { ...sketch, points, entities };
}

/** The handle (of the spline's handles) within `tol` of `at`, nearest first; null when none. */
export function handleAt(handles: ReadonlyArray<TangentHandle>, at: { x: number; y: number }, tol: number): TangentHandle | null {
  let best: TangentHandle | null = null, bd = tol;
  for (const h of handles) { const d = Math.hypot(h.handle.x - at.x, h.handle.y - at.y); if (d <= bd) { best = h; bd = d; } }
  return best;
}

/**
 * Derivatives (w.r.t. chord length) of the C2 fit through `p` when some points carry a tangent: a fixed derivative at those points, C2 at the others,
 * natural ends (open) or periodic (closed). This is what the kernel builds, so the drawn curve is the one that gets extruded. `fixed[i]` is the
 * tangent of point i or null. Open: 2 or more points; closed: 3 or more.
 */
export function fitDerivatives(p: ReadonlyArray<{ x: number; y: number }>, closed: boolean, fixed: ReadonlyArray<Vec2 | null>): Vec2[] {
  const o = p.length;
  const spans = closed ? o : o - 1;
  const h = Array.from({ length: spans }, (_, i) => Math.max(Math.hypot(p[(i + 1) % o].x - p[i].x, p[(i + 1) % o].y - p[i].y), 1e-12));
  const slope = (i: number, c: 'x' | 'y'): number => (p[(i + 1) % o][c] - p[i][c]) / h[i];
  const out: Vec2[] = Array.from({ length: o }, () => [0, 0] as Vec2);
  for (const c of ['x', 'y'] as const) {
    const k = c === 'x' ? 0 : 1;
    const a = Array.from({ length: o }, () => new Array<number>(o + 1).fill(0));
    for (let i = 0; i < o; i++) {
      const f = fixed[i];
      if (f) { a[i][i] = 1; a[i][o] = f[k]; continue; }
      if (!closed && i === 0) { a[i][0] = 2; a[i][1] = 1; a[i][o] = 3 * slope(0, c); continue; }
      if (!closed && i === o - 1) { a[i][o - 2] = 1; a[i][o - 1] = 2; a[i][o] = 3 * slope(o - 2, c); continue; }
      const m = (i + o - 1) % o, n = (i + 1) % o;
      const hp = h[m], hn = h[i];
      a[i][m] += hn; a[i][i] += 2 * (hp + hn); a[i][n] += hp;
      a[i][o] = 3 * (hn * slope(m, c) + hp * slope(i, c));
    }
    // Gauss-Jordan with partial pivoting
    for (let s = 0; s < o; s++) {
      let piv = s;
      for (let r = s + 1; r < o; r++) if (Math.abs(a[r][s]) > Math.abs(a[piv][s])) piv = r;
      [a[s], a[piv]] = [a[piv], a[s]];
      const d = a[s][s];
      if (Math.abs(d) < 1e-300) continue;
      for (let r = 0; r < o; r++) { if (r === s) continue; const f = a[r][s] / d; if (f !== 0) for (let q = s; q <= o; q++) a[r][q] -= f * a[s][q]; }
    }
    for (let i = 0; i < o; i++) out[i][k] = Math.abs(a[i][i]) > 1e-300 ? a[i][o] / a[i][i] : 0;
  }
  return out;
}

/** Samples of the cubic Hermite curve through `p` with derivatives `m` (chord-length parameter), `perSpan` samples per span, ends included. */
export function hermiteSamples(p: ReadonlyArray<{ x: number; y: number }>, m: ReadonlyArray<Vec2>, closed: boolean, perSpan: number): Array<{ x: number; y: number }> {
  const o = p.length;
  const spans = closed ? o : o - 1;
  const out: Array<{ x: number; y: number }> = [];
  for (let s = 0; s < spans; s++) {
    const n = (s + 1) % o;
    const h = Math.max(Math.hypot(p[n].x - p[s].x, p[n].y - p[s].y), 1e-12);
    for (let j = 0; j < perSpan; j++) {
      if (j === 0) { out.push({ x: p[s].x, y: p[s].y }); continue; }
      const t = j / perSpan, t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      out.push({
        x: h00 * p[s].x + h10 * h * m[s][0] + h01 * p[n].x + h11 * h * m[n][0],
        y: h00 * p[s].y + h10 * h * m[s][1] + h01 * p[n].y + h11 * h * m[n][1],
      });
    }
  }
  out.push({ x: p[closed ? 0 : o - 1].x, y: p[closed ? 0 : o - 1].y });
  return out;
}

/**
 * The curve to draw for fit spline entity `e` through `ps` (its points in `pts` order): `fitCurve` when no point carries a tangent, else the C2 curve with the
 * tangents held. Same samples-per-span as `fitCurve`. Empty when the spline is invalid.
 */
export function splineSamples(e: DraftEntity | undefined, pointIds: ReadonlyArray<string>, ps: ReadonlyArray<{ x: number; y: number }>, closed: boolean, perSpan: number): Array<{ x: number; y: number }> {
  const t = tangentsOf(e);
  if (!t.length || ps.length !== pointIds.length) return fitCurve(ps as never, closed, perSpan);
  const fixed = pointIds.map((id) => t.find((x) => x.p === id)?.d ?? null);
  // repeated points are dropped as the kernel drops them (a dropped point's tangent goes with it)
  const keep: number[] = [];
  for (let i = 0; i < ps.length; i++) { const q = ps[keep[keep.length - 1]]; if (!q || Math.hypot(ps[i].x - q.x, ps[i].y - q.y) > 1e-9) keep.push(i); }
  if (closed && keep.length > 2) { const f = ps[keep[0]], l = ps[keep[keep.length - 1]]; if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-12) keep.pop(); }
  const p = keep.map((i) => ps[i]);
  if (p.length < 2 || (closed && p.length < 3)) return [];
  const m = fitDerivatives(p, closed, keep.map((i) => fixed[i]));
  return hermiteSamples(p, m, closed, perSpan);
}
