// Shapes drawn several times: the fins of a heat sink as seven rectangles in one sketch, the teeth of a rack or a gear in one outline.
// Nothing in the history ties them together, but a person who pulls one mostly means them all.
import { dot2, sampled, sideFrame, type SideRef } from './outline';
import type { Feat, V2 } from './types';
import type { Ent, Pt } from './solve2d';

/** The sides that match the pulled one, itself first. `even`: at least three, evenly spaced in a row, a grid or a ring. */
export interface Alike { sides: SideRef[]; count: number; even: boolean; what: string }

/** One edge of a closed outline, walked with the inside on the left. */
export interface Edge { id: string; line: boolean; /** Points along it. */ pts: V2[]; /** The points in the frame of its own chord, both ways round. */ sig: number[]; back: number[]; dir: number; len: number }
export interface Loop { sketch: string; edges: Edge[]; mid: V2; area: number; size: number; convex: boolean; hole: boolean }

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: V2): number => Math.hypot(a[0], a[1]);
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** Coordinates rounded to a thousandth still match, a hundredth of difference does not. */
const TOL = 3e-3;
/** Two directions agree when the end of a side of length `l` is off by less than that. */
export const agree = (turn: number, l: number): boolean => Math.abs(wrap(turn)) * l < 2 * TOL && Math.abs(wrap(turn)) < 0.05;

/** The points in the frame that has the chord as its x axis. `flip` looks at it in a mirror. */
function local(pts: V2[], flip = false): number[] {
  const a = pts[0], d = sub(pts[pts.length - 1], a), l = len(d) || 1, x: V2 = [d[0] / l, d[1] / l];
  return pts.flatMap((p) => { const q = sub(p, a); return [dot2(q, x), (flip ? -1 : 1) * (q[1] * x[0] - q[0] * x[1])]; });
}
const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < TOL);

/** The closed outlines of a sketch. */
export function loopsOf(sk: Feat): Loop[] {
  const at = new Map((sk.points as Pt[]).map((p) => [p.id, [p.x, p.y] as V2]));
  const key = (p: V2): string => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;
  const open: Array<{ e: Ent; pts: V2[] }> = [], use = new Map<string, number[]>();
  for (const e of (sk.entities ?? []) as Ent[]) {
    if (e.construction) continue;
    const pts = sampled(e, at);
    if (!pts) continue;
    open.push({ e, pts });
    for (const p of [pts[0], pts[pts.length - 1]]) { const l = use.get(key(p)); if (l) l.push(open.length - 1); else use.set(key(p), [open.length - 1]); }
  }
  const out: Loop[] = [], seen = new Set<number>();
  for (let i = 0; i < open.length; i++) {
    if (seen.has(i)) continue;
    const run: Array<{ e: Ent; pts: V2[] }> = [];
    let k = i, rev = false, ok = true;
    for (;;) {
      seen.add(k);
      const pts = rev ? [...open[k].pts].reverse() : open[k].pts;
      run.push({ e: open[k].e, pts });
      const end = key(pts[pts.length - 1]), l = use.get(end)!;
      if (l.length !== 2) { ok = false; break; }
      const next = l[0] === k ? l[1] : l[0];
      if (next === i) { ok = run.length > 1 && key(run[0].pts[0]) === end; break; }
      if (seen.has(next)) { ok = false; break; }
      k = next;
      rev = key(open[k].pts[0]) !== end;
    }
    if (ok && run.length > 2) out.push(loop(sk.id, run));
  }
  for (const a of out) a.hole = out.filter((b) => b !== a && inside(a.edges[0].pts[0], b)).length % 2 === 1;
  return out;
}

function loop(sketch: string, run: Array<{ e: Ent; pts: V2[] }>): Loop {
  const ring = (r: typeof run): V2[] => r.flatMap((x) => x.pts.slice(0, -1));
  let pts = ring(run), area = 0, cx = 0, cy = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], c = p[0] * q[1] - q[0] * p[1]; area += c / 2; cx += (p[0] + q[0]) * c / 6; cy += (p[1] + q[1]) * c / 6; });
  const mid: V2 = [cx / area, cy / area];
  if (area < 0) { run = run.map((x) => ({ e: x.e, pts: [...x.pts].reverse() })).reverse(); pts = ring(run); }
  const turns = pts.map((p, i) => { const a = sub(p, pts[(i + pts.length - 1) % pts.length]), b = sub(pts[(i + 1) % pts.length], p); return a[0] * b[1] - a[1] * b[0]; });
  const edges = run.map((x): Edge => {
    const d = sub(x.pts[x.pts.length - 1], x.pts[0]);
    return { id: x.e.id, line: x.e.type === 'line', pts: x.pts, sig: local(x.pts), back: local([...x.pts].reverse(), true), dir: Math.atan2(d[1], d[0]), len: len(d) };
  });
  return { sketch, edges, mid, area: Math.abs(area), size: Math.max(...pts.map((p) => len(sub(p, mid)))), convex: turns.every((t) => t > -1e-9), hole: false };
}

function inside(p: V2, l: Loop): boolean {
  let n = false;
  for (const e of l.edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) n = !n; }
  return n;
}

/** Ways to lay outline `a` on outline `b`: which edge of `b` side `i` of `a` comes to lie on, by how much it is turned, and whether in a mirror. */
export function lay(a: Loop, b: Loop, i: number): Array<{ to: number; turn: number; mirror: boolean }> {
  const n = a.edges.length, out: Array<{ to: number; turn: number; mirror: boolean }> = [];
  if (b.edges.length !== n || a.hole !== b.hole || Math.abs(a.area - b.area) > TOL * (a.size + b.size) * 4) return out;
  const A = a.edges, B = b.edges, m = (k: number): number => ((k % n) + n) % n;
  const long = A.reduce((k, e, j) => (e.len > A[k].len ? j : k), 0);         // the turn is read off the longest side
  for (let s = 0; s < n; s++) {
    const turn = wrap(B[m(long + s)].dir - A[long].dir);
    if (A.every((e, k) => { const f = B[m(k + s)]; return e.line === f.line && same(e.sig, f.sig) && agree(f.dir - e.dir - turn, e.len); })) out.push({ to: m(i + s), turn, mirror: false });
    // in a mirror the walk goes the other way round
    const sum = wrap(B[m(s - long)].dir + Math.PI + A[long].dir);
    if (A.every((e, k) => { const f = B[m(s - k)]; return e.line === f.line && same(e.sig, f.back) && agree(f.dir + Math.PI + e.dir - sum, e.len); })) out.push({ to: m(s - i), turn: sum, mirror: true });
  }
  return out;
}

/** Points in a row or on a full grid with equal steps. */
function rowOrGrid(p: V2[]): boolean {
  if (p.length < 3) return false;
  const near = p.slice(1).map((q) => sub(q, p[0])).sort((a, b) => len(a) - len(b)), u = near[0], v = near.find((d) => Math.abs(u[0] * d[1] - u[1] * d[0]) > 1e-3 * len(u) * len(d));
  if (len(u) < TOL) return false;
  const det = v ? u[0] * v[1] - u[1] * v[0] : 0, uu = dot2(u, u), cell = new Set<string>();
  const ij = p.map((q): V2 => { const d = sub(q, p[0]); return v ? [(d[0] * v[1] - d[1] * v[0]) / det, (u[0] * d[1] - u[1] * d[0]) / det] : [dot2(d, u) / uu, 0]; });
  for (const [i, j] of ij) { if (Math.abs(i - Math.round(i)) * len(u) > TOL * 2 || (v && Math.abs(j - Math.round(j)) * len(v) > TOL * 2)) return false; cell.add(`${Math.round(i)},${Math.round(j)}`); }
  const span = (k: 0 | 1): number => { const l = ij.map((x) => Math.round(x[k])); return Math.max(...l) - Math.min(...l) + 1; };
  return cell.size === p.length && span(0) * span(1) === p.length;
}

/** The centre of the circle the points lie on, evenly spaced (all the way round or a part of it). */
function ringOf(p: V2[]): V2 | null {
  if (p.length < 3) return null;
  // three that lie far apart: next to each other their rounding would throw the centre off
  const most = (f: (q: V2) => number): V2 => p.reduce((x, q) => (f(q) > f(x) ? q : x));
  const a = p[0], b = most((q) => len(sub(q, a))), c = most((q) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])));
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const s = [a, b, c].map((q) => dot2(q, q)), o: V2 = [(s[0] * (b[1] - c[1]) + s[1] * (c[1] - a[1]) + s[2] * (a[1] - b[1])) / d, (s[0] * (c[0] - b[0]) + s[1] * (a[0] - c[0]) + s[2] * (b[0] - a[0])) / d];
  const r = len(sub(a, o));
  if (r > 1e5 || p.some((q) => Math.abs(len(sub(q, o)) - r) > TOL * 2)) return null;
  const t = p.map((q) => Math.atan2(q[1] - o[1], q[0] - o[0])).sort((x, y) => x - y), gap = t.map((x, i) => (i ? x - t[i - 1] : x + 2 * Math.PI - t[t.length - 1])).sort((x, y) => x - y);
  return gap.slice(0, -1).every((g) => Math.abs(g - gap[0]) * r < TOL * 3) ? o : null;
}

export const noun = (l: Loop, cut: boolean): string => {
  if (cut || l.hole) return 'cutouts';
  const long = Math.max(...l.edges.map((e) => len(sub(e.pts[e.pts.length - 1], e.pts[0]))));
  return long * long > 6 * l.area ? 'fins' : 'shapes';
};

/** Outlines of the same shape as the one side `id` belongs to, in these sketches (the first one holds it). `n` is the way the side is pulled.
 * `real`: does a side make a face? Pockets left and right that are open to the outside only have a wall on the inner side: there the walls match. */
export function alikeLoops(sketches: Feat[], id: string, n: V2, cut: boolean, real: (sketch: string, id: string) => boolean = () => true): Alike | null {
  const all = sketches.flatMap(loopsOf), me = all.find((l) => l.sketch === sketches[0].id && l.edges.some((e) => e.id === id && e.line));
  if (!me) return null;
  const i = me.edges.findIndex((e) => e.id === id);
  const found = all.filter((l) => l !== me).map((l) => ({ l, ways: lay(me, l, i) })).filter((x) => x.ways.length);
  if (!found.length) return null;
  const mids = [me, ...found.map((x) => x.l)].map((l) => l.mid), moved = found.map((x) => x.ways.find((w) => !w.mirror && agree(w.turn, me.size)));
  const o = ringOf(mids), at = (p: V2): number => Math.atan2(p[1] - o![1], p[0] - o![0]);
  const turned = o && found.map((x) => x.ways.find((w) => !w.mirror && agree(w.turn - at(x.l.mid) + at(me.mid), me.size / 2)));
  const row = moved.every(Boolean), ring = !!turned && turned.every(Boolean), even = (row && (rowOrGrid(mids) || !!o)) || ring;
  // copies that only moved keep the same side; round a centre the side turns along; else the smallest turn, and a mirror when nothing else fits
  const pick = found.map((x, k) => (row && !(ring && !rowOrGrid(mids)) ? moved[k]! : ring ? turned![k]! : moved[k] ?? [...x.ways].sort((a, b) => Number(a.mirror) - Number(b.mirror) || Math.abs(a.turn) - Math.abs(b.turn))[0]));
  found.forEach((x, k) => {
    const has = (w: { to: number }): boolean => real(x.l.sketch, x.l.edges[w.to].id);
    if (!has(pick[k])) pick[k] = [...x.ways].sort((a, b) => Number(a.mirror) - Number(b.mirror) || Math.abs(a.turn) - Math.abs(b.turn)).find(has) ?? pick[k];
  });
  const out = sideFrame(me.edges[i].pts, n);
  return { sides: [{ sketch: me.sketch, id, n }, ...found.map((x, k): SideRef => { const e = x.l.edges[pick[k].to]; return { sketch: x.l.sketch, id: e.id, n: out(e.pts) }; })], count: found.length + 1, even, what: noun(me, cut) };
}

/** Repeats inside one outline: the teeth of a rack or a gear. Side `id` and the sides that match it in the others. */
export function alikeTeeth(sk: Feat, id: string, n: V2): Alike | null {
  const me = loopsOf(sk).find((l) => l.edges.some((e) => e.id === id && e.line));
  if (!me || me.convex) return null;                               // the sides of a hexagon are not shapes of their own
  const E = me.edges, N = E.length, i = E.findIndex((e) => e.id === id), m = (k: number): number => ((k % N) + N) % N;
  const eq = (a: number, b: number): boolean => E[m(a)].line === E[m(b)].line && same(E[m(a)].sig, E[m(b)].sig);
  const bend = (a: number): number => wrap(E[m(a + 1)].dir - E[m(a)].dir);
  let best: number[] = [];
  for (let p = 2; p <= N / 3 && !best.length; p++) {
    const w = Math.max(3, p - 1);                                  // a tooth without the gap after it, as the last one of a rack has none
    // the window of `w` edges round the side that is found most often
    for (let s = i - w + 1; s <= i; s++) {
      const fits = (k: number): boolean => { for (let q = 0; q < w; q++) if (!eq(s + q, s + q + k * p) || (q < w - 1 && !agree(bend(s + q) - bend(s + q + k * p), Math.min(E[m(s + q)].len, E[m(s + q + 1)].len)))) return false; return true; };
      const got = [0];
      for (let k = 1; got.length * p < N && fits(k); k++) got.push(k);
      for (let k = -1; got.length * p < N && fits(k); k--) got.push(k);
      if (got.length < 3 || got.length <= best.length) continue;
      const lo = Math.min(...got) * p, hi = Math.max(...got) * p, at = got.map((k) => m(i + k * p));
      if (new Set(at).size !== at.length || !Array.from({ length: Math.min(N, hi - lo) }, (_, k) => bend(s + lo + k)).some((b) => b < -1e-9)) continue;       // they must stand out or cut in, not be corners of the body
      const mids = at.map((k): V2 => { const a = E[k].pts[0], b = E[k].pts[E[k].pts.length - 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; });
      if (rowOrGrid(mids) || ringOf(mids)) best = at;
    }
  }
  if (!best.length) return null;
  const out = sideFrame(E[i].pts, n);
  return { sides: best.map((k) => ({ sketch: sk.id, id: E[k].id, n: k === i ? n : out(E[k].pts) })), count: best.length, even: true, what: 'teeth' };
}

/** Other features made the same way from a sketch of the same shape: same type, same numbers, same plane. The feature itself first. */
export function equalFeatures(doc: { features: Feat[] }, f: Feat): Feat[] {
  const skip = new Set(['id', 'name', 'sketch', 'group', 'seq']), plain = (x: Feat, no: Set<string>): string => JSON.stringify(Object.keys(x).filter((k) => !no.has(k)).sort().map((k) => [k, x[k]]));
  const sk = doc.features.find((x) => x.id === f.sketch), me = plain(f, skip);
  if (sk?.type !== 'sketch') return [f];
  const plane = JSON.stringify(sk.plane);
  return [f, ...doc.features.filter((g) => { const s = g !== f && !g.suppressed && g.type === f.type && doc.features.find((x) => x.id === g.sketch); return s && s !== sk && s.type === 'sketch' && JSON.stringify(s.plane) === plane && plain(g, skip) === me; })];
}
