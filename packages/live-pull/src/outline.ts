// Curves of a sketch as short straight pieces, and whether outlines run into each other.
import { piece } from './pieces';
import type { Ent } from './solve2d';
import type { Feat, V2 } from './types';

/** One straight side and the way it is pulled. */
export interface SideRef { sketch: string; id: string; n: V2 }

export const dot2 = (a: V2, b: V2): number => a[0] * b[0] + a[1] * b[1];

/** Points along an open curve (its own points for a spline), or null. */
export function sampled(e: Ent, at: Map<string, V2>): V2[] | null {
  if (e.type === 'spline' || e.type === 'cvspline') { const p = (e.pts ?? []).map((k: string) => at.get(k)); return e.closed || p.length < 2 || p.some((x: unknown) => !x) ? null : (p as V2[]); }
  const a = at.get(e.p1), b = at.get(e.p2);
  if (!a || !b) return null;
  if (e.type === 'line') return [a, b];
  const c = e.type === 'arc' ? at.get(e.c) : undefined;
  if (!c) return null;
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]), s = Math.atan2(a[1] - c[1], a[0] - c[0]);
  let w = Math.atan2(b[1] - c[1], b[0] - c[0]) - s;
  if (w <= 1e-12) w += 2 * Math.PI;                                // arcs run counter-clockwise
  const k = Math.max(2, Math.ceil(w / 0.35));
  return Array.from({ length: k + 1 }, (_, i): V2 => (i === 0 ? a : i === k ? b : [c[0] + r * Math.cos(s + (w * i) / k), c[1] + r * Math.sin(s + (w * i) / k)]));
}

/** Out of the way a side is pulled: the same way for a side walked in the same sense (inside on the left). */
export function sideFrame(pts: V2[], n: V2): (other: V2[]) => V2 {
  const left = (p: V2[]): V2 => { const d: V2 = [p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1]], l = Math.hypot(d[0], d[1]) || 1; return [-d[1] / l, d[0] / l]; };
  const s = Math.sign(dot2(left(pts), n)) || 1;
  return (other) => { const m = left(other); return [m[0] * s, m[1] * s]; };
}

interface Piece { e: string; a: V2; b: V2 }
function pieces(sk: Feat, only?: Set<string>): Piece[] {
  const at = new Map((sk.points as Array<{ id: string; x: number; y: number }>).map((p) => [p.id, [p.x, p.y] as V2])), out: Piece[] = [];
  for (const e of (sk.entities ?? []) as Ent[]) {
    if (e.construction || (only && !only.has(e.id))) continue;
    if (e.type === 'circle') { const c = at.get(e.c); if (c) for (let i = 0; i < 24; i++) { const p = (k: number): V2 => [c[0] + e.r * Math.cos((k * Math.PI) / 12), c[1] + e.r * Math.sin((k * Math.PI) / 12)]; out.push({ e: e.id, a: p(i), b: p(i + 1) }); } continue; }
    const p = sampled(e, at);
    for (let i = 1; i < (p?.length ?? 0); i++) out.push({ e: e.id, a: p![i - 1], b: p![i] });
  }
  return out;
}
const side = (a: V2, b: V2, p: V2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
/** The pieces cross, or one ends on the other. */
function meet(p: Piece, q: Piece): boolean {
  if (Math.max(p.a[0], p.b[0]) < Math.min(q.a[0], q.b[0]) - 1e-6 || Math.max(q.a[0], q.b[0]) < Math.min(p.a[0], p.b[0]) - 1e-6 || Math.max(p.a[1], p.b[1]) < Math.min(q.a[1], q.b[1]) - 1e-6 || Math.max(q.a[1], q.b[1]) < Math.min(p.a[1], p.b[1]) - 1e-6) return false;
  const lp = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), lq = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), e1 = 1e-6 * lp, e2 = 1e-6 * lq;
  const s1 = side(p.a, p.b, q.a), s2 = side(p.a, p.b, q.b), s3 = side(q.a, q.b, p.a), s4 = side(q.a, q.b, p.b);
  return !((s1 > e1 && s2 > e1) || (s1 < -e1 && s2 < -e1) || (s3 > e2 && s4 > e2) || (s3 < -e2 && s4 < -e2));
}
const found = new WeakMap<object, Set<string>>();
function meetings(sk: Feat, only?: Set<string>): Set<string> {
  // by where they begin along x: only those that begin before a piece ends, and not further back than the longest one, can meet it
  const x0 = (p: Piece): number => Math.min(p.a[0], p.b[0]), x1 = (p: Piece): number => Math.max(p.a[0], p.b[0]);
  const all = pieces(sk).map((p) => ({ p, x0: x0(p) - 1e-6, x1: x1(p) + 1e-6 })).sort((a, b) => a.x0 - b.x0), out = new Set<string>();
  const wide = all.reduce((w, q) => Math.max(w, q.x1 - q.x0), 0);
  for (const { p, x0: from, x1: to } of only ? all.filter((x) => only.has(x.p.e)) : all) {
    let i = 0;
    for (let hi = all.length; i < hi;) { const m = (i + hi) >> 1; if (all[m].x0 < from - wide) i = m + 1; else hi = m; }
    for (; i < all.length && all[i].x0 <= to; i++) { const q = all[i].p; if (p.e !== q.e && meet(p, q)) { out.add(`${p.e} ${q.e}`); out.add(`${q.e} ${p.e}`); } }
  }
  return out;
}
/** Do curves of `b` meet that did not in `a`? Only those with a point that moved are looked at. */
export const collides = (a: Feat, b: Feat): boolean => piece(() => meetAnew(a, b));
function meetAnew(a: Feat, b: Feat): boolean {
  let before = found.get(a);
  if (!before) found.set(a, (before = meetings(a)));
  const old = new Map((a.points as Array<{ id: string; x: number; y: number }>).map((p) => [p.id, p])), went = new Set((b.points as Array<{ id: string; x: number; y: number }>).filter((p) => { const o = old.get(p.id); return !o || o.x !== p.x || o.y !== p.y; }).map((p) => p.id));
  const only = new Set(((b.entities ?? []) as Ent[]).filter((e) => [e.p1, e.p2, e.c, ...(e.pts ?? [])].some((p) => went.has(p))).map((e) => e.id));
  for (const m of meetings(b, only)) if (!before.has(m)) return true;
  return false;
}
