// Solving the equations of a drawing: the smallest step that meets them all, again and again until they hold (damped Gauss-Newton, as the
// kernel does it). Two things make it quick: only what the change can reach is solved, and coordinates tied to each other (links.ts) are one unknown.
import { Links, type Tie } from './links';

export type X = Float64Array;
export interface Eq {
  deps: number[];
  f: (x: X) => number;
  of?: string;
  /** Marks it while the ones a change reaches are gathered. */
  seen?: number;
  /** What the equation comes to once `u` is known, when that is only a fixed step between two coordinates. */
  tie?: (u: Links, x: X) => Tie | null;
}

export const slopes = (eqs: Eq[], x: X): number[][] => eqs.map((e) => e.deps.map((d) => { const h = 1e-7 * (1 + Math.abs(x[d])), o = x[d]; x[d] = o + h; const p = e.f(x); x[d] = o - h; const n = e.f(x); x[d] = o; return (p - n) / (2 * h); }));
const worst = (q: number[]): number => q.reduce((s, v) => Math.max(s, Math.abs(v)), 0);
const square = (q: number[]): number => q.reduce((s, v) => s + v * v, 0);

let round = 0;
/** The equations that do not hold, and those tied to them. */
function touched(x: X, all: Eq[]): Eq[] | null {
  const queue: Eq[] = [], eqs: Eq[] = [], my = ++round;
  for (const e of all) { const f = Math.abs(e.f(x)); if (!(f < Infinity)) return null; if (f > 1e-10) { e.seen = my; queue.push(e); } }
  if (!queue.length) return eqs;
  const byVar: Eq[][] = Array.from({ length: x.length }, () => []), had = new Uint8Array(x.length);
  for (const e of all) for (const d of e.deps) byVar[d].push(e);
  while (queue.length) {
    const e = queue.pop()!;
    eqs.push(e);
    for (const d of e.deps) if (!had[d]) { had[d] = 1; for (const o of byVar[d]) if (o.seen !== my) { o.seen = my; queue.push(o); } }
  }
  return eqs;
}

/** Takes the ties out of the equations, as long as there are any: one tie can turn the next equation into one. Null when two contradict each other. */
function tied(u: Links, eqs: Eq[], x: X): Eq[] | null {
  for (let left = eqs; ;) {
    const rest: Eq[] = [];
    for (const e of left) { const t = e.tie?.(u, x); if (!t) rest.push(e); else if (!u.tie(t)) return null; }
    if (rest.length === left.length || !rest.length) return rest;
    left = rest;
  }
}

/** Is every coordinate held, so that there is one answer whatever way it is looked for? */
export function held(x: X, all: Eq[]): boolean {
  const u = new Links(x.length), rest = tied(u, all, x);
  if (!rest || rest.length > 400) return false;
  const num = new Map<number, number>(), seen = new Set(all.flatMap((e) => e.deps));
  for (let d = 0; d < x.length; d++) { if (!seen.has(d)) return false; const { root } = u.of({ i: d, c: 0 }); if (root && !num.has(root)) num.set(root, num.size); }
  const n = num.size, J = slopes(rest, x), N = Array.from({ length: n }, () => new Float64Array(n));
  rest.forEach((e, i) => {
    const row = new Map<number, number>();
    e.deps.forEach((d, j) => { const k = num.get(u.of({ i: d, c: 0 }).root); if (k !== undefined) row.set(k, (row.get(k) ?? 0) + J[i][j]); });
    for (const [a, p] of row) for (const [b, q] of row) N[a][b] += p * q;
  });
  // the rank, by taking out the largest one left each time
  for (let left = Array.from({ length: n }, (_, i) => i); left.length;) {
    const p = left.reduce((a, b) => (N[b][b] > N[a][a] ? b : a));
    if (!(N[p][p] > 1e-10)) return false;
    left = left.filter((i) => i !== p);
    for (const i of left) { const q = N[i][p] / N[p][p]; if (q) for (const j of left) N[i][j] -= q * N[p][j]; }
  }
  return true;
}

/** The solution next to `start`, or null. `w`: how easily each unknown gives way. `plain`: without ties, step by step as the kernel goes; in a loose
 * drawing with constraints to spare that ends elsewhere. */
export function solveSystem(start: X, w: number[], all: Eq[], plain = false): X | null {
  const x = start.slice(), eqs = touched(x, all);
  if (!eqs) return null;
  if (!eqs.length) return x;
  const u = new Links(x.length), rest = plain ? eqs : tied(u, eqs, x);
  if (!rest || rest.length > 400) return null;

  // bundles of tied unknowns
  const vars: number[] = [], had = new Uint8Array(x.length), num = new Map<number, number>(), hold: number[] = [];
  for (const e of eqs) for (const d of e.deps) if (!had[d]) { had[d] = 1; vars.push(d); }
  const bundle = new Int32Array(x.length).fill(-1), by = new Float64Array(x.length), gap = new Float64Array(x.length);
  for (const d of vars) {
    const o = u.of({ i: d, c: 0 });
    by[d] = o.by;
    if (!o.root) continue;
    let k = num.get(o.root);
    if (k === undefined) { k = hold.length; num.set(o.root, k); hold.push(0); }
    bundle[d] = k;
    hold[k] += 1 / w[d];
  }
  if (rest.some((e) => e.deps.every((d) => bundle[d] < 0) && !holdsAt(e, x, by))) return null;     // nothing left that could give way
  const open = rest.filter((e) => e.deps.some((d) => bundle[d] >= 0)), groups = apart(open, bundle, hold.length);

  const res = (y: X): number[] => eqs.map((e) => e.f(y));
  let f = res(x), cost = square(f);
  const past: number[] = [];
  for (let it = 0; it < 60 && worst(f) > 1e-10; it++) {
    // each bundle goes to the middle of where its members ask it to be; `gap` is what each one still has to go for that
    // where the constraints only just miss each other it creeps on without an end: that is no place to go
    if (!plain && it >= 6 && cost > 0.3 * past[it - 3]) return null;
    past.push(cost);
    const mid = new Float64Array(hold.length), go = new Float64Array(hold.length);
    for (const d of vars) if (bundle[d] >= 0) mid[bundle[d]] += (x[d] - by[d]) / w[d] / hold[bundle[d]];
    for (const d of vars) gap[d] = (bundle[d] < 0 ? 0 : mid[bundle[d]]) + by[d] - x[d];
    for (const g of groups) if (!step(g, x, gap, bundle, hold, go)) return null;
    let t = 1, ok = false;
    for (let k = 0; k < 12; k++, t /= 2) {
      const n = x.slice();
      for (const d of vars) n[d] += t * (gap[d] + (bundle[d] < 0 ? 0 : go[bundle[d]]));
      const q = res(n), c = square(q);
      if (c < cost) { x.set(n); f = q; cost = c; ok = true; break; }
    }
    if (!ok) break;
  }
  if (!(worst(f) <= 1e-7)) return null;
  for (const d of vars) if (Math.abs(x[d] - start[d]) < 1e-12) x[d] = start[d];        // did not move
  return x;
}
function holdsAt(e: Eq, x: X, by: Float64Array): boolean {
  const old = e.deps.map((d) => x[d]);
  for (const d of e.deps) x[d] = by[d];
  const f = Math.abs(e.f(x));
  e.deps.forEach((d, i) => { x[d] = old[i]; });
  return f <= 1e-7;
}

/** Equations that share no bundle are solved on their own. */
function apart(eqs: Eq[], bundle: Int32Array, n: number): Eq[][] {
  const u = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (u[i] !== i) i = u[i] = u[u[i]]; return i; };
  const first = (e: Eq): number => bundle[e.deps.find((d) => bundle[d] >= 0)!];
  for (const e of eqs) for (const d of e.deps) if (bundle[d] >= 0) u[top(bundle[d])] = top(first(e));
  const out = new Map<number, Eq[]>();
  for (const e of eqs) { const k = top(first(e)), l = out.get(k); if (l) l.push(e); else out.set(k, [e]); }
  return [...out.values()];
}

/** The smallest further step of the bundles that meets the equations, to first order; added to `go`. */
function step(eqs: Eq[], x: X, gap: Float64Array, bundle: Int32Array, hold: number[], go: Float64Array): boolean {
  const m = eqs.length, b = new Float64Array(m), A = new Float64Array(m * m);
  // which equations a bundle is in, and how strongly: row and slope by turns
  const col: number[][] = new Array(hold.length);
  for (let i = 0; i < m; i++) {
    const { f, deps } = eqs[i];
    b[i] = -f(x);
    for (const d of deps) {
      const h = 1e-7 * (1 + Math.abs(x[d])), o = x[d], k = bundle[d];
      x[d] = o + h; const p = f(x);
      x[d] = o - h; const a = (p - f(x)) / (2 * h);
      x[d] = o;
      b[i] -= a * gap[d];
      if (k < 0 || !a) continue;
      const l = (col[k] ??= []);
      if (l.length && l[l.length - 2] === i) l[l.length - 1] += a; else l.push(i, a);
    }
  }
  for (let k = 0; k < col.length; k++) { const l = col[k]; if (l) for (let p = 0; p < l.length; p += 2) { const r = l[p] * m, a = l[p + 1] / hold[k]; for (let q = 0; q <= p; q += 2) A[r + l[q]] += a * l[q + 1]; } }
  let top = 0;
  for (let i = 0; i < m; i++) top = Math.max(top, A[i * m + i]);
  for (let i = 0; i < m; i++) A[i * m + i] += 1e-10 * top + 1e-14;
  const y = halves(A, m, b);
  if (!y) return false;
  for (let k = 0; k < col.length; k++) { const l = col[k]; if (l) for (let p = 0; p < l.length; p += 2) go[k] += (l[p + 1] * y[l[p]]) / hold[k]; }
  return true;
}

/** Solves A y = b for a matrix that is its own mirror image, of which the lower half is given (Cholesky), skipping what is empty; by rows with a pivot when
 * it is too flat for that. */
function halves(A: Float64Array, n: number, b: Float64Array): ArrayLike<number> | null {
  const L = A.slice(), from = new Int32Array(n), y = b.slice();
  for (let i = 0; i < n; i++) {
    let s = 0;
    while (s < i && L[i * n + s] === 0) s++;
    from[i] = s;
    for (let j = s; j < i; j++) { let v = L[i * n + j]; for (let k = Math.max(s, from[j]); k < j; k++) v -= L[i * n + k] * L[j * n + k]; L[i * n + j] = v / L[j * n + j]; }
    let d = L[i * n + i];
    for (let k = s; k < i; k++) d -= L[i * n + k] * L[i * n + k];
    if (!(d > 0)) return eliminate(Array.from({ length: n }, (_, r) => Float64Array.from({ length: n + 1 }, (_x, c) => (c === n ? b[r] : c > r ? A[c * n + r] : A[r * n + c]))), n, 1)?.[0] ?? null;
    L[i * n + i] = Math.sqrt(d);
  }
  for (let i = 0; i < n; i++) { for (let k = from[i]; k < i; k++) y[i] -= L[i * n + k] * y[k]; y[i] /= L[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { y[i] /= L[i * n + i]; for (let k = from[i]; k < i; k++) y[k] -= L[i * n + k] * y[i]; }
  return y;
}

/** Solves A x = b for the `k` right-hand sides that stand in the columns after the matrix. */
export function eliminate(A: Float64Array[], n: number, k: number): number[][] | null {
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (!(Math.abs(A[p][i]) > 1e-300)) return null;
    [A[i], A[p]] = [A[p], A[i]];
    const a = A[i];
    for (let r = i + 1; r < n; r++) { const b = A[r], q = b[i] / a[i]; if (q) for (let j = i; j < n + k; j++) b[j] -= q * a[j]; }
  }
  return Array.from({ length: k }, (_, c) => {
    const x = new Array<number>(n).fill(0);
    for (let i = n - 1; i >= 0; i--) { let s = A[i][n + c]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  });
}
