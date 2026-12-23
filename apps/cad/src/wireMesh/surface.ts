// A welded triangle surface with the queries the drape needs: outward normals, the nearest point, a ray, and a cut by a plane.
export type V3 = [number, number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = len(a); return l > 0 ? mul(a, 1 / l) : [0, 0, 0]; };
export type Tri = [number, number, number];

export interface Surface {
  verts: V3[];
  tris: Tri[];
  /** per vertex, pointing out; stretched at corners so that moving a vertex by d moves its faces by about d */
  normals: V3[];
}

export const bounds = (pts: readonly V3[]): { min: V3; max: V3 } => {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let i = 0; i < 3; i++) { if (p[i]! < min[i]!) min[i] = p[i]!; if (p[i]! > max[i]!) max[i] = p[i]!; }
  return { min, max };
};
export const middle = (pts: readonly V3[]): V3 => { const b = bounds(pts); return mul(add(b.min, b.max), 0.5); };
export const area = (verts: readonly V3[], tris: readonly Tri[]): number => tris.reduce((s, [a, b, c]) => s + len(cross(sub(verts[b]!, verts[a]!), sub(verts[c]!, verts[a]!))) / 2, 0);

/** Corners closer than this are one (mm). */
const WELD = 1e-3;

export function weld(soup: ArrayLike<number>): { verts: V3[]; tris: Tri[] } {
  const at = new Map<string, number>(), verts: V3[] = [], tris: Tri[] = [];
  const id = (i: number): number => {
    const p: V3 = [soup[i]!, soup[i + 1]!, soup[i + 2]!], k = `${Math.round(p[0] / WELD)},${Math.round(p[1] / WELD)},${Math.round(p[2] / WELD)}`;
    let v = at.get(k);
    if (v === undefined) { v = verts.push(p) - 1; at.set(k, v); }
    return v;
  };
  for (let i = 0; i + 8 < soup.length; i += 9) {
    const t: Tri = [id(i), id(i + 3), id(i + 6)];
    if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) tris.push(t);
  }
  return { verts, tris };
}

/** The connected piece with the largest bounding box: inner voids and loose bits are neither draped nor printed. */
function largest(verts: V3[], tris: Tri[]): { verts: V3[]; tris: Tri[] } {
  const parent = verts.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i; };
  for (const [a, b, c] of tris) { parent[root(b)] = root(a); parent[root(c)] = root(a); }
  const groups = new Map<number, Tri[]>();
  for (const t of tris) { const r = root(t[0]), g = groups.get(r); if (g) g.push(t); else groups.set(r, [t]); }
  const size = (g: Tri[]) => { const b = bounds(g.flatMap((t) => t.map((i) => verts[i]!))); return len(sub(b.max, b.min)); };
  let best: Tri[] = [], score = -1;
  for (const g of groups.values()) { const s = size(g); if (s > score) { score = s; best = g; } }
  const ix = new Map<number, number>(), out: V3[] = [];
  const use = (i: number) => { let n = ix.get(i); if (n === undefined) { n = out.push(verts[i]!) - 1; ix.set(i, n); } return n; };
  return { verts: out, tris: best.map((t): Tri => [use(t[0]), use(t[1]), use(t[2])]) };
}

export function surfaceOf(soup: ArrayLike<number>): Surface {
  const w = weld(soup);
  if (!w.tris.length) throw new Error('noSurface');
  const { verts, tris } = largest(w.verts, w.tris);
  // wind so that the normals point out: the signed volume about the middle is positive
  const mid = middle(verts);
  let vol = 0;
  for (const [a, b, c] of tris) vol += dot(sub(verts[a]!, mid), cross(sub(verts[b]!, mid), sub(verts[c]!, mid)));
  if (vol < 0) for (const t of tris) t.reverse();
  return finish(outerSkin(verts, tris));
}

/**
 * The faces that can be seen from outside: inside faces of a hollow part are neither draped nor printed. A face stays if a ray along its normal, or
 * along an axis on its side, gets away from the part.
 */
function outerSkin(verts: V3[], tris: Tri[]): { verts: V3[]; tris: Tri[] } {
  const tree = new Tree(verts, tris);
  const axes: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const kept = tris.filter(([a, b, c]) => {
    const n = unit(cross(sub(verts[b]!, verts[a]!), sub(verts[c]!, verts[a]!)));
    const from = add(mul(add(add(verts[a]!, verts[b]!), verts[c]!), 1 / 3), mul(n, 1e-3));
    return !tree.blocked(from, n) || axes.some((d) => dot(d, n) > 0.3 && !tree.blocked(from, d));
  });
  // an inner wall is a good share of the surface; a few hidden scraps are not, and taking them out would leave holes
  if (kept.length === tris.length || !kept.length || area(verts, kept) > 0.95 * area(verts, tris)) return { verts, tris };
  const ix = new Map<number, number>(), out: V3[] = [];
  const use = (i: number) => { let n = ix.get(i); if (n === undefined) { n = out.push(verts[i]!) - 1; ix.set(i, n); } return n; };
  return { verts: out, tris: kept.map((t): Tri => [use(t[0]), use(t[1]), use(t[2])]) };
}

function finish({ verts, tris }: { verts: V3[]; tris: Tri[] }): Surface {
  const face = tris.map(([a, b, c]) => cross(sub(verts[b]!, verts[a]!), sub(verts[c]!, verts[a]!)));
  const normals: V3[] = verts.map(() => [0, 0, 0]);
  tris.forEach((t, f) => { for (const i of t) normals[i] = add(normals[i]!, face[f]!); });
  normals.forEach((n, i) => { normals[i] = unit(n); });
  const lean = verts.map(() => ({ sum: 0, n: 0 }));
  tris.forEach((t, f) => { const n = unit(face[f]!); for (const i of t) { const l = lean[i]!; l.sum += Math.max(0, dot(normals[i]!, n)); l.n++; } });
  return { verts, tris, normals: normals.map((n, i) => mul(n, 1 / Math.max(0.4, lean[i]!.n ? lean[i]!.sum / lean[i]!.n : 1))) };
}

/** The surface moved inward by `d` (same triangles). */
export const shrunk = (s: Surface, d: number): V3[] => s.verts.map((v, i) => sub(v, mul(s.normals[i]!, d)));

/** The part of a surface on the side of the plane that `n` points to, cut cleanly. */
export function clip(verts: readonly V3[], tris: readonly Tri[], point: V3, n: V3, carry: readonly V3[] = []): { verts: V3[]; tris: Tri[]; carry: V3[] } {
  const d = verts.map((v) => dot(sub(v, point), n));
  const out = verts.slice(), extra = carry.slice(), made = new Map<string, number>(), kept: Tri[] = [];
  const cut = (a: number, b: number): number => {
    const k = a < b ? `${a},${b}` : `${b},${a}`;   // the neighbour across the edge gets the same point
    let v = made.get(k);
    if (v === undefined) { const [i, j] = a < b ? [a, b] : [b, a], f = d[i]! / (d[i]! - d[j]!); v = out.push(add(verts[i]!, mul(sub(verts[j]!, verts[i]!), f))) - 1; made.set(k, v); if (carry.length) extra[v] = add(carry[i]!, mul(sub(carry[j]!, carry[i]!), f)); }
    return v;
  };
  for (const t of tris) {
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = t[k]!, b = t[(k + 1) % 3]!;
      if (d[a]! >= 0) poly.push(a);
      if (d[a]! * d[b]! < 0) poly.push(cut(a, b));
    }
    for (let k = 1; k + 1 < poly.length; k++) kept.push([poly[0]!, poly[k]!, poly[k + 1]!]);
  }
  return { verts: out, tris: kept, carry: extra };
}

interface Node { min: V3; max: V3; kids?: [Node, Node]; tris?: number[] }
export interface Hit { point: V3; normal: V3; dist: number; /** the triangle it is on */ tri: number }

/** Nearest-point and ray queries over a triangle list (a box tree). */
export class Tree {
  private readonly root: Node;
  constructor(private readonly verts: readonly V3[], private readonly tris: readonly Tri[]) {
    const centre = tris.map((t) => mul(add(add(verts[t[0]]!, verts[t[1]]!), verts[t[2]]!), 1 / 3));
    const build = (ids: number[]): Node => {
      const b = bounds(ids.flatMap((i) => tris[i]!.map((v) => verts[v]!)));
      if (ids.length <= 6) return { ...b, tris: ids };
      const size = sub(b.max, b.min), axis = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2;
      ids.sort((p, q) => centre[p]![axis]! - centre[q]![axis]!);
      const half = ids.length >> 1;
      return { ...b, kids: [build(ids.slice(0, half)), build(ids.slice(half))] };
    };
    this.root = build(tris.map((_, i) => i));
  }

  private normal(t: Tri): V3 { const [a, b, c] = [this.verts[t[0]]!, this.verts[t[1]]!, this.verts[t[2]]!]; return unit(cross(sub(b, a), sub(c, a))); }

  nearest(p: V3): Hit {
    let best = Infinity, point: V3 = [0, 0, 0], tri = 0;
    const far = (n: Node) => { let s = 0; for (let i = 0; i < 3; i++) { const d = Math.max(n.min[i]! - p[i]!, 0, p[i]! - n.max[i]!); s += d * d; } return s; };
    const walk = (n: Node): void => {
      if (n.tris) {
        for (const i of n.tris) {
          const t = this.tris[i]!, q = closestOnTriangle(p, this.verts[t[0]]!, this.verts[t[1]]!, this.verts[t[2]]!), d = sub(p, q), s = dot(d, d);
          if (s < best) { best = s; point = q; tri = i; }
        }
        return;
      }
      const [a, b] = n.kids!, da = far(a), db = far(b);
      const [first, second, ds] = da <= db ? [a, b, db] : [b, a, da];
      if (Math.min(da, db) < best) walk(first);
      if (ds < best) walk(second);
    };
    walk(this.root);
    return { point, normal: this.normal(this.tris[tri]!), dist: Math.sqrt(best), tri };
  }

  /** Does a ray from `origin` along `dir` meet the surface at all? */
  blocked(origin: V3, dir: V3): boolean {
    const enters = (n: Node): boolean => {
      let lo = 0, hi = Infinity;
      for (let i = 0; i < 3; i++) {
        const o = origin[i]!, d = dir[i]!;
        if (Math.abs(d) < 1e-12) { if (o < n.min[i]! - 1e-9 || o > n.max[i]! + 1e-9) return false; continue; }
        const a = (n.min[i]! - o) / d, b = (n.max[i]! - o) / d;
        lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
      }
      return lo <= hi + 1e-9;
    };
    const walk = (n: Node): boolean => enters(n) && (n.tris ? n.tris.some((i) => rayTriangle(origin, dir, this.verts[this.tris[i]![0]]!, this.verts[this.tris[i]![1]]!, this.verts[this.tris[i]![2]]!) !== null) : walk(n.kids![0]) || walk(n.kids![1]));
    return walk(this.root);
  }

  /** The first point a ray meets, or null. */
  ray(origin: V3, dir: V3): V3 | null {
    let best = Infinity;
    for (const t of this.tris) {
      const k = rayTriangle(origin, dir, this.verts[t[0]]!, this.verts[t[1]]!, this.verts[t[2]]!);
      if (k !== null && k < best) best = k;
    }
    return best < Infinity ? add(origin, mul(dir, best)) : null;
  }
}

/** How far along the ray it meets the triangle, or null. */
function rayTriangle(origin: V3, dir: V3, a: V3, b: V3, c: V3): number | null {
  const e1 = sub(b, a), e2 = sub(c, a), h = cross(dir, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-12) return null;
  const s = sub(origin, a), u = dot(s, h) / det, q = cross(s, e1), v = dot(dir, q) / det, k = dot(e2, q) / det;
  return u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9 && k > 0 ? k : null;
}

function closestOnTriangle(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6)));
  const k = 1 / (va + vb + vc);
  return add(a, add(mul(ab, vb * k), mul(ac, vc * k)));
}
