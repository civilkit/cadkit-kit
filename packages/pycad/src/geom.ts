// Symbolic numbers, frames and 2D outlines for the Sand3D import. A number carries the text of the kernel expression that makes it (so a
// program constant stays a document variable and a dimension stays "=expression") next to its value.
export class Skip extends Error {
  constructor(message: string, public line = 0) { super(message); this.name = 'Skip'; }
}

export class N {
  constructor(public t: string, public v: number) {}
}
const tidy = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : v);
export const C = (v: number): N => {
  v = tidy(v);
  return new N(Number.isInteger(v) ? String(v) : String(Math.round(v * 1e9) / 1e9), v);
};
export const isN = (x: unknown): x is N => x instanceof N;
export const asN = (x: unknown): N => {
  if (isN(x)) return x;
  if (typeof x === 'number') return C(x);
  throw new Skip('a value that is not a number was used as a dimension');
};
/** A formula longer than this is kept as its value: a sum of thousands of terms would nest as deep as it is long and overflow the formula parser. */
const MAX_FORMULA = 400;
const LITERAL = /^-?\d+(\.\d+)?$/;
/** Two plain numbers fold to one; a long formula collapses to its value; otherwise the symbolic text is kept. */
const make = (a: N, b: N, op: string, v: number): N => {
  if (LITERAL.test(a.t) && LITERAL.test(b.t)) return C(v);
  const t = `(${a.t})${op}(${b.t})`;
  return t.length > MAX_FORMULA ? C(v) : new N(t, v);
};
export const add = (a: N, b: N): N => (b.t === '0' ? a : a.t === '0' ? b : make(a, b, '+', a.v + b.v));
export const sub = (a: N, b: N): N => (b.t === '0' ? a : make(a, b, '-', a.v - b.v));
export const mul = (a: N, b: N): N => (a.t === '1' ? b : b.t === '1' ? a : a.t === '0' || b.t === '0' ? C(0) : make(a, b, '*', a.v * b.v));
export const div = (a: N, b: N): N => {
  if (b.v === 0) throw new Skip('a division by zero');
  return b.t === '1' ? a : make(a, b, '/', a.v / b.v);
};
export const neg = (a: N): N => (a.t === '0' ? a : LITERAL.test(a.t) ? C(-a.v) : new N(`-(${a.t})`, -a.v));
/** sum of numeric coefficients times symbolic values */
export function lin(coefs: number[], vals: N[]): N {
  let out: N | null = null;
  coefs.forEach((c, i) => {
    if (Math.abs(c) < 1e-12) return;
    const term = Math.abs(c - 1) < 1e-12 ? vals[i] : mul(C(c), vals[i]);
    out = out ? add(out, term) : term;
  });
  return out ?? C(0);
}

export type V3 = [number, number, number];
export type NV3 = [N, N, N];
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm3 = (a: V3): V3 => { const n = Math.hypot(a[0], a[1], a[2]); return [a[0] / n, a[1] / n, a[2] / n]; };
const clean3 = (a: V3): V3 => [tidy(Math.round(a[0] * 1e12) / 1e12), tidy(Math.round(a[1] * 1e12) / 1e12), tidy(Math.round(a[2] * 1e12) / 1e12)];

export type M3 = number[][];
export const matmul = (A: M3, B: M3): M3 => [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]));
export function rotmat(rx: number, ry: number, rz: number): M3 {
  const [a, b, c] = [rx, ry, rz].map((d) => (d * Math.PI) / 180);
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  const Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]], Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  return matmul(matmul(Rz, Ry), Rx);
}

const AXIS: Array<[V3, string, number]> = [[[1, 0, 0], 'x', 1], [[-1, 0, 0], 'x', -1], [[0, 1, 0], 'y', 1], [[0, -1, 0], 'y', -1], [[0, 0, 1], 'z', 1], [[0, 0, -1], 'z', -1]];
/** the world axis a direction lies along, and its sign, or null */
export function axisOf(v: V3): { axis: 'x' | 'y' | 'z'; sign: 1 | -1 } | null {
  const c = clean3(v);
  for (const [k, a, s] of AXIS) if (Math.abs(c[0] - k[0]) < 1e-6 && Math.abs(c[1] - k[1]) < 1e-6 && Math.abs(c[2] - k[2]) < 1e-6) return { axis: a as 'x' | 'y' | 'z', sign: s as 1 | -1 };
  return null;
}

/** A place to build on: an origin (symbolic) and numeric axes. Without `up` x is z-up crossed with the normal. */
export class Frame {
  o: NV3; x: V3; y: V3; z: V3;
  /** for a joint frame made by local(): the part or group it belongs to */
  part?: unknown;
  constructor(origin: ArrayLike<N | number>, normal: ArrayLike<number> = [0, 0, 1], up?: ArrayLike<number>) {
    this.o = [asN(origin[0]), asN(origin[1]), asN(origin[2])];
    const z = norm3(clean3([normal[0], normal[1], normal[2]]));
    let y: V3;
    if (!up) {
      let x = cross([0, 0, 1], z);
      x = Math.hypot(...x) > 1e-6 ? norm3(x) : [1, 0, 0];
      y = cross(z, x);
    } else {
      const u: V3 = clean3([up[0], up[1], up[2]]);
      const d = dot(u, z);
      y = norm3([u[0] - d * z[0], u[1] - d * z[1], u[2] - d * z[2]]);
    }
    this.z = clean3(z); this.y = clean3(y);
    this.x = clean3(cross(this.y, this.z));
  }
  point(x: N | number = 0, y: N | number = 0, z: N | number = 0): NV3 {
    const v = [asN(x), asN(y), asN(z)];
    return [0, 1, 2].map((i) => lin([this.x[i], this.y[i], this.z[i], 1], [v[0], v[1], v[2], this.o[i]])) as NV3;
  }
  move(x: N | number = 0, y: N | number = 0, z: N | number = 0): Frame { return new Frame(this.point(x, y, z), this.z, this.y); }
  offset(d: N | number): Frame { return this.move(0, 0, d); }
  axes(): M3 { return [0, 1, 2].map((r) => [this.x[r], this.y[r], this.z[r]]); }
  turn(rx: number, ry: number, rz: number): Frame {
    const M = matmul(this.axes(), rotmat(rx, ry, rz));
    return new Frame(this.o, [M[0][2], M[1][2], M[2][2]], [M[0][1], M[1][1], M[2][1]]);
  }
}
export const worldFrame = (): Frame => new Frame([0, 0, 0]);
export const isWorld = (f: Frame): boolean => f.o.every((c) => Math.abs(c.v) < 1e-12) && f.z.join() === '0,0,1' && f.y.join() === '0,1,0';
/** the frame that undoes `f`: inverse(f) composed with f is the world frame */
export function inverse(f: Frame): Frame {
  const A = f.axes();
  const o = [0, 1, 2].map((i) => lin([-A[0][i], -A[1][i], -A[2][i]], [f.o[0], f.o[1], f.o[2]])) as NV3;
  return new Frame(o, [A[2][0], A[2][1], A[2][2]], [A[1][0], A[1][1], A[1][2]]);
}

/** frame a composed on frame b: a's origin and axes read inside b */
export function compose(outer: Frame, inner: Frame): Frame {
  const o = outer.point(inner.o[0], inner.o[1], inner.o[2]);
  const M = matmul(outer.axes(), inner.axes());
  return new Frame(o, [M[0][2], M[1][2], M[2][2]], [M[0][1], M[1][1], M[2][1]]);
}

// ---- 2D outlines --------------------------------------------------------------------------------------------------------------------
export type P2 = [N, N];
export type Ent =
  | { t: 'line'; a: P2; b: P2 }
  | { t: 'arc'; c: P2; a: P2; b: P2 }          // counter-clockwise from a to b
  | { t: 'circle'; c: P2; r: N }
  | { t: 'ellipse'; c: P2; a: N; b: N }       // semi-axes along the outline's x (a) and y (b)
  // through its points from the first to the last; with end tangents it is a cubic B-spline (control points `cv`, full knot vector `knots`)
  | { t: 'spline'; pts: P2[]; cv?: P2[]; knots?: number[]; closed?: boolean };   // closed: a periodic spline through pts (a whole loop on its own)
export interface Loop { kind: 'rect' | 'poly' | 'circle' | 'slot' | 'ellipse' | 'text'; ents: Ent[]; corners?: P2[]; /** lettering (text()): the kernel lays it out, `h` is its cap height; `ents` is empty */ text?: { s: string; h: N; font: string } }
export interface Profile { loops: Loop[] }   // the outer loop first, later loops are holes

const pt = (x: number, y: number): P2 => [C(x), C(y)];

export function rectLoop(w: N, d: N, r?: N, ch?: N): Loop {
  const hw = div(w, C(2)), hd = div(d, C(2));
  const corners: P2[] = [[neg(hw), neg(hd)], [hw, neg(hd)], [hw, hd], [neg(hw), hd]];
  if ((r?.v ?? 0) <= 0 && (ch?.v ?? 0) <= 0) {
    return { kind: 'rect', corners, ents: [0, 1, 2, 3].map((i) => ({ t: 'line' as const, a: corners[i], b: corners[(i + 1) % 4] })) };
  }
  return polyLoop(corners, r ?? C(0), ch ?? C(0));
}

/** a closed outline through points; fillet rounds and chamfer cuts the corners between two lines (one number or one per point) */
export function polyLoop(pts: P2[], fillet: N | N[] = C(0), chamfer: N | N[] = C(0)): Loop {
  const n = pts.length;
  const fil = Array.isArray(fillet) ? fillet : Array(n).fill(fillet);
  const cha = Array.isArray(chamfer) ? chamfer : Array(n).fill(chamfer);
  type Corner = { kind: 'pt' | 'arc' | 'cut'; pin: P2; pout: P2; cen?: P2 };
  const out: Corner[] = [];
  for (let i = 0; i < n; i++) {
    const p = [pts[i][0].v, pts[i][1].v], a = [pts[(i + n - 1) % n][0].v, pts[(i + n - 1) % n][1].v], b = [pts[(i + 1) % n][0].v, pts[(i + 1) % n][1].v];
    const f = fil[i]?.v ?? 0, c = cha[i]?.v ?? 0;
    if (f <= 0 && c <= 0) { out.push({ kind: 'pt', pin: pts[i], pout: pts[i] }); continue; }
    const va = [a[0] - p[0], a[1] - p[1]], vb = [b[0] - p[0], b[1] - p[1]];
    const la = Math.hypot(va[0], va[1]), lb = Math.hypot(vb[0], vb[1]);
    const ua = [va[0] / la, va[1] / la], ub = [vb[0] / lb, vb[1] / lb];
    const ang = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1])));
    if (ang < 1e-6 || Math.abs(ang - Math.PI) < 1e-6) { out.push({ kind: 'pt', pin: pts[i], pout: pts[i] }); continue; }
    if (f > 0) {
      let t = f / Math.tan(ang / 2);
      if (t > Math.min(la, lb) / 2 + 1e-9) t = Math.min(t, la / 2, lb / 2);
      const r = t * Math.tan(ang / 2);
      const pin = pt(p[0] + ua[0] * t, p[1] + ua[1] * t), pout = pt(p[0] + ub[0] * t, p[1] + ub[1] * t);
      const bis = [ua[0] + ub[0], ua[1] + ub[1]];
      const bl = Math.hypot(bis[0], bis[1]);
      const dist = r / Math.sin(ang / 2);
      out.push({ kind: 'arc', pin, pout, cen: pt(p[0] + (bis[0] / bl) * dist, p[1] + (bis[1] / bl) * dist) });
    } else {
      const t = Math.min(c, la / 2, lb / 2);
      out.push({ kind: 'cut', pin: pt(p[0] + ua[0] * t, p[1] + ua[1] * t), pout: pt(p[0] + ub[0] * t, p[1] + ub[1] * t) });
    }
  }
  const ents: Ent[] = [];
  for (let i = 0; i < n; i++) {
    const c = out[i], nx = out[(i + 1) % n];
    if (c.kind === 'arc') ents.push({ t: 'arc', c: c.cen!, a: c.pin, b: c.pout });
    else if (c.kind === 'cut') ents.push({ t: 'line', a: c.pin, b: c.pout });
    ents.push({ t: 'line', a: c.pout, b: nx.pin });
  }
  return { kind: 'poly', ents: ents.filter((e) => !(e.t === 'line' && Math.abs(e.a[0].v - e.b[0].v) < 1e-9 && Math.abs(e.a[1].v - e.b[1].v) < 1e-9)) };
}

export const circleLoop = (d: N): Loop => ({ kind: 'circle', ents: [{ t: 'circle', c: [C(0), C(0)], r: div(d, C(2)) }] });

/** an ellipse of full width `w` along x and full height `h` along y, centred on the origin */
export const ellipseLoop = (w: N, h: N): Loop => ({ kind: 'ellipse', ents: [{ t: 'ellipse', c: [C(0), C(0)], a: div(w, C(2)), b: div(h, C(2)) }] });

export function slotLoop(l: N, d: N): Loop {
  if (l.v <= d.v) return circleLoop(d);
  const c = div(sub(l, d), C(2)), r = div(d, C(2));
  const o: N = C(0);
  return { kind: 'slot', ents: [
    { t: 'line', a: [neg(c), neg(r)], b: [c, neg(r)] }, { t: 'arc', c: [c, o], a: [c, neg(r)], b: [c, r] },
    { t: 'line', a: [c, r], b: [neg(c), r] }, { t: 'arc', c: [neg(c), o], a: [neg(c), r], b: [neg(c), neg(r)] },
  ] };
}

export function regularPolygon(n: number, d: N): Loop {
  const r = div(d, C(2));
  return polyLoop(Array.from({ length: n }, (_, i): P2 => [mul(r, C(Math.cos((2 * Math.PI * i) / n))), mul(r, C(Math.sin((2 * Math.PI * i) / n)))]));
}

/** a point of the B-spline of degree `p` with control points `cv` and full knot vector `U` at parameter `u` (de Boor) */
export function bsplineAt(cv: number[][], U: number[], p: number, u: number): number[] {
  let k = p;
  while (k < cv.length - 1 && u >= U[k + 1]) k++;
  const d = Array.from({ length: p + 1 }, (_, j) => [...cv[k - p + j]]);
  for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
    const i = k - p + j, den = U[i + p - r + 1] - U[i];
    const a = den === 0 ? 0 : (u - U[i]) / den;
    d[j] = d[j].map((c, m) => (1 - a) * d[j - 1][m] + a * c);
  }
  return d[p];
}

/**
 * The cubic B-spline through `pts` (chord-length parameters) that leaves the first point along `t0` and reaches the last along `t1`
 * (the derivative at each end is the unit tangent, as for a curve parametrised by its length). Returns its control points and full knot vector.
 */
export function splineWithTangents(pts: P2[], t0: [number, number], t1: [number, number]): { cv: P2[]; knots: number[] } {
  const Q = pts.map((p) => [p[0].v, p[1].v]);
  const n = Q.length - 1;
  const u = [0];
  for (let k = 1; k <= n; k++) {
    const l = Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]);
    if (!(l > 1e-9)) throw new Skip('a spline with the same point twice in a row');
    u.push(u[k - 1] + l);
  }
  const L = u[n];
  const U = [0, 0, 0, 0, ...u.slice(1, n), L, L, L, L];
  const m = n + 3;
  const unit = (t: [number, number]): number[] => { const l = Math.hypot(t[0], t[1]); return [t[0] / l, t[1] / l]; };
  const D0 = unit(t0), D1 = unit(t1);
  // the basis functions at u (one row per equation), by de Boor on unit control vectors
  const basis = (x: number): number[] => Array.from({ length: m }, (_, i) => bsplineAt(Array.from({ length: m }, (_, j) => [j === i ? 1 : 0]), U, 3, x)[0]);
  const A: number[][] = [], B: number[][] = [];
  for (let k = 0; k <= n; k++) { A.push(basis(Math.min(u[k], L))); B.push(Q[k]); }
  const r0 = Array(m).fill(0); r0[0] = -1; r0[1] = 1; A.push(r0); B.push(D0.map((c) => (c * u[1]) / 3));
  const r1 = Array(m).fill(0); r1[m - 2] = -1; r1[m - 1] = 1; A.push(r1); B.push(D1.map((c) => (c * (L - u[n - 1])) / 3));
  // Gaussian elimination with partial pivoting, two right-hand sides
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-12) throw new Skip('a spline whose tangents cannot be met');
    [A[c], A[piv]] = [A[piv], A[c]]; [B[c], B[piv]] = [B[piv], B[c]];
    for (let r = 0; r < m; r++) {
      if (r === c || A[r][c] === 0) continue;
      const f = A[r][c] / A[c][c];
      for (let j = c; j < m; j++) A[r][j] -= f * A[c][j];
      B[r] = B[r].map((v, j) => v - f * B[c][j]);
    }
  }
  const P = B.map((b, i) => b.map((v) => v / A[i][i]));
  const cv: P2[] = P.map((p) => [C(p[0]), C(p[1])]);
  cv[0] = pts[0]; cv[m - 1] = pts[n];
  return { cv, knots: U.map((x) => Math.round(x * 1e9) / 1e9) };
}

// ---- 3D paths --------------------------------------------------------------------------------------------------------------------------
/**
 * A path through 3D points, measured by its length: a natural cubic spline through the points (chord-length parameters), or the straight
 * pieces between them (`straight`). `at(u)` is the point and the unit tangent at the fraction `u` (0 to 1) of the length.
 */
export function pathCurve(pts: number[][], straight = false): { length: number; at: (u: number) => { p: V3; t: V3 } } {
  const n = pts.length;
  if (n < 2) throw new Skip('a path with fewer than two points');
  const s = [0];
  for (let i = 1; i < n; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    if (!(l > 1e-9)) throw new Skip('a path with the same point twice in a row');
    s.push(s[i - 1] + l);
  }
  let pos: (t: number) => V3, der: (t: number) => V3;
  if (straight || n === 2) {
    const seg = (t: number): number => { let k = 0; while (k < n - 2 && t > s[k + 1]) k++; return k; };
    pos = (t) => { const k = seg(t), f = (t - s[k]) / (s[k + 1] - s[k]); return [0, 1, 2].map((c) => pts[k][c] + (pts[k + 1][c] - pts[k][c]) * f) as V3; };
    der = (t) => { const k = seg(t); return [0, 1, 2].map((c) => (pts[k + 1][c] - pts[k][c]) / (s[k + 1] - s[k])) as V3; };
  } else {
    // second derivatives per coordinate (natural ends): the tridiagonal system of the cubic spline
    const M = [0, 1, 2].map((c) => {
      const a = new Array(n).fill(0), b = new Array(n).fill(1), cc = new Array(n).fill(0), d = new Array(n).fill(0);
      for (let i = 1; i < n - 1; i++) {
        const h0 = s[i] - s[i - 1], h1 = s[i + 1] - s[i];
        a[i] = h0; b[i] = 2 * (h0 + h1); cc[i] = h1;
        d[i] = 6 * ((pts[i + 1][c] - pts[i][c]) / h1 - (pts[i][c] - pts[i - 1][c]) / h0);
      }
      for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * cc[i - 1]; d[i] -= w * d[i - 1]; }
      const m = new Array(n).fill(0);
      m[n - 1] = d[n - 1] / b[n - 1];
      for (let i = n - 2; i >= 0; i--) m[i] = (d[i] - cc[i] * m[i + 1]) / b[i];
      return m;
    });
    const seg = (t: number): number => { let k = 0; while (k < n - 2 && t > s[k + 1]) k++; return k; };
    pos = (t) => {
      const k = seg(t), h = s[k + 1] - s[k], A = (s[k + 1] - t) / h, B = (t - s[k]) / h;
      return [0, 1, 2].map((c) => A * pts[k][c] + B * pts[k + 1][c] + ((A ** 3 - A) * M[c][k] + (B ** 3 - B) * M[c][k + 1]) * (h * h) / 6) as V3;
    };
    der = (t) => {
      const k = seg(t), h = s[k + 1] - s[k], A = (s[k + 1] - t) / h, B = (t - s[k]) / h;
      return [0, 1, 2].map((c) => (pts[k + 1][c] - pts[k][c]) / h + ((-(3 * A * A - 1)) * M[c][k] + (3 * B * B - 1) * M[c][k + 1]) * h / 6) as V3;
    };
  }
  // the length along the curve: a table of the parameter against the length
  const K = Math.max(64, 32 * (n - 1));
  const tab: Array<[number, number]> = [[0, 0]];
  let prev = pos(0), acc = 0;
  for (let i = 1; i <= K; i++) {
    const t = (s[n - 1] * i) / K, q = pos(t);
    acc += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    tab.push([t, acc]);
    prev = q;
  }
  const length = acc;
  const tOf = (u: number): number => {
    const L = Math.min(Math.max(u, 0), 1) * length;
    let k = 1;
    while (k < K && tab[k][1] < L) k++;
    const [t0, l0] = tab[k - 1], [t1, l1] = tab[k];
    return l1 > l0 ? t0 + ((t1 - t0) * (L - l0)) / (l1 - l0) : t0;
  };
  return { length, at: (u) => { const t = tOf(u); return { p: pos(t), t: norm3(der(t)) }; } };
}

/** frames square to a path at the fractions `us` (rising), turned as little as possible from one to the next (parallel transport) */
export function pathFrames(curve: ReturnType<typeof pathCurve>, us: number[]): Array<{ o: V3; x: V3; z: V3 }> {
  const out: Array<{ o: V3; x: V3; z: V3 }> = [];
  let x: V3 | null = null, tPrev: V3 | null = null;
  // walk in small steps between the stations so the transported x does not jump on a tight bend
  const step = (u: number): { p: V3; t: V3 } => {
    const q = curve.at(u);
    if (!x) { const r: V3 = Math.abs(q.t[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; x = norm3(cross(cross(q.t, r), q.t)); }
    else if (tPrev) { const d = dot(x, q.t); x = norm3([x[0] - d * q.t[0], x[1] - d * q.t[1], x[2] - d * q.t[2]]); }
    tPrev = q.t;
    return q;
  };
  let last = 0;
  for (const u of us) {
    for (let w = last + 0.01; w < u; w += 0.01) step(w);
    const q = step(u);
    out.push({ o: q.p, x: x as unknown as V3, z: q.t });
    last = u;
  }
  return out;
}

/**
 * A superellipse |x/a|^n + |y/b|^n = 1 of full width w and depth d, centred: an ellipse for n = 2, a rectangle for n of 20 or more (its area is
 * then within 0.3% of the rectangle's), a diamond for n = 1, otherwise a closed spline through 24 points on it.
 */
export function superellipseLoop(w: N, d: N, n: number): Loop {
  if (Math.abs(n - 2) < 1e-9) return Math.abs(w.v - d.v) < 1e-12 ? circleLoop(w) : ellipseLoop(w, d);
  if (n >= 20) return rectLoop(w, d);
  const a = w.v / 2, b = d.v / 2;
  if (Math.abs(n - 1) < 1e-9) return polyLoop([pt(a, 0), pt(0, b), pt(-a, 0), pt(0, -b)]);
  if (n < 1) throw new Skip(`a superellipse with n = ${n} (below 1, its sides curve inwards)`);
  const K = 24, e = 2 / n;
  const pts: P2[] = Array.from({ length: K }, (_, k) => {
    const t = (2 * Math.PI * k) / K, c = Math.cos(t), s = Math.sin(t);
    return pt(a * Math.sign(c) * Math.abs(c) ** e, b * Math.sign(s) * Math.abs(s) ** e);
  });
  return { kind: 'poly', ents: [{ t: 'spline', pts, closed: true }] };
}
