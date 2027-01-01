// The kernel's sketch solver (crates/ck-model/src/sketch/solver.rs) in TypeScript, so a drag can move a sketch without a round trip:
// damped Gauss-Newton on the smallest step that meets every constraint. The kernel stays the authority; plans are confirmed by a build.
import { at, GROUND, sameLen, setLen, known as knownLen, type Coord, type Len, type Links, type Tie } from './links';
import { eliminate, held, slopes, solveSystem, type Eq, type X } from './system';
import type { Feat, V2 } from './types';

export interface Pt { id: string; x: number; y: number; fixed?: boolean }
export interface Ent { id: string; type: string; [k: string]: any }
export interface Con { id: string; type: string; refs: string[]; value?: any; expr?: string; [k: string]: any }
type Get = (x: X) => number;
interface G { x: Get; y: Get; d: number[]; X: Coord; Y: Coord }
type E2 =
  | { k: 'line'; a: G; b: G; d: number[] }
  | { k: 'arc'; c: G; a: G; b: G; r: Get; d: number[]; l: Len }
  | { k: 'circle'; c: G; r: Get; d: number[]; l: Len };

const across = (a: G, b: G): Len => ({ from: [a.X, a.Y], to: [b.X, b.Y] });
/** Which coordinate the two ends of a line share: an upright line X, a level one Y. */
const shared = (u: Links, a: G, b: G): 'X' | 'Y' | null => (u.level(a.X, b.X) ? 'X' : u.level(a.Y, b.Y) ? 'Y' : null);
const turned = { X: 'Y', Y: 'X' } as const;

const EPS = 1e-12;
const hyp = Math.hypot;

export interface Extra {
  /** Points that must come to lie on a line: a point of it and its unit normal. */
  onLine?: Array<{ p: string; at: V2; n: V2 }>;
  /** Only builds the equations. */
  system?(s: { x: X; w: number[]; eqs: Eq[]; slot: Map<string, number> }): void;
  /** Only measures how far each constraint is from holding; null for one of a kind not known here. */
  probe?(c: Con, off: number | null): void;
  /** The kernel will solve this itself (a variable was changed): the answer must be the one it finds. */
  kernel?: boolean;
  /** Points held where the start puts them. */
  pin?: string[];
  /** The sketch before the change: constraints that did not hold there (`broken`) are not asked for now. */
  base?: Feat;
  /** Resistance of a point to being moved (1 = free, 1e4 = barely). */
  weight?(id: string): number;
}

class Unsupported extends Error {}

interface Broken { off: Set<string>; strange: Con[] }
const known = new WeakMap<object, Broken>();
/** Constraints that do not hold where the sketch is stored (an imported sketch can have some), and those of a kind not known here. */
function broken(sk: Feat): Broken {
  let b = known.get(sk);
  if (b) return b;
  b = { off: new Set(), strange: [] };
  known.set(sk, b);
  const { off, strange } = b;
  solveSketch(sk, { probe: (c, r) => { if (r === null) { strange.push(c); off.add(c.id); } else if (!(r < 1e-4)) off.add(c.id); } });
  return b;
}
const pointsOf = (sk: Feat, refs: string[]): string[] => refs.flatMap((id) => { const e = ((sk.entities ?? []) as Ent[]).find((x) => x.id === id); return e ? [e.p1, e.p2, e.c, e.p, ...(e.pts ?? [])].filter(Boolean) : [id]; });

/** The equations of a drawing. They depend on what is drawn and on the numbers written to it, not on where things are: kept from one solve to the next. */
interface Drawing {
  pts: Pt[]; slot: Map<string, number>; now: { start: X };
  /** The equations of a constraint; null for one of a kind not known here. */
  of(k: Con): Eq[] | null;
  /** Both ends of every arc are as far from its centre. */
  arcs: Eq[] | null;
  /** Point `p` on a line, and where it is. */
  onLine(p: string, at: V2, n: V2): Eq[] | null; pin(p: string): Eq[] | null;
}
const drawings = new WeakMap<object, Drawing>();
function drawingOf(sk: Feat): Drawing {
  const pts: Pt[] = sk.points ?? [], ents: Ent[] = sk.entities ?? [], old = drawings.get(ents);
  if (old && (old.pts === pts || (old.pts.length === pts.length && pts.every((p, i) => { const q = old.pts[i]; return p.id === q.id && !p.fixed === !q.fixed && (!p.fixed || (p.x === q.x && p.y === q.y)); })))) return old;
  const slot = new Map<string, number>(), now = { start: new Float64Array(0) };
  for (const p of pts) if (!p.fixed) { slot.set(p.id + '.x', slot.size); slot.set(p.id + '.y', slot.size); }
  for (const e of ents) if (hasRadius(e)) slot.set(e.id + '.r', slot.size);
  const pm = new Map(pts.map((p) => [p.id, p]));
  const em = new Map(ents.map((e) => [e.id, e]));
  const g = (key: string, c: number): { f: Get; d: number[]; q: Coord } => { const i = slot.get(key); return i === undefined ? { f: () => c, d: [], q: { i: -1, c } } : { f: (x) => x[i], d: [i], q: { i, c: 0 } }; };
  const point = (id: string): G => {
    const p = pm.get(id);
    if (!p) throw new Unsupported(id);
    const a = g(id + '.x', p.x), b = g(id + '.y', p.y);
    return { x: a.f, y: b.f, d: [...a.d, ...b.d], X: a.q, Y: b.q };
  };
  const ent = (id: string): E2 => {
    const e = em.get(id);
    if (e?.type === 'line') { const a = point(e.p1), b = point(e.p2); return { k: 'line', a, b, d: [...a.d, ...b.d] }; }
    if (e?.type === 'arc') {
      const c = point(e.c), a = point(e.p1), b = point(e.p2);
      return { k: 'arc', c, a, b, r: (x) => hyp(a.x(x) - c.x(x), a.y(x) - c.y(x)), d: [...c.d, ...a.d, ...b.d], l: across(c, a) };
    }
    if (e?.type === 'circle' || e?.type === 'ellipse') { const c = point(e.c), q = g(id + '.r', e.r); return { k: 'circle', c, r: q.f, d: [...c.d, ...q.d], l: { r: q.q } }; }
    throw new Unsupported(id);
  };
  const pish = (id: string): G => { if (pm.has(id)) return point(id); const e = em.get(id); if (e?.type === 'point') return point(e.p); if (e?.c) return point(e.c); throw new Unsupported(id); };
  const ends = (e: E2): [G, G] => { if (e.k === 'circle') throw new Unsupported('line'); return [e.a, e.b]; };
  const round = (e: E2): { c: G; r: Get; l: Len } => { if (e.k === 'line') throw new Unsupported('curve'); return e; };
  let eqs: Eq[] = [], of: string | undefined;
  const eq = (d: number[], f: Get, tie?: Eq['tie']): void => { eqs.push({ deps: [...new Set(d)], f, of, tie }); };
  const fixed = (a: Coord, b: Coord, by = 0): Eq['tie'] => { const t: Tie = { a, b, by }; return () => t; };
  /** Point `p` to the line through `a` and `b`, a level or upright one, on it or `off` to the side it is on. */
  const beside = (p: G, a: G, b: G, off?: (u: Links, x: X) => number | null): Eq['tie'] => (u, x) => {
    const q = shared(u, a, b), v = !q ? null : off ? off(u, x) : 0;
    if (!q || v === null || v < 0) return null;
    const now = at(p[q], x) - at(a[q], x);
    return v && Math.abs(now) < 1e-6 ? null : { a: p[q], b: a[q], by: Math.sign(now) * v };
  };
  /** A direction tied to a level or upright line; only where it holds already, else the way there counts. */
  const holding = (f: Get, tie: NonNullable<Eq['tie']>): Eq['tie'] => (u, x) => (Math.abs(f(x)) < 1e-9 ? tie(u, x) : null);
  const away = (p: Pick<G, 'x' | 'y'>, a: G, b: G): Get => (x) => {
    const ax = a.x(x), ay = a.y(x), z = b.x(x) - ax, r = b.y(x) - ay;
    return (z * (p.y(x) - ay) - r * (p.x(x) - ax)) / (hyp(z, r) + EPS);
  };

  const constraint = (k: Con): void => {
    const [r0, r1, r2] = k.refs ?? [];
    const v = Number(k.value);
    switch (k.type) {
      case 'coincident': case 'concentric': { const a = pish(r0), b = pish(r1); eq([a.d, b.d].flat(), (x) => a.x(x) - b.x(x), fixed(a.X, b.X)); eq([a.d, b.d].flat(), (x) => a.y(x) - b.y(x), fixed(a.Y, b.Y)); return; }
      case 'pointOnLine': { const p = pish(r0), l = ent(r1), [a, b] = ends(l); eq([...p.d, ...l.d], away(p, a, b), beside(p, a, b)); return; }
      case 'pointOnCircle': { const p = pish(r0), e = ent(r1), { c, r, l } = round(e); eq([...p.d, ...e.d], (x) => hyp(p.x(x) - c.x(x), p.y(x) - c.y(x)) - r(x), (u, x) => sameLen(u, across(c, p), l, x)); return; }
      case 'midpoint': { const p = pish(r0), l = ent(r1), [a, b] = ends(l), d = [...p.d, ...l.d]; const half = (q: 'X' | 'Y'): Eq['tie'] => (u) => { const s = u.gap(b[q], a[q]); return s === undefined ? null : { a: p[q], b: a[q], by: s / 2 }; }; eq(d, (x) => p.x(x) - (a.x(x) + b.x(x)) / 2, half('X')); eq(d, (x) => p.y(x) - (a.y(x) + b.y(x)) / 2, half('Y')); return; }
      case 'horizontal': case 'vertical': {
        const [a, b] = k.refs.length === 1 ? ends(ent(r0)) : [pish(r0), pish(r1)];
        const q = k.type === 'horizontal' ? 'y' : 'x';
        const Q = q === 'y' ? 'Y' : 'X';
        eq([...a.d, ...b.d], (x) => a[q](x) - b[q](x), fixed(a[Q], b[Q])); return;
      }
      case 'parallel': case 'perpendicular': {
        const l = ent(r0), m = ent(r1);
        if (l.k !== 'line' || m.k !== 'line') { if (k.type === 'perpendicular' && (l.k === 'line') !== (m.k === 'line')) { const ln = l.k === 'line' ? l : m as any, c = round(l.k === 'line' ? m : l).c; eq([...l.d, ...m.d], away(c, ln.a, ln.b), beside(c, ln.a, ln.b)); return; } throw new Unsupported(k.type); }
        const par = k.type === 'parallel';
        const f: Get = (x) => {
          const u0 = l.b.x(x) - l.a.x(x), u1 = l.b.y(x) - l.a.y(x), q0 = m.b.x(x) - m.a.x(x), q1 = m.b.y(x) - m.a.y(x);
          return (par ? u0 * q1 - u1 * q0 : u0 * q0 + u1 * q1) / (hyp(u0, u1) * hyp(q0, q1) + EPS);
        };
        eq([...l.d, ...m.d], f, holding(f, (u) => {
          for (const [p, o] of [[l, m], [m, l]]) { const q = shared(u, p.a, p.b); if (q) { const k = par ? q : turned[q]; return { a: o.a[k], b: o.b[k], by: 0 }; } }
          return null;
        }));
        return;
      }
      case 'collinear': { const l = ent(r0), m = ent(r1), [a, b] = ends(l), [p, q] = ends(m); eq([...l.d, ...p.d], away(p, a, b), beside(p, a, b)); eq([...l.d, ...q.d], away(q, a, b), beside(q, a, b)); return; }
      case 'equal': { const a = ent(r0), b = ent(r1); const s = (e: E2): Get => (e.k === 'line' ? (x) => hyp(e.b.x(x) - e.a.x(x), e.b.y(x) - e.a.y(x)) : e.r); const sa = s(a), sb = s(b), len = (e: E2): Len => (e.k === 'line' ? across(e.a, e.b) : e.l); eq([...a.d, ...b.d], (x) => sa(x) - sb(x), (u, x) => sameLen(u, len(a), len(b), x)); return; }
      case 'fix': case 'pierce': { const p = pish(r0), [a, b] = k.value; eq(p.d, (x) => p.x(x) - a, fixed(p.X, GROUND, a)); eq(p.d, (x) => p.y(x) - b, fixed(p.Y, GROUND, b)); return; }
      case 'symmetric': {
        const p = pish(r0), q = pish(r1), l = ent(r2), [a, b] = ends(l), d = [...p.d, ...q.d, ...l.d];
        const mid: Pick<G, 'x' | 'y'> = { x: (x) => (p.x(x) + q.x(x)) / 2, y: (x) => (p.y(x) + q.y(x)) / 2 };
        eq(d, away(mid, a, b), (u) => { const k = shared(u, a, b); if (!k) return null; const g = u.gap(q[k], a[k]), h = u.gap(p[k], a[k]); return g !== undefined ? { a: p[k], b: a[k], by: -g } : h !== undefined ? { a: q[k], b: a[k], by: -h } : null; });
        eq(d, (x) => { const u = b.x(x) - a.x(x), v2 = b.y(x) - a.y(x); return ((q.x(x) - p.x(x)) * u + (q.y(x) - p.y(x)) * v2) / (hyp(u, v2) + EPS); }, (u) => { const k = shared(u, a, b); return k ? { a: p[turned[k]], b: q[turned[k]], by: 0 } : null; });
        return;
      }
      case 'distance': { const p = pish(r0), q = pish(r1); eq([...p.d, ...q.d], (x) => hyp(q.x(x) - p.x(x), q.y(x) - p.y(x)) - v, (u, x) => setLen(u, across(p, q), v, x)); return; }
      case 'hdist': case 'vdist': {
        const p = pish(r0), q = pish(r1), c = k.type === 'hdist' ? 'x' : 'y';
        const side = (): number => (q[c](now.start) - p[c](now.start) < -1e-9 ? -1 : 1) * (v < 0 ? -1 : 1);        // the way it goes at the start
        const C = c === 'x' ? 'X' : 'Y';
        eq([...p.d, ...q.d], (x) => side() * (q[c](x) - p[c](x)) - Math.abs(v), () => ({ a: q[C], b: p[C], by: side() * Math.abs(v) })); return;
      }
      case 'pldist': { const p = pish(r0), l = ent(r1), [a, b] = ends(l), f = away(p, a, b); eq([...p.d, ...l.d], (x) => Math.abs(f(x)) - v, beside(p, a, b, () => v)); return; }
      case 'radius': case 'diameter': { const e = ent(r0), { r, l } = round(e), m = k.type === 'diameter' ? 2 : 1; eq(e.d, (x) => m * r(x) - v, (u, x) => setLen(u, l, v / m, x)); return; }
      case 'raddiff': { const a = ent(r0), b = ent(r1), ra = round(a).r, rb = round(b).r, s = Number(k.sign ?? 1); eq([...a.d, ...b.d], (x) => s * (rb(x) - ra(x)) - v); return; }
      case 'arclength': {
        const e = ent(r0);
        if (e.k === 'circle') { eq(e.d, (x) => 2 * Math.PI * e.r(x) - v); return; }
        if (e.k !== 'arc') throw new Unsupported(k.type);
        eq(e.d, (x) => { const cx = e.c.x(x), cy = e.c.y(x); let s = Math.atan2(e.b.y(x) - cy, e.b.x(x) - cx) - Math.atan2(e.a.y(x) - cy, e.a.x(x) - cx); while (s <= 1e-12) s += 2 * Math.PI; return e.r(x) * s - v; });
        return;
      }
      case 'angle': {
        const l = ent(r0), m = ent(r1), [la, lb] = ends(l), [ma, mb] = ends(m), s1 = Number(k.s1 ?? 1), s2 = Number(k.s2 ?? 1), t = (v * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
        eq([...l.d, ...m.d], (x) => {
          const a0 = (lb.x(x) - la.x(x)) * s1, a1 = (lb.y(x) - la.y(x)) * s1, b0 = (mb.x(x) - ma.x(x)) * s2, b1 = (mb.y(x) - ma.y(x)) * s2;
          return ((a0 * b1 - a1 * b0) * c - (a0 * b0 + a1 * b1) * s) / (hyp(a0, a1) * hyp(b0, b1) + EPS);
        });
        return;
      }
      case 'tangent': {
        const e0 = em.get(r0), e1 = em.get(r1), en = (e?: Ent): string[] => (e?.type === 'line' || e?.type === 'arc' ? [e.p1, e.p2] : []);
        const joint = k.at && [...en(e0), ...en(e1)].includes(k.at) ? k.at : en(e0).find((q) => en(e1).includes(q));
        let l = ent(r0), m = ent(r1);
        if (m.k === 'line') [l, m] = [m, l];
        const mc = round(m), d = [...l.d, ...m.d];
        if (joint) {
          const p = point(joint);
          if (l.k === 'line') { const { a, b } = l; const f: Get = (x) => { const u = b.x(x) - a.x(x), q = b.y(x) - a.y(x), n0 = p.x(x) - mc.c.x(x), n1 = p.y(x) - mc.c.y(x); return (n0 * u + n1 * q) / (hyp(u, q) * hyp(n0, n1) + EPS); }; eq([...d, ...p.d], f, holding(f, (u) => { const q = shared(u, a, b); return q ? { a: p[turned[q]], b: mc.c[turned[q]], by: 0 } : null; })); return; }
          const lc = round(l);
          eq([...d, ...p.d], (x) => { const n0 = p.x(x) - lc.c.x(x), n1 = p.y(x) - lc.c.y(x), h0 = p.x(x) - mc.c.x(x), h1 = p.y(x) - mc.c.y(x); return (n0 * h1 - n1 * h0) / (hyp(n0, n1) * hyp(h0, h1) + EPS); });
          return;
        }
        if (l.k === 'line') { const f = away(mc.c, l.a, l.b); eq(d, (x) => Math.abs(f(x)) - mc.r(x), beside(mc.c, l.a, l.b, (u, x) => { const q = knownLen(u, mc.l, x); return q && 'v' in q ? q.v : null; })); return; }
        const lc = round(l);
        eq(d, (x) => { const q = hyp(lc.c.x(x) - mc.c.x(x), lc.c.y(x) - mc.c.y(x)); return k.internal ? q - Math.abs(lc.r(x) - mc.r(x)) : q - (lc.r(x) + mc.r(x)); });
        return;
      }
      default: throw new Unsupported(k.type);
    }
  };
  const made = new WeakMap<Con, Eq[] | null>();
  const asked = (f: () => void): Eq[] | null => { eqs = []; try { f(); return eqs; } catch (e) { if (e instanceof Unsupported) return null; throw e; } finally { of = undefined; } };
  const d: Drawing = {
    pts, slot, now,
    of(k) { let l = made.get(k); if (l === undefined) made.set(k, (l = asked(() => { of = k.id; constraint(k); }))); return l; },
    arcs: asked(() => { for (const e of ents) if (e.type === 'arc') { const a = ent(e.id) as Extract<E2, { k: 'arc' }>; if (a.d.length) eq(a.d, (x) => a.r(x) - hyp(a.b.x(x) - a.c.x(x), a.b.y(x) - a.c.y(x)), (u, x) => sameLen(u, a.l, across(a.c, a.b), x)); } }),
    onLine: (id, o, n) => asked(() => { const p = point(id); eq(p.d, (x) => (p.x(x) - o[0]) * n[0] + (p.y(x) - o[1]) * n[1], n[1] === 0 ? fixed(p.X, GROUND, o[0]) : n[0] === 0 ? fixed(p.Y, GROUND, o[1]) : undefined); }),
    pin: (id) => asked(() => { const p = point(id), a = p.x(now.start), b = p.y(now.start); eq(p.d, (x) => p.x(x) - a, fixed(p.X, GROUND, a)); eq(p.d, (x) => p.y(x) - b, fixed(p.Y, GROUND, b)); }),
  };
  drawings.set(ents, d);
  return d;
}
const hasRadius = (e: Ent): boolean => (e.type === 'circle' && !e.ext && !e.from) || e.type === 'ellipse';

/** Solves the sketch from its coordinates. Null when the constraints cannot be met (or one is of a kind not known here). */
export function solveSketch(sk: Feat, extra: Extra = {}): Feat | null {
  const pts: Pt[] = sk.points ?? [], ents: Ent[] = sk.entities ?? [], skip = extra.base && !extra.probe ? broken(extra.base) : null;
  const d = drawingOf(sk), { slot } = d, start = new Float64Array(slot.size), w = new Array<number>(slot.size).fill(1);
  let i = 0;
  for (const p of pts) if (!p.fixed) { w[i] = w[i + 1] = 1 / (extra.weight?.(p.id) ?? 1); start[i++] = p.x; start[i++] = p.y; }
  for (const e of ents) if (hasRadius(e)) start[i++] = e.r;
  d.now.start = start;
  if (extra.probe) {
    for (const k of (sk.constraints ?? []) as Con[]) if (!k.suppressed && !k.driven) { const l = d.of(k); extra.probe(k, l && l.reduce((m, e) => Math.max(m, Math.abs(e.f(start))), 0)); }
    return sk;
  }
  if (!d.arcs) return null;
  const eqs = d.arcs.slice();
  for (const k of (sk.constraints ?? []) as Con[]) if (!k.suppressed && !(k.driven && typeof k.value === 'number') && !skip?.off.has(k.id)) { const l = d.of(k); if (!l) return null; eqs.push(...l); }
  for (const l of [...(extra.onLine ?? []).map((t) => d.onLine(t.p, t.at, t.n)), ...(extra.pin ?? []).map((id) => d.pin(id))]) { if (!l) return null; eqs.push(...l); }

  if (extra.system) { extra.system({ x: start, w, eqs, slot }); return sk; }
  const plain = !!extra.kernel && !firm(extra.base ?? sk);
  d.now.start = start;
  const x = solveSystem(start, w, eqs, plain);
  if (!x) return null;
  i = 0;
  const points = pts.map((p) => { if (p.fixed) return p; const a = x[i++], b = x[i++]; return a === p.x && b === p.y ? p : { ...p, x: a, y: b }; });
  const round = ents.map((e) => { if (!hasRadius(e)) return e; const r = x[i++]; return r === e.r ? e : { ...e, r }; }), entities = round.some((e, k) => e !== ents[k]) ? round : ents;
  if (skip?.strange.length) {                                     // what a constraint of an unknown kind ties down must stay where it was
    const was = new Map((extra.base!.points as Pt[]).map((p) => [p.id, p])), is = new Map(points.map((p) => [p.id, p]));
    for (const c of skip.strange) for (const id of pointsOf(sk, c.refs ?? [])) { const a = was.get(id), b = is.get(id); if (a && b && Math.hypot(a.x - b.x, a.y - b.y) > 1e-9) return null; }
  }
  return entities !== ents || points.some((p, k) => p !== pts[k]) ? { ...sk, points, entities } : sk;
}

const firmly = new WeakMap<object, boolean>();
/** Nothing in the sketch can move by itself. */
export function firm(sk: Feat): boolean {
  let b = firmly.get(sk);
  if (b === undefined) { b = false; solveSketch(sk, { base: sk, system: (s) => { b = held(s.x, s.eqs); } }); firmly.set(sk, b); }
  return b;
}

/** How the points `watch` start to move when each dimension grows, to first order: one factorisation for all dimensions, where trying them takes a solve each. */
export function reactions(sk: Feat, dims: string[], keep: string[], watch: string[]): Map<string, V2[]> | null {
  const go = firm(sk) ? answers(sk) : respond(sk, dims, keep);        // nothing gives way in a firm sketch, whatever is kept: once for all
  return go && new Map(dims.map((id) => [id, watch.map((p) => go(id, p))]));
}
const answered = new WeakMap<object, Respond | null>();
function answers(sk: Feat): Respond | null {
  let a = answered.get(sk);
  if (a === undefined) answered.set(sk, (a = respond(sk, ((sk.constraints ?? []) as Con[]).filter((c) => !c.suppressed && !c.driven).map((c) => c.id), [])));
  return a;
}
type Respond = (dim: string, point: string) => V2;
function respond(sk: Feat, dims: string[], keep: string[]): Respond | null {
  const mine = new Set(keep);
  let sys: { x: X; w: number[]; eqs: Eq[]; slot: Map<string, number> } | undefined;
  solveSketch(sk, { base: sk, weight: (id) => (mine.has(id) ? 1 : 1e3), system: (s) => { sys = s; } });
  if (!sys || sys.eqs.length > 600) return null;
  const { x, w, eqs, slot } = sys, m = eqs.length, rows = slopes(eqs, x);
  const col = new Map<number, Array<[number, number]>>();
  eqs.forEach((e, i) => e.deps.forEach((d, j) => { const l = col.get(d); if (l) l.push([i, rows[i][j]]); else col.set(d, [[i, rows[i][j]]]); }));
  const A = Array.from({ length: m }, () => new Float64Array(m + dims.length));
  for (const [d, l] of col) for (const [i, a] of l) for (const [j, b] of l) A[i][j] += a * b * w[d];
  let top = 0;
  for (let i = 0; i < m; i++) top = Math.max(top, A[i][i]);
  for (let i = 0; i < m; i++) A[i][i] += 1e-10 * top + 1e-14;
  dims.forEach((id, k) => eqs.forEach((e, i) => { if (e.of === id) A[i][m + k] = 1; }));
  const y = eliminate(A, m, dims.length);
  if (!y) return null;
  const step = (key: string, k: number): number => { const d = slot.get(key); return d === undefined ? 0 : (col.get(d) ?? []).reduce((s, [i, a]) => s + a * y[k][i], 0) * w[d]; };
  const at = new Map(dims.map((id, k) => [id, k])), had = new Map<string, V2>();
  return (dim, p) => {
    const key = `${dim} ${p}`, old = had.get(key), k = at.get(dim)!;
    if (old) return old;
    const v: V2 = [step(p + '.x', k), step(p + '.y', k)];
    had.set(key, v);
    return v;
  };
}
