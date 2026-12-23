// The skin cut into panels and each laid flat: for sheet metal, fabric or card. A surface curved two ways cannot be laid flat without
// stretching; more seams mean less of it, and what is left is worked out for every triangle.
import type { Prim } from '../drawing/render';
import type { Wire } from './frame';
import { add, bounds, cross, dot, len, mul, sub, Tree, unit, type Surface, type Tri, type V3 } from './surface';

export type P2 = [number, number];
export const SPLITS = ['sides', 'halves'] as const;
export type Split = (typeof SPLITS)[number];
export interface Panel { verts: V3[]; tris: Tri[]; uv: P2[]; /** per triangle: the larger of stretch and shrink, as a fraction */ strain: number[]; maxStrain: number; meanStrain: number; outline: number[][] }
export interface Flattened { panels: Panel[] }

const MAX_PANELS = 24;

// ---- sewing ----

/** Faces are tessellated one by one, so a corner of one can lie part way along a side of the next: split that side there, closing the slit. */
function sew(s: Surface): Surface {
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  const count = new Map<string, number>();
  for (const t of s.tris) for (let k = 0; k < 3; k++) { const id = key(t[k]!, t[(k + 1) % 3]!); count.set(id, (count.get(id) ?? 0) + 1); }
  const open = [...count].filter(([, n]) => n === 1).map(([id]) => id.split(',').map(Number) as [number, number]);
  if (!open.length) return s;
  const ends = [...new Set(open.flat())], size = bounds(s.verts), tol = Math.max(0.02, len(sub(size.max, size.min)) * 1e-4);
  const on = new Map<string, number[]>();
  for (const [a, b] of open) {
    const from = s.verts[a]!, d = sub(s.verts[b]!, from), l2 = dot(d, d) || 1;
    const mid = ends.filter((v) => { if (v === a || v === b) return false; const t = dot(sub(s.verts[v]!, from), d) / l2; return t > 1e-6 && t < 1 - 1e-6 && len(sub(s.verts[v]!, add(from, mul(d, t)))) < tol; });
    if (mid.length) on.set(key(a, b), mid);
  }
  const tris: Tri[] = [];
  const cut = (t: Tri): void => {
    for (let k = 0; k < 3; k++) {
      const a = t[k]!, b = t[(k + 1) % 3]!, c = t[(k + 2) % 3]!, mid = on.get(key(a, b));
      if (!mid?.length) continue;
      on.delete(key(a, b));
      const d = sub(s.verts[b]!, s.verts[a]!), run = [a, ...mid.sort((x, y) => dot(sub(s.verts[x]!, s.verts[y]!), d)), b];
      for (let i = 0; i + 1 < run.length; i++) cut([run[i]!, run[i + 1]!, c]);
      return;
    }
    tris.push(t);
  };
  s.tris.forEach(cut);
  return { ...s, tris };
}

// ---- which triangle goes in which panel ----

function charts(s: Surface, split: Split): Tri[][] {
  const normal = s.tris.map(([a, b, c]) => cross(sub(s.verts[b]!, s.verts[a]!), sub(s.verts[c]!, s.verts[a]!)));
  const b = bounds(s.verts), size = sub(b.max, b.min), thin = size.indexOf(Math.min(...size));
  const side = (n: V3): number => {
    if (split === 'halves') return n[thin]! >= 0 ? 0 : 1;
    const k = [0, 1, 2].sort((i, j) => Math.abs(n[j]!) - Math.abs(n[i]!))[0]!;
    return 2 * k + (n[k]! < 0 ? 1 : 0);
  };
  const label = normal.map(side);
  const across = new Map<string, number[]>();
  s.tris.forEach((t, i) => { for (let k = 0; k < 3; k++) { const x = t[k]!, y = t[(k + 1) % 3]!, key = x < y ? `${x},${y}` : `${y},${x}`; const l = across.get(key); if (l) l.push(i); else across.set(key, [i]); } });
  const near: number[][] = s.tris.map(() => []);
  for (const l of across.values()) for (const i of l) for (const j of l) if (i !== j) near[i]!.push(j);
  // a triangle whose neighbours mostly say otherwise goes with them: straighter seams
  for (let pass = 0; pass < 4; pass++) label.forEach((l, i) => { const other = near[i]!.filter((j) => label[j] !== l); if (other.length >= 2 && label[other[0]!] === label[other[1]!]) label[i] = label[other[0]!]!; });
  const piece = new Int32Array(s.tris.length).fill(-1), pieces: number[][] = [];
  s.tris.forEach((_, start) => {
    if (piece[start] >= 0) return;
    const list = [start];
    piece[start] = pieces.length;
    for (let h = 0; h < list.length; h++) for (const j of near[list[h]!]!) if (piece[j] < 0 && label[j] === label[start]) { piece[j] = pieces.length; list.push(j); }
    pieces.push(list);
  });
  // scraps join the piece they touch most
  const area = (l: number[]) => l.reduce((a, i) => a + len(normal[i]!), 0), whole = area(s.tris.map((_, i) => i));
  for (const [n, list] of pieces.entries()) {
    if (!list.length || area(list) > whole * 0.01) continue;
    const touch = new Map<number, number>();
    for (const i of list) for (const j of near[i]!) if (piece[j] !== n) touch.set(piece[j]!, (touch.get(piece[j]!) ?? 0) + 1);
    const to = [...touch].sort((x, y) => y[1] - x[1])[0]?.[0];
    if (to === undefined) continue;
    for (const i of list) { piece[i] = to; pieces[to]!.push(i); }
    list.length = 0;
  }
  const out = pieces.filter((l) => l.length).map((l) => l.map((i) => s.tris[i]!));
  if (out.length > MAX_PANELS) throw new Error('tooMany');
  return out;
}

// ---- laying one flat ----

/** Conjugate gradients for a symmetric positive system given by its product, scaled by its diagonal. */
function solve(apply: (x: Float64Array) => Float64Array, rhs: Float64Array, x: Float64Array, diag: Float64Array, steps: number, enough = 1e-12): Float64Array {
  const r = apply(x).map((v, i) => rhs[i]! - v), z = r.map((v, i) => v / (diag[i]! || 1)), p = z.slice();
  let rz = r.reduce((s, v, i) => s + v * z[i]!, 0);
  const stop = rz * enough;
  for (let k = 0; k < steps && rz > stop && rz > 1e-20; k++) {
    const q = apply(p), a = rz / p.reduce((s, v, i) => s + v * q[i]!, 0);
    for (let i = 0; i < x.length; i++) { x[i]! += a * p[i]!; r[i]! -= a * q[i]!; z[i] = r[i]! / (diag[i]! || 1); }
    const next = r.reduce((s, v, i) => s + v * z[i]!, 0);
    for (let i = 0; i < p.length; i++) p[i] = z[i]! + (next / rz) * p[i]!;
    rz = next;
  }
  return x;
}

/** Each triangle in its own plane, the first corner at the origin. */
const local = (verts: V3[], [a, b, c]: Tri): [P2, P2, P2] => {
  const e = sub(verts[b]!, verts[a]!), f = sub(verts[c]!, verts[a]!), l = len(e), x = l ? dot(e, f) / l : 0;
  return [[0, 0], [l, 0], [x, Math.sqrt(Math.max(0, dot(f, f) - x * x))]];
};

/** Seen square on, from the way the panel faces on average: no part of it lies over another when no triangle faces away. */
function seen(verts: V3[], tris: Tri[]): P2[] {
  const n = unit(tris.reduce((sum, [a, b, c]) => add(sum, cross(sub(verts[b]!, verts[a]!), sub(verts[c]!, verts[a]!))), [0, 0, 0] as V3));
  const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(n, u);
  return verts.map((p) => [dot(p, u), dot(p, v)]);
}

/** As rigid as possible: turn each triangle to best fit, then move the corners to suit them all; repeat. Keeps lengths where it can. */
function rigid(tris: Tri[], shape: Array<[P2, P2, P2]>, uv: P2[], rounds: number): P2[] {
  const n = uv.length;
  // half-edge terms with cotangent weights (never negative, so the system stays solvable)
  const terms = tris.flatMap((t, f) => [0, 1, 2].map((k) => {
    const s = shape[f]!, i = k, j = (k + 1) % 3, o = (k + 2) % 3;
    const u: P2 = [s[i]![0] - s[o]![0], s[i]![1] - s[o]![1]], v: P2 = [s[j]![0] - s[o]![0], s[j]![1] - s[o]![1]];
    const cot = (u[0] * v[0] + u[1] * v[1]) / Math.max(1e-12, Math.abs(u[0] * v[1] - u[1] * v[0]));
    return { f, a: t[i]!, b: t[j]!, w: Math.max(0.05, cot / 2), e: [s[i]![0] - s[j]![0], s[i]![1] - s[j]![1]] as P2 };
  }));
  const diag = new Float64Array(n);
  for (const t of terms) { diag[t.a]! += t.w; diag[t.b]! += t.w; }
  const lap = (x: Float64Array) => { const y = new Float64Array(n); for (const t of terms) { const d = t.w * (x[t.a]! - x[t.b]!); y[t.a]! += d; y[t.b]! -= d; } y[0]! += diag[0]! * x[0]!; return y; };   // the first corner holds the sheet
  const pre = diag.slice(); pre[0]! *= 2;
  let at = uv;
  for (let r = 0; r < rounds; r++) {
    const c = new Float64Array(tris.length), s = new Float64Array(tris.length);
    for (const t of terms) { const dx = at[t.a]![0] - at[t.b]![0], dy = at[t.a]![1] - at[t.b]![1]; c[t.f]! += t.w * (dx * t.e[0] + dy * t.e[1]); s[t.f]! += t.w * (dy * t.e[0] - dx * t.e[1]); }
    const bx = new Float64Array(n), by = new Float64Array(n);
    for (const t of terms) {
      const h = Math.hypot(c[t.f]!, s[t.f]!) || 1, co = c[t.f]! / h, si = s[t.f]! / h, x = t.w * (co * t.e[0] - si * t.e[1]), y = t.w * (si * t.e[0] + co * t.e[1]);
      bx[t.a]! += x; bx[t.b]! -= x; by[t.a]! += y; by[t.b]! -= y;
    }
    bx[0]! += diag[0]! * at[0]![0]; by[0]! += diag[0]! * at[0]![1];
    const xs = solve(lap, bx, Float64Array.from(at, (p) => p[0]), pre, 60, 1e-8), ys = solve(lap, by, Float64Array.from(at, (p) => p[1]), pre, 60, 1e-8);
    const moved = Math.max(...at.map((p, i) => Math.abs(p[0] - xs[i]!) + Math.abs(p[1] - ys[i]!)));
    at = at.map((_, i): P2 => [xs[i]!, ys[i]!]);
    if (moved < 0.15) break;
  }
  return at;
}

function strains(shape: Array<[P2, P2, P2]>, tris: Tri[], uv: P2[]): number[] {
  return tris.map((t, f) => {
    const [, p1, p2] = shape[f]!, q0 = uv[t[0]]!, u: P2 = [uv[t[1]]![0] - q0[0], uv[t[1]]![1] - q0[1]], v: P2 = [uv[t[2]]![0] - q0[0], uv[t[2]]![1] - q0[1]];
    const d = p1[0] * p2[1];
    if (!(d > 1e-9)) return 0;
    // the map from the true triangle to the flat one; its two stretches are the singular values
    const a = u[0] / p1[0], b = (v[0] - a * p2[0]) / p2[1], c = u[1] / p1[0], e = (v[1] - c * p2[0]) / p2[1];
    const q = Math.hypot(a + e, c - b) / 2, r = Math.hypot(a - e, c + b) / 2;
    return Math.max(Math.abs(q + r - 1), Math.abs(Math.abs(q - r) - 1));
  });
}

/** Turn the flat panel so that it lies in the smallest upright box, long side across. */
function squared(uv: P2[]): P2[] {
  const box = (a: number) => { const c = Math.cos(a), s = Math.sin(a); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of uv) { const u = c * x - s * y, v = s * x + c * y; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; } return { w: x1 - x0, h: y1 - y0 }; };
  let best = 0, area = Infinity;
  for (let k = 0; k < 360; k++) { const a = (k * Math.PI) / 360, b = box(a); if (b.w * b.h < area - 1e-6) { area = b.w * b.h; best = a; } }
  if (box(best).h > box(best).w) best += Math.PI / 2;
  const c = Math.cos(best), s = Math.sin(best);
  return uv.map(([x, y]) => [c * x - s * y, s * x + c * y]);
}

/** The border of a panel as loops of vertex numbers. */
function borders(tris: Tri[]): number[][] {
  const count = new Map<string, number>();
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const t of tris) for (let k = 0; k < 3; k++) { const id = key(t[k]!, t[(k + 1) % 3]!); count.set(id, (count.get(id) ?? 0) + 1); }
  const next = new Map<number, number[]>();
  for (const t of tris) for (let k = 0; k < 3; k++) { const a = t[k]!, b = t[(k + 1) % 3]!; if (count.get(key(a, b)) === 1) { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); } }
  const loops: number[][] = [];
  for (const [start, list] of next) while (list.length) {
    const loop = [start];
    for (let n = list.pop()!; n !== start && loop.length <= count.size;) { loop.push(n); const l = next.get(n); if (!l?.length) break; n = l.pop()!; }
    if (loop.length > 2) loops.push(loop);
  }
  return loops.sort((a, b) => b.length - a.length);
}

export function flatPanels(skin: Surface, split: Split): Flattened {
  const s = sew(skin);
  const panels = charts(s, split).map((ts): Panel => {
    const ix = new Map<number, number>(), verts: V3[] = [];
    const use = (i: number) => { let n = ix.get(i); if (n === undefined) { n = verts.push(s.verts[i]!) - 1; ix.set(i, n); } return n; };
    const tris = ts.map((t): Tri => [use(t[0]), use(t[1]), use(t[2])]);
    const shape = tris.map((t) => local(verts, t));
    const uv = squared(rigid(tris, shape, seen(verts, tris), 40));
    const strain = strains(shape, tris, uv), area = shape.map((p) => (p[1][0] * p[2][1]) / 2), total = area.reduce((a, b) => a + b, 0) || 1;
    // the worst that matters: 99% of the panel's area stretches no more than this (a sliver triangle says nothing about the sheet)
    let seenArea = 0, worst = 0;
    for (const i of strain.map((_, k) => k).sort((x, y) => strain[x]! - strain[y]!)) { worst = strain[i]!; seenArea += area[i]!; if (seenArea >= 0.99 * total) break; }
    return { verts, tris, uv, strain, maxStrain: worst, meanStrain: strain.reduce((a, e, i) => a + e * area[i]!, 0) / total, outline: borders(tris) };
  });
  return { panels };
}

/** Lines on the skin, as runs on each panel. */
export function mapToPanels(f: Flattened, wires: Wire[]): P2[][][] {
  const out: P2[][][] = f.panels.map(() => []);
  if (!wires.length) return out;
  const verts: V3[] = [], tris: Tri[] = [], of: Array<[number, number]> = [];
  f.panels.forEach((p, n) => { const base = verts.length; verts.push(...p.verts); p.tris.forEach((t, i) => { tris.push([t[0] + base, t[1] + base, t[2] + base]); of.push([n, i]); }); });
  const tree = new Tree(verts, tris);
  const place = (point: V3): [number, P2] => {
    const hit = tree.nearest(point), [n, i] = of[hit.tri]!, p = f.panels[n]!, t = p.tris[i]!;
    const [a, b, c] = [p.verts[t[0]]!, p.verts[t[1]]!, p.verts[t[2]]!];
    const m = cross(sub(b, a), sub(c, a)), l2 = dot(m, m) || 1;
    const wb = dot(cross(sub(hit.point, a), sub(c, a)), m) / l2, wc = dot(cross(sub(b, a), sub(hit.point, a)), m) / l2;
    return [n, [0, 1].map((k) => (1 - wb - wc) * p.uv[t[0]]![k as 0] + wb * p.uv[t[1]]![k as 0] + wc * p.uv[t[2]]![k as 0]) as P2];
  };
  for (const w of wires) {
    const pts = w.closed ? [...w.points, w.points[0]!] : w.points;
    let run: P2[] = [], on = -1;
    for (const p of pts) {
      const [n, q] = place(p);
      if (n !== on) { if (run.length > 1) out[on]!.push(run); run = []; on = n; }
      run.push(q);
    }
    if (run.length > 1) out[on]!.push(run);
  }
  return out;
}

/** Green where the sheet keeps its size, through yellow to red at 10% stretch or shrink. */
export const strainColour = (e: number): string => `hsl(${Math.round(120 * (1 - Math.min(1, e / 0.1)))} 75% 72%)`;

const smooth = (pts: P2[]): P2[] => { let p = pts; for (let k = 0; k < 3; k++) p = p.map((q, i): P2 => { const a = p[(i + p.length - 1) % p.length]!, b = p[(i + 1) % p.length]!; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; }); return p; };

/** A closed outline moved `by` outwards: each corner goes out along the mitre of its two sides (held short at sharp corners). */
function grown(pts: P2[], by: number): P2[] {
  const n = pts.length;
  const area = pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % n]![1] - pts[(i + 1) % n]![0] * y, 0);
  const way = area >= 0 ? 1 : -1;
  const out = (a: P2, b: P2): P2 => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [(way * dy) / l, (-way * dx) / l]; };
  return pts.map((p, i): P2 => {
    const a = out(pts[(i + n - 1) % n]!, p), b = out(p, pts[(i + 1) % n]!);
    const k = by / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

/** The panels side by side, full size, y down. With `colours`, every triangle filled by its strain (`tag.id` carries the colour). */
export function panelPrims(f: Flattened, lines: P2[][][], colours: boolean, allowance = 0): { prims: Prim[]; size: P2 } {
  const boxes = f.panels.map((p) => { const xs = p.uv.map((q) => q[0]), ys = p.uv.map((q) => q[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; });
  const base = Math.max(10, Math.max(...boxes.map((b) => Math.max(b.w, b.h))) * 0.06), text = base * 0.45, gap = base + 2 * allowance;
  const wide = Math.max(...boxes.map((b) => b.w), Math.sqrt(boxes.reduce((s, b) => s + (b.w + gap) * (b.h + gap), 0)) * 1.6);
  const prims: Prim[] = [];
  let x = gap, y = gap, row = 0, right = 0;
  const order = f.panels.map((_, i) => i).sort((i, j) => boxes[j]!.h - boxes[i]!.h);
  for (const i of order) {
    const p = f.panels[i]!, b = boxes[i]!;
    if (x > gap && x + b.w + 2 * allowance > wide) { x = gap; y += row + gap + text * 1.6; row = 0; }
    const put = ([u, v]: P2): P2 => [x + allowance + u - b.x, y + text * 1.6 + allowance + b.h - (v - b.y)];
    if (colours) p.tris.forEach((t, k) => prims.push({ t: 'poly', pts: t.flatMap((n) => put(p.uv[n]!)), w: 0, layer: 'hatch', fill: true, tag: { id: strainColour(p.strain[k]!), kind: 'view' } as never }));
    p.outline.forEach((loop, k) => {
      const seam = smooth(loop.map((n) => p.uv[n]!));
      // the longest loop is the panel's edge: with an allowance that one is cut further out, and the seam shown as the line to join on
      if (allowance > 0 && !k) prims.push({ t: 'poly', pts: grown(seam, allowance).flatMap(put), w: 0.6, layer: 'visible', closed: true }, { t: 'poly', pts: seam.flatMap(put), w: 0.25, layer: 'center', dash: [4, 2], closed: true });
      else prims.push({ t: 'poly', pts: seam.flatMap(put), w: 0.6, layer: 'visible', closed: true });
    });
    for (const run of lines[i] ?? []) prims.push({ t: 'poly', pts: run.flatMap(put), w: 0.35, layer: 'thin' });
    prims.push({ t: 'text', x, y: y + text, s: `Panel ${i + 1}: stretch ${(p.meanStrain * 100).toFixed(1)}% typical, 99% within ${(p.maxStrain * 100).toFixed(0)}%`, size: text, anchor: 'start', rot: 0, layer: 'text' });
    x += b.w + 2 * allowance + gap; row = Math.max(row, b.h + 2 * allowance); right = Math.max(right, x);
  }
  return { prims, size: [Math.max(right, gap + 90 * (text / 4)), y + row + gap + text * 1.6] };
}

