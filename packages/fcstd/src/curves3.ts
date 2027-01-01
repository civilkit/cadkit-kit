// Curves of a stored shape in space, and the plain solids that are drawn from them (plain.ts, axial.ts).
import { type V3, add3 } from './fcdoc';
import type { OutlineEdge } from './brep';

export interface Prism { kind: 'prism'; edges: OutlineEdge[]; /** the plane of the outline: a point, and the way the solid goes */ at: V3; dir: V3; height: number; /** the layers that follow on it, when the outline changes on the way */ more?: Prism[] }
export interface Turned { kind: 'turned'; edges: OutlineEdge[]; /** a point of the axis and its direction */ at: V3; axis: V3; /** square to the plane of the section */ normal: V3; /** what is then taken away from it or put to it (flats, a socket) */ then?: Array<{ op: 'cut' | 'add'; shape: Prism | Turned }> }

export const point = (m: number[], v: number[], i: number): V3 => [0, 1, 2].map((r) => m[r * 4] * v[i] + m[r * 4 + 1] * v[i + 1] + m[r * 4 + 2] * v[i + 2] + m[r * 4 + 3]) as V3;
export const along = (m: number[], v: number[], i: number): V3 => [0, 1, 2].map((r) => m[r * 4] * v[i] + m[r * 4 + 1] * v[i + 1] + m[r * 4 + 2] * v[i + 2]) as V3;
export const line = (a: V3, b: V3): OutlineEdge => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V3, l = Math.hypot(...d); return { type: 1, v: [...a, d[0] / l, d[1] / l, d[2] / l], place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], t0: 0, t1: l }; };
const isArc = (e: OutlineEdge) => e.type === 2 || e.type === 3;

/** Points that tell where a curve lies: the ends of a line, the poles of a free curve, points along an arc. */
export function spots(e: OutlineEdge): V3[] | null {
  const { v, place: m } = e;
  if (e.type === 1) { const o = point(m, v, 0), d = along(m, v, 3); return [add3(o, d, e.t0), add3(o, d, e.t1)]; }
  if (isArc(e)) { const c = point(m, v, 0), x = along(m, v, 6), y = along(m, v, 9), r2 = e.type === 2 ? v[12] : v[13]; return [0, 0.25, 0.5, 0.75, 1].map((q) => { const t = e.t0 + (e.t1 - e.t0) * q; return add3(add3(c, x, v[12] * Math.cos(t)), y, r2 * Math.sin(t)); }); }
  if (e.type === 6) return Array.from({ length: v[1] + 1 }, (_, i) => point(m, v, 2 + i * (3 + v[0])));
  if (e.type === 7) return Array.from({ length: v[3] }, (_, i) => point(m, v, 5 + i * (3 + v[0])));
  return null;
}

export function turn(m: number[], at: V3, k: V3, a: number): number[] {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = k, R = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  const p = [0, 1, 2].map((r) => at[r] - R[r * 3] * at[0] - R[r * 3 + 1] * at[1] - R[r * 3 + 2] * at[2]);
  return [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((q) => R[r * 3] * m[q] + R[r * 3 + 1] * m[4 + q] + R[r * 3 + 2] * m[8 + q] + (q === 3 ? p[r] : 0)));
}
