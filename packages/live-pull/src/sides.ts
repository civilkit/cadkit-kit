// Moving one straight side of a sketch along its normal, the way a person expects: the sides next to it keep their lines and get
// longer or shorter, a round corner keeps its radius and travels along, and every constraint still holds afterwards.
import type { Feat, V2 } from './types';
import { piece } from './pieces';
import { solveSketch, type Con, type Ent, type Extra, type Pt } from './solve2d';

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const plus = (a: V2, b: V2, k = 1): V2 => [a[0] + b[0] * k, a[1] + b[1] * k];
const dot2 = (a: V2, b: V2): number => a[0] * b[0] + a[1] * b[1];
const len = (a: V2): number => Math.hypot(a[0], a[1]);
const unit = (a: V2): V2 => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const TINY = 1e-6;

/** A sketch with quick look-ups; points at the same place count as one corner. */
class Net {
  pos = new Map<string, V2>();
  at = new Map<string, string[]>();
  fixed = new Set<string>();
  use = new Map<string, Ent[]>();
  ent = new Map<string, Ent>();
  private rep = new Map<string, string>();
  constructor(readonly sk: Feat) {
    const grid = new Map<string, string>();
    for (const p of (sk.points ?? []) as Pt[]) {
      this.pos.set(p.id, [p.x, p.y]);
      let home: string | undefined;
      const cx = Math.round(p.x / TINY), cy = Math.round(p.y / TINY);
      for (let i = -1; i < 2 && !home; i++) for (let j = -1; j < 2 && !home; j++) home = grid.get(`${cx + i},${cy + j}`);
      if (!home) { home = p.id; grid.set(`${cx},${cy}`, home); this.at.set(home, []); }
      this.rep.set(p.id, home);
      this.at.get(home)!.push(p.id);
      if (p.fixed && this.usesPoint(p.id)) this.fixed.add(home);
    }
    for (const e of (sk.entities ?? []) as Ent[]) {
      this.ent.set(e.id, e);
      if (e.construction) continue;
      for (const q of new Set(endsOf(e).map((k) => this.rep.get(k)))) if (q) { const l = this.use.get(q); if (l) l.push(e); else this.use.set(q, [e]); }
    }
  }
  private usesPoint(id: string): boolean { return ((this.sk.entities ?? []) as Ent[]).some((e) => !e.construction && [e.p1, e.p2, e.c, e.p].includes(id)); }
  corner(id: string): string { return this.rep.get(id) ?? id; }
  p(id: string): V2 { return this.pos.get(id)!; }
}
const endsOf = (e: Ent): string[] => (e.type === 'line' || e.type === 'arc' ? [e.p1, e.p2] : e.type === 'spline' || e.type === 'cvspline' ? (e.closed || !e.pts?.length ? [] : [e.pts[0], e.pts[e.pts.length - 1]]) : []);

const nets = new WeakMap<object, Net>();
const netOf = (sk: Feat): Net => { let n = nets.get(sk); if (!n) { n = new Net(sk); nets.set(sk, n); } return n; };

/** The unit normal of a straight side, or null. */
export function normalOf(sk: Feat, id: string): V2 | null {
  const n = netOf(sk), e = n.ent.get(id);
  if (e?.type !== 'line' || !n.pos.has(e.p1) || !n.pos.has(e.p2)) return null;
  const d = sub(n.p(e.p2), n.p(e.p1));
  return len(d) < 1e-9 ? null : unit([-d[1], d[0]]);
}

/** Where every point goes when side `id` moves by `s` along `n`, before constraints are looked at. Null when the sides next to it cannot follow. */
function slide(net: Net, id: string, n: V2, s: number, stiff: boolean): Map<string, V2> | null {
  const go = new Map<string, V2>();          // corner or centre -> new place
  const put = (c: string, q: V2): boolean => {
    if (net.fixed.has(c) && len(sub(q, net.p(c))) > 1e-9) return false;
    const old = go.get(c);
    if (old) return len(sub(old, q)) < 1e-7;
    go.set(c, q);
    return true;
  };
  const v: V2 = [n[0] * s, n[1] * s];
  const L = net.ent.get(id)!;
  const lineDir = (e: Ent): V2 => unit(sub(net.p(e.p2), net.p(e.p1)));
  const other = (e: Ent, c: string): string => (net.corner(e.p1) === c ? net.corner(e.p2) : net.corner(e.p1));
  const next = (c: string, e: Ent): Ent[] => (net.use.get(c) ?? []).filter((x) => x !== e);
  const done = new Set<Ent>();
  const queue: Ent[] = [L];
  while (queue.length) {
    const e = queue.pop()!;
    if (done.has(e)) continue;
    done.add(e);
    for (const c of [net.corner(e.p1), net.corner(e.p2)]) {
      if (go.has(c)) continue;
      const P = net.p(c), near = next(c, e), m = near[0];
      if (!m || stiff || near.length > 1) { if (!put(c, plus(P, v))) return null; continue; }
      if (m.type === 'line') {
        const d = lineDir(m), k = dot2(d, n);
        if (Math.abs(k) < 1e-4) { queue.push(m); if (!put(c, plus(P, v))) return null; continue; }   // straight on: one side in two pieces
        if (!put(c, plus(P, d, s / k))) return null;
        continue;
      }
      if (m.type === 'arc' && net.pos.has(m.c)) {
        const C = net.p(m.c), rad = sub(P, C), R = len(rad), cc = net.corner(m.c), Q = other(m, c);
        if (Math.abs(dot2(unit(rad), lineDir(e))) > 1e-5) {          // the side cuts across the arc: the end slides round the circle
          const h = dot2(rad, n) + s;
          if (Math.abs(h) >= R) return null;
          const t: V2 = [-n[1], n[0]], q = Math.sqrt(R * R - h * h) * Math.sign(dot2(rad, t) || 1);
          if (!put(c, [C[0] + n[0] * h + t[0] * q, C[1] + n[1] * h + t[1] * q])) return null;
          continue;
        }
        const far = next(Q, m)[0], qr = sub(net.p(Q), C);
        if (far?.type === 'line' && Math.abs(dot2(unit(qr), lineDir(far))) < 1e-5) {
          const d = lineDir(far), k = dot2(d, n);
          if (Math.abs(k) > 1e-4) {                                   // a round corner: it runs along the next side
            const u: V2 = [d[0] * s / k, d[1] * s / k];
            if (!put(c, plus(P, u)) || !put(Q, plus(net.p(Q), u)) || !put(cc, plus(C, u))) return null;
            continue;
          }
          if (len(plus(rad, qr)) < 1e-5 * R) {                        // the end of a slot: it opens, the other side stays
            if (!put(c, plus(P, v)) || !put(Q, net.p(Q)) || !put(cc, plus(C, v, 0.5))) return null;
            continue;
          }
        }
        if (!put(c, plus(P, v)) || !put(Q, plus(net.p(Q), v)) || !put(cc, plus(C, v))) return null;
        continue;
      }
      if (!put(c, plus(P, v))) return null;
    }
  }
  return go;
}

function place(sk: Feat, net: Net, go: Map<string, V2>): Feat {
  const to = new Map<string, V2>();
  for (const [c, q] of go) for (const id of net.at.get(c) ?? [c]) to.set(id, q);
  const points = (sk.points as Pt[]).map((p) => { const q = to.get(p.id); return q && !p.fixed && (Math.abs(q[0] - p.x) > 1e-13 || Math.abs(q[1] - p.y) > 1e-13) ? { ...p, x: clean(q[0]), y: clean(q[1]) } : p; });
  return { ...sk, points };
}
const clean = (x: number): number => Math.round(x * 1e11) / 1e11 + 0;

const live = (sk: Feat): boolean => ((sk.constraints ?? []) as Con[]).some((c) => !c.suppressed && !c.driven);

/** Straight sides and corners still point the way they did: nothing folded over. */
export function sound(a: Feat, b: Feat): boolean {
  const pa = netOf(a), pb = new Map((b.points as Pt[]).map((p) => [p.id, [p.x, p.y] as V2]));
  for (const e of (a.entities ?? []) as Ent[]) {
    if (e.construction || e.type !== 'line') continue;
    const p = pa.pos.get(e.p1), q = pa.pos.get(e.p2), p2 = pb.get(e.p1), q2 = pb.get(e.p2);
    if (!p || !q || !p2 || !q2) continue;
    const d = sub(q, p), d2 = sub(q2, p2);
    if (len(d) > 1e-9 && (len(d2) < 1e-4 || dot2(d, d2) <= 0)) return false;
  }
  // a round that was on one side of a line and is on the other now: the same constraints, but another drawing
  for (const c of (a.constraints ?? []) as Con[]) {
    if (c.type !== 'tangent') continue;
    const two = c.refs.map((r) => pa.ent.get(r)), l = two.find((e) => e?.type === 'line'), o = two.find((e) => e && e.type !== 'line' && e.c);
    if (!l || !o) continue;
    const side = (at: (id: string) => V2 | undefined): number => {
      const p = at(l.p1), q = at(l.p2), m = at(o.c);
      return p && q && m ? (q[0] - p[0]) * (m[1] - p[1]) - (q[1] - p[1]) * (m[0] - p[0]) : 0;
    };
    if (side((id) => pa.pos.get(id)) * side((id) => pb.get(id)) < 0) return false;
  }
  return true;
}

export type SideMode = 'slide' | 'stiff' | 'whole';

/** The sketch with side `id` moved by `s` along its unit normal `n`. `whole` moves everything connected to it. */
export function moveSide(sk: Feat, id: string, n: V2, s: number, mode: SideMode = 'slide'): Feat | null {
  const net = netOf(sk), e = net.ent.get(id);
  if (!e || e.type !== 'line') return null;
  const go = mode === 'whole' ? wholeOf(net, e, [n[0] * s, n[1] * s]) : slide(net, id, n, s, mode === 'stiff');
  if (!go) return null;
  let out = place(sk, net, go);
  if (live(sk)) {
    const goal = plus(net.p(e.p1), n, s), onLine = [e.p1, e.p2].map((p) => ({ p, at: goal, n }));
    const ex: Extra = mode === 'whole' ? { base: sk, pin: [...go.keys()] } : { base: sk, onLine };
    const from = out, a = piece(() => solveSketch(from, ex) ?? (mode === 'slide' ? solveSketch(sk, ex) : null));
    if (!a) return null;
    out = a;
  }
  return sound(sk, out) ? out : null;
}

/** Several sides at once, each by `s` along its own normal. */
export function moveSides(sk: Feat, sides: Array<{ id: string; n: V2 }>, s: number, stiff = false): Feat | null {
  const net = netOf(sk), go = new Map<string, V2>();
  for (const { id, n } of sides) {
    if (net.ent.get(id)?.type !== 'line') return null;
    const one = slide(net, id, n, s, stiff);
    if (!one) return null;
    for (const [c, q] of one) { const o = go.get(c); if (o && len(sub(o, q)) > 1e-7) return null; go.set(c, q); }
  }
  let out = place(sk, net, go);
  if (live(sk)) {
    const onLine = sides.flatMap(({ id, n }) => { const e = net.ent.get(id)!, at = plus(net.p(e.p1), n, s); return [e.p1, e.p2].map((p) => ({ p, at, n })); });
    const from = out, a = piece(() => solveSketch(from, { base: sk, onLine }) ?? solveSketch(sk, { base: sk, onLine }));
    if (!a) return null;
    out = a;
  }
  return sound(sk, out) ? out : null;
}

function wholeOf(net: Net, e: Ent, v: V2): Map<string, V2> | null {
  const go = new Map<string, V2>();
  const seen = new Set<Ent>([e]), queue = [e];
  while (queue.length) {
    const x = queue.pop()!;
    for (const id of [x.p1, x.p2, x.c, x.p, ...(x.pts ?? [])]) {
      if (!id || !net.pos.has(id)) continue;
      const c = net.corner(id);
      if (net.fixed.has(c)) return null;
      go.set(c, plus(net.p(c), v));
      for (const y of net.use.get(c) ?? []) if (!seen.has(y)) { seen.add(y); queue.push(y); }
    }
  }
  return go;
}

/** Moves the end point of an open chain along the chain's own direction there (the end of a sweep path, the end of a thin wall). */
export function moveEnd(sk: Feat, corner: string, s: number): Feat | null {
  const net = netOf(sk), e = (net.use.get(corner) ?? [])[0];
  if (!e || e.type !== 'line') return null;
  const P = net.p(corner), other = net.corner(e.p1) === corner ? net.p(e.p2) : net.p(e.p1), d = unit(sub(P, other));
  const go = new Map([[corner, plus(P, d, s)]]);
  if (net.fixed.has(corner)) return null;
  const out = place(sk, net, go);
  const got = live(sk) ? piece(() => solveSketch(out, { base: sk, pin: [corner] })) : out;
  return got && sound(sk, got) ? got : null;
}
/** The loose ends of the sketch's curves: corner and outward direction. */
export function looseEnds(sk: Feat): Array<{ corner: string; dir: V2 }> {
  const net = netOf(sk), out: Array<{ corner: string; dir: V2 }> = [];
  for (const [c, l] of net.use) {
    if (l.length !== 1 || l[0].type !== 'line' || net.corner(l[0].p1) === net.corner(l[0].p2)) continue;
    const e = l[0], o = net.corner(e.p1) === c ? net.p(e.p2) : net.p(e.p1);
    out.push({ corner: c, dir: unit(sub(net.p(c), o)) });
  }
  return out;
}

const DIMS = new Set(['distance', 'hdist', 'vdist', 'pldist', 'radius', 'diameter', 'raddiff', 'arclength', 'angle']);
export const isDim = (c: Con): boolean => DIMS.has(c.type) && !c.suppressed && !c.driven && Number.isFinite(Number(c.value));

/** How far side `id` went along `n` between two states of a sketch; null when it turned. */
export function sideTravel(a: Feat, b: Feat, id: string, n: V2): number | null {
  const e = netOf(a).ent.get(id);
  if (!e) return null;
  const at = (sk: Feat, p: string): V2 | null => { const q = (sk.points as Pt[]).find((x) => x.id === p); return q ? [q.x, q.y] : null; };
  const p1 = at(a, e.p1), p2 = at(a, e.p2), q1 = at(b, e.p1), q2 = at(b, e.p2);
  if (!p1 || !p2 || !q1 || !q2) return null;
  const t1 = dot2(sub(q1, p1), n), t2 = dot2(sub(q2, p2), n);
  return Math.abs(t1 - t2) < 1e-7 ? (t1 + t2) / 2 : null;
}

/** The points at the two ends of a line, with those at the same place. */
export function endsOfLine(sk: Feat, id: string): string[] {
  const net = netOf(sk), e = net.ent.get(id);
  return e ? [e.p1, e.p2].flatMap((p) => net.at.get(net.corner(p)) ?? [p]) : [];
}

/** The sketch with one dimension set to `value` and solved. `keep` are points of what is pulled: everything else gives way last, so the dimension moves them. `base`: the sketch as stored, when `sk` has other values. */
export const setDim = (sk: Feat, dim: string, value: number, keep: string[] = [], base = sk, kernel = false): Feat | null => piece(() => dimmed(sk, dim, value, keep, base, kernel));
function dimmed(sk: Feat, dim: string, value: number, keep: string[], base: Feat, kernel: boolean): Feat | null {
  const constraints = (sk.constraints as Con[]).map((c) => (c.id === dim ? { ...c, value } : c));
  const mine = new Set(keep);
  let out = solveSketch({ ...sk, constraints }, { base, kernel, ...(mine.size ? { weight: (id: string) => (mine.has(id) ? 1 : 1e3) } : {}) });
  // in a sketch that is not fully held the rest gives way by a thousandth: hold it still if that can be
  if (out && mine.size) {
    const old = new Map((sk.points as Pt[]).map((p) => [p.id, p])), went = (out.points as Pt[]).map((p) => { const o = old.get(p.id); return { id: p.id, d: o ? Math.hypot(p.x - o.x, p.y - o.y) : 0 }; });
    const most = Math.max(...went.map((w) => w.d)), pin = went.filter((w) => w.d < 5e-3 * most && !mine.has(w.id));
    if (pin.some((w) => w.d > 1e-9)) out = solveSketch({ ...sk, constraints }, { base, pin: pin.map((w) => w.id), weight: (id: string) => (mine.has(id) ? 1 : 1e3) }) ?? out;
  }
  // a distance along x or y that went past zero: the side is read from the points, so the number is positive again
  if (out && value < 0) out = { ...out, constraints: (out.constraints as Con[]).map((c) => (c.id === dim && /^[hv]dist$/.test(c.type) ? { ...c, value: -value } : c)) };
  return out && sound(sk, out) ? out : null;
}

/** Several dimensions set at once, in a sketch where nothing can move by itself. */
export const setDims = (sk: Feat, to: Map<string, number>): Feat | null => piece(() => {
  const out = solveSketch({ ...sk, constraints: (sk.constraints as Con[]).map((c) => (to.has(c.id) ? { ...c, value: to.get(c.id) } : c)) }, { base: sk });
  return out && sound(sk, out) ? out : null;
});

/** Where a side lies along `n`, from the origin of the sketch. */
export const sideAt = (sk: Feat, id: string, n: V2): number => { const net = netOf(sk); return dot2(net.p(net.ent.get(id)!.p1), n); };

/** The straight side across the outline from side `id`, parallel to it. */
export function oppositeOf(sk: Feat, id: string, n: V2): string | null {
  const net = netOf(sk), e = net.ent.get(id);
  if (!e || !net.pos.has(e.p1)) return null;
  const here = dot2(net.p(e.p1), n), go = wholeOf(net, e, [0, 0]);
  let best: string | null = null, far = 1e-6;
  for (const x of (sk.entities ?? []) as Ent[]) {
    if (x.construction || x.type !== 'line' || x.id === id || !go?.has(net.corner(x.p1))) continue;
    const a = dot2(net.p(x.p1), n) - here, b = dot2(net.p(x.p2), n) - here;
    if (Math.abs(a - b) < 1e-7 && Math.abs(a) > far) { far = Math.abs(a); best = x.id; }
  }
  return best;
}

/** What a person would call the distance this side sets: across to the opposite side of its outline, when there is one. */
export function acrossOf(sk: Feat, id: string, n: V2): { span: number; dir: 'x' | 'y' | null; side: number } | null {
  const net = netOf(sk), e = net.ent.get(id);
  if (!e) return null;
  const go = wholeOf(net, e, [0, 0]);
  const here = dot2(net.p(e.p1), n);
  let lo = here, hi = here;
  for (const c of go?.keys() ?? []) { const q = dot2(net.p(c), n); lo = Math.min(lo, q); hi = Math.max(hi, q); }
  const span = here - lo > hi - here ? here - lo : hi - here;
  if (span < 1e-6) return null;
  const outer = Math.min(here - lo, hi - here) < 1e-6;
  return { span, side: here - lo > hi - here ? 1 : -1, dir: !outer ? null : Math.abs(n[0]) > 0.999 ? 'x' : Math.abs(n[1]) > 0.999 ? 'y' : null };
}
