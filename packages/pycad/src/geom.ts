// Symbolic numbers, frames and 2D outlines for the Python CAD import. A number carries the text of the kernel expression that makes it (so a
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
export const add = (a: N, b: N): N => (b.t === '0' ? a : a.t === '0' ? b : new N(`(${a.t})+(${b.t})`, a.v + b.v));
export const sub = (a: N, b: N): N => (b.t === '0' ? a : new N(`(${a.t})-(${b.t})`, a.v - b.v));
export const mul = (a: N, b: N): N => (a.t === '1' ? b : b.t === '1' ? a : a.t === '0' || b.t === '0' ? C(0) : new N(`(${a.t})*(${b.t})`, a.v * b.v));
export const div = (a: N, b: N): N => {
  if (b.v === 0) throw new Skip('a division by zero');
  return b.t === '1' ? a : new N(`(${a.t})/(${b.t})`, a.v / b.v);
};
export const neg = (a: N): N => (a.t === '0' ? a : new N(`-(${a.t})`, -a.v));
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
  | { t: 'circle'; c: P2; r: N };
export interface Loop { kind: 'rect' | 'poly' | 'circle' | 'slot'; ents: Ent[]; corners?: P2[] }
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
