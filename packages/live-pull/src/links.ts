// Most constraints of a drawing only say that two coordinates are a fixed step apart: ends that meet, level and upright lines, distances
// along x or y. `Links` ties such coordinates together, so that a solve has one unknown for each bundle and no equation for the tie.

/** One coordinate: the number of its unknown, or -1 and the fixed number `c`. */
export interface Coord { i: number; c: number }
export const GROUND: Coord = { i: -1, c: 0 };
/** `a` minus `b` is `by`. */
export interface Tie { a: Coord; b: Coord; by: number }

/** Two coordinates count as level with each other. */
const LEVEL = 1e-12;

export class Links {
  /** Slot 0 is the paper itself; unknown `i` is slot `i + 1`. */
  private readonly up: Int32Array;
  /** How far a slot lies from the one above it. */
  private readonly off: Float64Array;
  constructor(n: number) { this.up = Int32Array.from({ length: n + 1 }, (_, i) => i); this.off = new Float64Array(n + 1); }

  private top(s: number): number {
    const u = this.up[s];
    if (u === s || this.up[u] === u) return u;
    const t = this.top(u);
    this.off[s] += this.off[u];
    this.up[s] = t;
    return t;
  }
  /** The bundle a coordinate belongs to (0: held to the paper), and its step from it. */
  of(q: Coord): { root: number; by: number } {
    if (q.i < 0) return { root: 0, by: q.c };
    const root = this.top(q.i + 1);
    return { root, by: this.off[q.i + 1] };
  }
  /** `a` minus `b` when that is fixed, else undefined. */
  gap(a: Coord, b: Coord): number | undefined {
    const p = this.of(a), q = this.of(b);
    return p.root === q.root ? p.by - q.by : undefined;
  }
  level(a: Coord, b: Coord): boolean { const g = this.gap(a, b); return g !== undefined && Math.abs(g) <= LEVEL; }
  /** Ties two coordinates. False when they were tied already with another step between them. */
  tie({ a, b, by }: Tie): boolean {
    const p = this.of(a), q = this.of(b);
    if (p.root === q.root) return Math.abs(p.by - q.by - by) <= 1e-7;
    if (p.root === 0) { this.up[q.root] = 0; this.off[q.root] = p.by - q.by - by; } else { this.up[p.root] = q.root; this.off[p.root] = q.by + by - p.by; }
    return true;
  }
}

/** A length as the solver knows it: a radius, or the way from one point to another. */
export type Len = { r: Coord } | { from: [Coord, Coord]; to: [Coord, Coord] };
/** What is known of a length: its value, or that it is `s` times the step from `b` to `a`. */
type Known = { v: number } | { a: Coord; b: Coord; s: number } | null;

export function known(u: Links, l: Len, x: ArrayLike<number>): Known {
  if ('r' in l) { const v = u.gap(l.r, GROUND); return v !== undefined ? { v: v } : { a: l.r, b: GROUND, s: 1 }; }
  const d = [0, 1].map((k) => u.gap(l.to[k], l.from[k]));
  if (d[0] !== undefined && d[1] !== undefined) return { v: Math.hypot(d[0], d[1]) };
  for (const k of [0, 1]) if (d[1 - k] !== undefined && Math.abs(d[1 - k]!) <= LEVEL) {
    const now = at(l.to[k], x) - at(l.from[k], x);
    return Math.abs(now) < 1e-6 ? null : { a: l.to[k], b: l.from[k], s: Math.sign(now) };
  }
  return null;
}
export const at = (q: Coord, x: ArrayLike<number>): number => (q.i < 0 ? q.c : x[q.i]);

/** The tie that makes a length `v`; null when it takes more than a tie. */
export function setLen(u: Links, l: Len, v: number, x: ArrayLike<number>): Tie | null {
  const k = known(u, l, x);
  return k && 'a' in k && (v >= 0 || 'r' in l) ? { a: k.a, b: k.b, by: k.s * v } : null;
}
/** The tie that makes two lengths the same. */
export function sameLen(u: Links, l: Len, m: Len, x: ArrayLike<number>): Tie | null {
  const p = known(u, l, x), q = known(u, m, x);
  if (!p || !q) return null;
  if ('v' in p) return 'v' in q ? null : { a: q.a, b: q.b, by: q.s * p.v };
  if ('v' in q) return { a: p.a, b: p.b, by: p.s * q.v };
  // both open: two ends of them may still stand together
  if (p.s === q.s) { const g = u.gap(p.b, q.b); if (g !== undefined) return { a: p.a, b: q.a, by: g }; const h = u.gap(p.a, q.a); return h === undefined ? null : { a: p.b, b: q.b, by: h }; }
  const g = u.gap(p.b, q.a);
  if (g !== undefined) return { a: p.a, b: q.b, by: g };
  const h = u.gap(p.a, q.b);
  return h === undefined ? null : { a: p.b, b: q.a, by: h };
}
