// B-splines that go round (their first poles are also their last), written as ones that start and end.
export interface Spline { /** x y z, and the weight of a rational one */ poles: number[][]; /** every knot as often as it counts */ flat: number[] }

/** The same curve with an end at its first and at its last knot. `knots`: value and how often it counts. */
export function open(poles: number[][], knots: Array<[number, number]>, degree: number, round: boolean): Spline {
  const flat = knots.flatMap(([t, n]) => new Array<number>(n).fill(t));
  if (!round) return { poles, flat };
  // the knots go on by whole turns on both sides (as many before the first as it lacks to count degree + 1), and the poles begin again
  const first = knots[0][0], last = knots[knots.length - 1][0], one = knots.slice(0, -1).flatMap(([t, n]) => new Array<number>(n).fill(t)), n = one.length;
  if (n !== poles.length || !(last > first)) throw new Error('a closed spline with other poles than knots');
  const at = (i: number) => one[((i % n) + n) % n] + (last - first) * Math.floor(i / n), near = (x: number) => (Math.abs(x - last) < 1e-12 * (last - first) ? last : x), h = poles[0].length > 3;
  let t = Array.from({ length: n + 2 * degree + 1 }, (_, i) => near(at(i + knots[0][1] - 1 - degree))), p = Array.from({ length: n + degree }, (_, i) => poles[i % n]).map((q) => (h ? [q[0] * q[3], q[1] * q[3], q[2] * q[3], q[3]] : q));
  for (const end of [first, last]) while (t.filter((x) => x === end).length < degree) ({ t, p } = insert(t, p, degree, end));
  const a = t.lastIndexOf(first), b = t.indexOf(last);
  return { poles: p.slice(a - degree, b).map((q) => (h ? [q[0] / q[3], q[1] / q[3], q[2] / q[3], q[3]] : q)), flat: [first, ...t.slice(a - degree + 1, b + degree), last] };
}

/** One more knot at `x`, the curve unchanged. */
function insert(t: number[], p: number[][], d: number, x: number): { t: number[]; p: number[][] } {
  let k = t.length - 1; while (t[k] > x) k--;
  const s = t.filter((q) => q === x).length, out: number[][] = [];
  for (let i = 0; i <= p.length; i++) {
    if (i <= k - d) out.push(p[i]);
    else if (i > k - s) out.push(p[i - 1]);
    else { const a = (x - t[i]) / (t[i + d] - t[i]); out.push(p[i].map((v, j) => a * v + (1 - a) * p[i - 1][j])); }
  }
  return { t: [...t.slice(0, k + 1), x, ...t.slice(k + 1)], p: out };
}

/** The point of a spline at `x`. */
export function pointOf({ poles, flat }: Spline, degree: number, x: number): number[] {
  let k = degree; while (k < poles.length - 1 && flat[k + 1] <= x) k++;
  const q = Array.from({ length: degree + 1 }, (_, j) => poles[j + k - degree]);
  for (let r = 1; r <= degree; r++) for (let j = degree; j >= r; j--) { const i = j + k - degree, a = (x - flat[i]) / (flat[i + degree - r + 1] - flat[i]); q[j] = q[j].map((v, n) => a * v + (1 - a) * q[j - 1][n]); }
  return q[degree];
}

/**
 * A piece of a conic, exactly: `kind` 2 circle, 3 ellipse, 4 parabola, 5 hyperbola; its poles in the frame of the conic (x, y, weight), with `a` and
 * `b` the radii (of a parabola `a` is the focal length), and knots at the parameters of the conic.
 */
export function conic(kind: number, a: number, b: number, from: number, to: number): { poles: number[][]; flat: number[] } {
  const spans = kind === 4 ? 1 : Math.max(1, Math.ceil((to - from) / (Math.PI / 2 + 1e-9))), step = (to - from) / spans, C = kind === 5 ? Math.cosh : Math.cos, D = kind === 5 ? Math.sinh : Math.sin;
  const at = (t: number): number[] => (kind === 4 ? [(t * t) / (4 * a), t, 1] : [a * C(t), b * D(t), 1]), poles = [at(from)], flat = [from, from, from];
  for (let i = 0; i < spans; i++) {
    const p = from + i * step, q = i === spans - 1 ? to : p + step, m = (p + q) / 2, w = kind === 4 ? 1 : C((q - p) / 2);
    poles.push(kind === 4 ? [(p * q) / (4 * a), m, 1] : [(a * C(m)) / w, (b * D(m)) / w, w], at(q)); flat.push(q, q);
  }
  return { poles, flat: [...flat, to] };
}
