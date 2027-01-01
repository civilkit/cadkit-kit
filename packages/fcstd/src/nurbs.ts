// B-splines with weights, as flat knot lists: what is needed to write FreeCAD's free curves as open control-point splines of ours.
/** `P`: control points times their weight, the weight last. `k`: the knots, each as often as it counts (points + degree + 1 of them). */
export interface Nurbs { p: number; k: number[]; P: number[][] }

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** From points, weights and knots with multiplicities. A periodic one is unrolled: its first points follow once more at the end. */
export function nurbs(degree: number, points: number[][], weights: number[] | null, knots: Array<[number, number]>, periodic = false): Nurbs | null {
  const P = points.map((q, i) => { const w = weights?.[i] ?? 1; return [...q.map((x) => x * w), w]; }), k = knots.flatMap(([u, m]) => Array<number>(m).fill(u));
  if (!periodic) return k.length === P.length + degree + 1 ? { p: degree, k, P } : null;
  const m = knots[0]?.[1] ?? 0, more = degree + 1 - m, T = k[k.length - 1] - k[0], inner = k.slice(0, k.length - m); // one period
  if (more < 0 || inner.length !== P.length || !(T > 0)) return null;
  const at = (i: number) => { const n = inner.length, q = Math.floor(i / n); return inner[i - q * n] + q * T; };
  const flat = Array.from({ length: P.length + 2 * (degree + 1) - m }, (_, i) => at(i - more));
  return { p: degree, k: flat, P: Array.from({ length: P.length + more }, (_, i) => P[i % P.length]) };
}

function insert(c: Nurbs, u: number): Nurbs {
  const { p, k, P } = c;
  let s = p;
  while (s < P.length - 1 && k[s + 1] <= u) s++;
  const Q: number[][] = [];
  for (let i = 0; i <= P.length; i++) {
    if (i <= s - p) Q.push(P[i]);
    else if (i > s) Q.push(P[i - 1]);
    else { const a = (u - k[i]) / (k[i + p] - k[i]); Q.push(P[i].map((v, j) => a * v + (1 - a) * P[i - 1][j])); }
  }
  return { p, k: [...k.slice(0, s + 1), u, ...k.slice(s + 1)], P: Q };
}

/** The piece from parameter a to b, with its first and last control point on the curve's ends. */
export function piece(c: Nurbs, a: number, b: number): Nurbs {
  const { p } = c;
  let r: Nurbs = { p, k: c.k.map((u) => (near(u, a) ? a : near(u, b) ? b : u)), P: c.P };
  for (const u of [a, b]) for (let n = r.k.filter((x) => x === u).length; n < p; n++) r = insert(r, u);
  const from = r.k.lastIndexOf(a) - p, inner = r.k.filter((x) => x > a && x < b);
  return { p, k: [...Array<number>(p + 1).fill(a), ...inner, ...Array<number>(p + 1).fill(b)], P: r.P.slice(from, from + inner.length + p + 1) };
}
export const rangeOf = (c: Nurbs): [number, number] => [c.k[c.p], c.k[c.k.length - 1 - c.p]];

/** An arc of an ellipse, exactly: quadratic pieces of a quarter turn at most. `x` and `y` are the half axes. */
export function ellipseArc(o: number[], x: number[], y: number[], a: number, b: number): Nurbs {
  const n = Math.max(1, Math.ceil((b - a) / (Math.PI / 2) - 1e-9)), h = (b - a) / n / 2, w = Math.cos(h), P: number[][] = [], k = [0, 0, 0];
  const at = (t: number, s: number) => o.map((c, i) => c + s * (Math.cos(t) * x[i] + Math.sin(t) * y[i]));
  P.push([...at(a, 1), 1]);
  for (let i = 0; i < n; i++) {
    const t = a + h * (2 * i + 1);
    P.push([...at(t, 1 / w).map((v) => v * w), w], [...at(t + h, 1), 1]);
    k.push(...(i < n - 1 ? [i + 1, i + 1] : [n, n, n]));
  }
  return { p: 2, k, P };
}
/** Points and weights of a control polygon. */
export const polesOf = (c: Nurbs): { at: number[][]; w: number[] | null } => {
  const w = c.P.map((q) => q[q.length - 1]), at = c.P.map((q, i) => q.slice(0, -1).map((v) => v / w[i]));
  return { at, w: w.every((v) => near(v, w[0])) ? null : w };
};
