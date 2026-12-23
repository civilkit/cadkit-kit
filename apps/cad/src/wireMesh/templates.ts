// Full-size bending templates, one for each wire: lay the wire on the paper and bend it to the line. A wire that lies in a plane is exact;
// one that does not is shown from two sides with a bend table. Crossings with other wires are marked.
import { toDxf, toPdfPages } from '../drawing/output';
import { toSvg, type Prim } from '../drawing/render';
import { wireLength, type Wire } from './frame';
import { add, cross, dot, len, mul, sub, unit, type V3 } from './surface';

type P2 = [number, number];
export const PAGE: P2 = [210, 297];
const MARGIN = 10, USE: P2 = [PAGE[0] - 2 * MARGIN, PAGE[1] - 2 * MARGIN - 12];

/** The corners of a wire with points closer than `tol` to the line between their neighbours left out (Douglas-Peucker). */
export function corners(w: Wire, tol: number): V3[] {
  const p = w.closed ? [...w.points, w.points[0]!] : w.points;
  const keep = new Set([0, p.length - 1]);
  const split = (a: number, b: number) => {
    let far = tol, at = -1;
    const d = sub(p[b]!, p[a]!), l = dot(d, d);
    for (let i = a + 1; i < b; i++) {
      const t = l ? Math.max(0, Math.min(1, dot(sub(p[i]!, p[a]!), d) / l)) : 0, off = len(sub(p[i]!, add(p[a]!, mul(d, t))));
      if (off > far) { far = off; at = i; }
    }
    if (at >= 0) { keep.add(at); split(a, at); split(at, b); }
  };
  split(0, p.length - 1);
  return [...keep].sort((a, b) => a - b).map((i) => p[i]!);
}

export interface Bend { /** straight length before the bend (mm) */ length: number; /** bend angle at its end (deg), 0 at the last */ bend: number; /** turn of this bend's plane from the one before (deg) */ turn: number }
export function bendTable(w: Wire, tol: number): Bend[] {
  const p = corners(w, tol), deg = 180 / Math.PI;
  let before: V3 | null = null;
  return p.slice(1).map((q, i) => {
    const d = sub(q, p[i]!), next = p[i + 2] ? sub(p[i + 2]!, q) : null;
    let bend = 0, turn = 0;
    if (next) {
      const a = unit(d), b = unit(next), n = cross(a, b);
      bend = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * deg;
      if (len(n) > 1e-6) { const u = unit(n); if (before) turn = Math.acos(Math.max(-1, Math.min(1, dot(before, u)))) * deg; before = u; }
    }
    return { length: len(d), bend, turn };
  });
}

/** Directions of a point set, longest spread first (Jacobi rotations on the covariance). */
function axes(pts: V3[]): [V3, V3, V3] {
  const mid = mul(pts.reduce(add, [0, 0, 0] as V3), 1 / pts.length);
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const p of pts) { const d = sub(p, mid); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i]![j]! += d[i]! * d[j]!; }
  for (let sweep = 0; sweep < 30; sweep++) for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
    if (Math.abs(m[i]![j]!) < 1e-12) continue;
    const a = 0.5 * Math.atan2(2 * m[i]![j]!, m[j]![j]! - m[i]![i]!), c = Math.cos(a), s = Math.sin(a);
    for (const r of m) { const x = r[i]!, y = r[j]!; r[i] = c * x - s * y; r[j] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = m[i]![k]!, y = m[j]![k]!; m[i]![k] = c * x - s * y; m[j]![k] = s * x + c * y; }
    for (const r of v) { const x = r[i]!, y = r[j]!; r[i] = c * x - s * y; r[j] = s * x + c * y; }
  }
  const order = [0, 1, 2].sort((i, j) => m[j]![j]! - m[i]![i]!);
  return order.map((i) => unit([v[0]![i]!, v[1]![i]!, v[2]![i]!])) as [V3, V3, V3];
}

export interface Flat { planar: boolean; /** full size, mm, from (0, 0): the face view, and for a wire out of plane the view from its side */ views: P2[][]; /** how far out of its plane (mm) */ depth: number }
export function flatten(w: Wire, tol = 0.5): Flat {
  const pts = w.closed ? [...w.points, w.points[0]!] : w.points;
  const [u, v, n] = axes(w.points);
  const see = (a: V3, b: V3): P2[] => {
    const xy = pts.map((p): P2 => [dot(p, a), dot(p, b)]), x0 = Math.min(...xy.map((q) => q[0])), y0 = Math.min(...xy.map((q) => q[1]));
    return xy.map(([x, y]) => [x - x0, y - y0]);
  };
  const h = pts.map((p) => dot(p, n)), depth = Math.max(...h) - Math.min(...h), planar = depth <= tol;
  return { planar, depth, views: planar ? [see(u, v)] : [see(u, v), see(u, n)] };
}

export interface Mark { along: number; wire: number }
/** For each wire, where the others pass within `reach` of it, as the distance from its start. */
export function marks(wires: Wire[], reach: number): Mark[][] {
  const step = Math.max(reach, 1), cell = step * 2, grid = new Map<string, Array<{ w: number; p: V3; along: number }>>();
  const samples = wires.map((w, i) => {
    const pts = w.closed ? [...w.points, w.points[0]!] : w.points, out: Array<{ w: number; p: V3; along: number }> = [];
    let run = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      const d = sub(pts[k + 1]!, pts[k]!), l = len(d), n = Math.max(1, Math.ceil(l / (step / 2)));
      for (let j = 0; j < n; j++) out.push({ w: i, p: add(pts[k]!, mul(d, j / n)), along: run + (l * j) / n });
      run += l;
    }
    out.push({ w: i, p: pts.at(-1)!, along: run });
    for (const s of out) { const key = s.p.map((x) => Math.floor(x / cell)).join(); const at = grid.get(key); if (at) at.push(s); else grid.set(key, [s]); }
    return out;
  });
  return samples.map((mine, i) => {
    // the nearest approach to each other wire in each stretch of this one
    const near: Array<{ along: number; wire: number; d: number }> = [];
    for (const s of mine) {
      const c = s.p.map((x) => Math.floor(x / cell));
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const o of grid.get(`${c[0]! + dx},${c[1]! + dy},${c[2]! + dz}`) ?? []) {
        if (o.w === i) continue;
        const d = len(sub(o.p, s.p));
        if (d > reach) continue;
        const had = near.find((m) => m.wire === o.w + 1 && Math.abs(m.along - s.along) <= 4 * reach);
        if (!had) near.push({ along: s.along, wire: o.w + 1, d }); else if (d < had.d) { had.d = d; had.along = s.along; }
      }
    }
    // a closed loop ends where it starts: what is met there is one crossing
    const total = mine.at(-1)!.along;
    const once = wires[i]!.closed ? near.filter((m) => !(m.along > total - 4 * reach && near.some((o) => o.wire === m.wire && o.along < 4 * reach))) : near;
    return once.sort((a, b) => a.along - b.along).map((m) => ({ along: Math.round(m.along * 10) / 10, wire: m.wire }));
  });
}

// ---- pages ----

interface Block { w: number; h: number; lines: Array<{ pts: P2[]; thin?: boolean }>; texts: Array<{ at: P2; s: string; size: number; bold?: boolean }> }

/** The point a distance along a view's line, and the direction there. The distance is measured on the wire itself. */
function alongView(view: P2[], wire: V3[], along: number): { p: P2; dir: P2 } {
  let run = 0;
  for (let i = 0; i + 1 < view.length; i++) {
    const l = len(sub(wire[i + 1]!, wire[i]!));
    if (run + l >= along || i + 2 === view.length) {
      const f = l ? Math.min(1, (along - run) / l) : 0, a = view[i]!, b = view[i + 1]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir: [(b[0] - a[0]) / d, (b[1] - a[1]) / d] };
    }
    run += l;
  }
  return { p: view[0]!, dir: [1, 0] };
}

function block(w: Wire, n: number, mk: Mark[], tol: number): Block {
  const flat = flatten(w, tol), pts = w.closed ? [...w.points, w.points[0]!] : w.points;
  const lines: Block['lines'] = [], texts: Block['texts'] = [];
  texts.push({ at: [0, 4], s: `Wire ${n}${w.rim ? ' (rim)' : ''} - ${wireLength(w).toFixed(0)} mm${w.closed ? ', closed loop' : ''}${flat.planar ? ', flat' : `, ${flat.depth.toFixed(0)} mm out of plane`}`, size: 4, bold: true });
  let y = 10, width = 110;
  flat.views.forEach((view, v) => {
    const w0 = Math.max(...view.map((q) => q[0])), h0 = Math.max(...view.map((q) => q[1]));
    if (!flat.planar) { texts.push({ at: [0, y], s: v ? 'From its side' : 'Face view', size: 3 }); y += 3; }
    const put = (q: P2): P2 => [q[0] + 3, y + 3 + h0 - q[1]];   // page y runs down
    lines.push({ pts: view.map(put) });
    // the start, and a tick across the wire at each crossing
    const s = put(view[0]!);
    lines.push({ pts: [[s[0] - 2, s[1] - 2], [s[0] + 2, s[1] + 2]] }, { pts: [[s[0] - 2, s[1] + 2], [s[0] + 2, s[1] - 2]] });
    if (!v) for (const m of mk) {
      const { p, dir } = alongView(view, pts, m.along), q = put(p);
      lines.push({ pts: [[q[0] + dir[1] * 2.5, q[1] + dir[0] * 2.5], [q[0] - dir[1] * 2.5, q[1] - dir[0] * 2.5]], thin: true });
      texts.push({ at: [q[0] + dir[1] * 3.5, q[1] + dir[0] * 3.5 + 1], s: String(m.wire), size: 2.5 });
    }
    width = Math.max(width, w0 + 10);
    y += h0 + 9;
  });
  if (!flat.planar) {
    texts.push({ at: [0, y], s: 'Bend table: straight length, then bend, then turn of the bend plane', size: 3 }); y += 4.5;
    bendTable(w, tol).forEach((b, i) => { texts.push({ at: [0, y], s: `${i + 1}.  ${b.length.toFixed(1)} mm   bend ${b.bend.toFixed(0)}°   turn ${b.turn.toFixed(0)}°`, size: 3 }); y += 4; });
  }
  if (mk.length) { const list = `Crossings (mm from X): ${mk.map((m) => `${m.along.toFixed(0)}→${m.wire}`).join(', ')}`; for (let i = 0; i < list.length; i += 100) { texts.push({ at: [0, y], s: list.slice(i, i + 100).replace(/→/g, ' x '), size: 2.8 }); y += 3.8; } }
  return { w: width, h: y + 2, lines, texts };
}

/** The part of a segment inside a box (Liang-Barsky). */
function clipSeg(a: P2, b: P2, w: number, h: number): [P2, P2] | null {
  let t0 = 0, t1 = 1;
  const d: P2 = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0]], [d[0], w - a[0]], [-d[1], a[1]], [d[1], h - a[1]]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [[a[0] + d[0] * t0, a[1] + d[1] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1]];
}

const draw = (b: Block, x: number, y: number, clip?: { from: P2 }): Prim[] => {
  const out: Prim[] = [], [fx, fy] = clip?.from ?? [0, 0];
  for (const l of b.lines) for (let i = 0; i + 1 < l.pts.length; i++) {
    let a: P2 = [l.pts[i]![0] - fx, l.pts[i]![1] - fy], c: P2 = [l.pts[i + 1]![0] - fx, l.pts[i + 1]![1] - fy];
    if (clip) { const s = clipSeg(a, c, USE[0], USE[1]); if (!s) continue; [a, c] = s; }
    out.push({ t: 'poly', pts: [x + a[0], y + a[1], x + c[0], y + c[1]], w: l.thin ? 0.18 : 0.4, layer: l.thin ? 'thin' : 'visible' });
  }
  for (const t of b.texts) {
    const at: P2 = [t.at[0] - fx, t.at[1] - fy];
    if (clip && (at[0] < 0 || at[1] < 0 || at[0] > USE[0] || at[1] > USE[1])) continue;
    out.push({ t: 'text', x: x + at[0], y: y + at[1], s: t.s, size: t.size, anchor: 'start', rot: 0, bold: t.bold, layer: 'text' });
  }
  return out;
};

/** A4 pages: small templates share a page, one too big for a page is spread over several to be taped together. */
export function templatePages(wires: Wire[], gauge: number): Prim[][] {
  const mk = marks(wires, gauge * 1.5), tol = Math.max(0.3, gauge / 3);
  const blocks = wires.map((w, i) => ({ n: i + 1, b: block(w, i + 1, mk[i]!, tol) })).sort((a, b) => b.b.h - a.b.h);
  const pages: Prim[][] = [];
  const foot = (p: Prim[], note: string): Prim[] => {
    const y = PAGE[1] - MARGIN;
    p.push({ t: 'poly', pts: [MARGIN, y, MARGIN + 50, y], w: 0.4, layer: 'visible' }, { t: 'poly', pts: [MARGIN, y - 2, MARGIN, y], w: 0.4, layer: 'visible' }, { t: 'poly', pts: [MARGIN + 50, y - 2, MARGIN + 50, y], w: 0.4, layer: 'visible' },
      { t: 'text', x: MARGIN + 53, y, s: `50 mm: check it, print at 100%. X = start of wire.${note}`, size: 2.8, anchor: 'start', rot: 0, layer: 'text' });
    return p;
  };
  let page: Prim[] | null = null, x = 0, y = 0, row = 0;
  for (const { n, b } of blocks) {
    if (b.w > USE[0] || b.h > USE[1]) {
      const cols = Math.ceil(b.w / USE[0]), rows = Math.ceil(b.h / USE[1]);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const made = draw(b, MARGIN, MARGIN, { from: [c * USE[0], r * USE[1]] });
        if (made.length) pages.push(foot(made, ` Wire ${n}: sheet ${r * cols + c + 1} of ${rows * cols} (row ${r + 1}, column ${c + 1}), edges butt together.`));
      }
      continue;
    }
    if (page && x + b.w > USE[0]) { x = 0; y += row + 4; row = 0; }
    if (!page || y + b.h > USE[1]) { page = []; pages.push(foot(page, '')); x = 0; y = 0; row = 0; }
    page.push(...draw(b, MARGIN + x, MARGIN + y));
    x += b.w + 4; row = Math.max(row, b.h);
  }
  return pages;
}

export const templateSvgs = (pages: Prim[][]): string[] => pages.map((p) => toSvg(p, PAGE));
export const templatePdf = (pages: Prim[][]): Uint8Array => toPdfPages(pages, PAGE);
/** One DXF with the pages side by side. */
export const templateDxf = (pages: Prim[][]): string => toDxf(pages.flatMap((p, i) => p.map((q): Prim => {
  const dx = i * (PAGE[0] + 20);
  if (q.t === 'poly') return { ...q, pts: q.pts.map((v, k) => (k % 2 ? v : v + dx)) };
  return q.t === 'text' ? { ...q, x: q.x + dx } : q;
})), [pages.length * (PAGE[0] + 20), PAGE[1]]);
