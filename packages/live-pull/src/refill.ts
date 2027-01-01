// After a pull has made a part longer or shorter, a row on it still has its old number and spacing: the copies of a pattern, or shapes drawn
// one by one in a sketch (the fins of a heat sink). This finds such rows and the ways to fit them to the new size: more or fewer of them,
// or the same number spread out. The margin at the pulled end stays what it was, and the gaps of a filled row are never smaller than before.
import { agree, lay, loopsOf, noun, type Loop } from './alike';
import { dot, factsOf, stemOf, type Facts } from './facts';
import { parseName } from './drives';
import { featOf, fieldDrives, valueOf } from './fields';
import type { Doc, Feat, Frame, Request, V2, V3 } from './types';

export interface Refill { kind: 'fill' | 'spread'; count: number; spacing: number; doc: Doc }
export interface RowFit { feature: string; /** How many there are now. */ count: number; /** A plain word for them ("slots"). */ what: string; options: Refill[] }
export interface RefillCtx { request: Request; before: { doc: Doc; reply: any }; after: { doc: Doc; reply: any }; /** The face that was pulled. */ face: string }

/** A row along `u`, as it was before the pull and still is after it. */
interface Row {
  feature: string; what: string; count: number; spacing: number;
  /** Where the first one starts, how long each one is. */
  lo: number; size: number;
  /** The part with `n` of them, `gap` apart, the first one staying: every way to write that. */
  make(n: number, gap: number): Array<Doc | null>;
  /** Is this what was built? */
  holds(doc: Doc, body: any, facts: Facts, n: number, gap: number): boolean;
}

const AXIS: Record<string, V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const near = (a: number, b: number, tol = 1e-5): boolean => Math.abs(a - b) < tol;
const plural = (f: Feat | undefined): string => (f?.name && /^[A-Za-z]{3,14}$/.test(f.name) ? f.name.toLowerCase().replace(/s?$/, 's') : 'copies');

export async function refills(c: RefillCtx): Promise<RowFit | null> {
  const f0 = factsOf(c.before.reply), f1 = factsOf(c.after.reply), a = f0.byId.get(c.face), b = f1.byId.get(c.face) ?? f1.byStem.get(stemOf(c.face))?.[0];
  if (!f0.box || !f1.box || !a?.n || a.off === undefined || !b?.n || b.off === undefined || near(b.off, a.off, 1e-6)) return null;
  const u = a.n, start = Math.min(...corners(f0.box).map((q) => dot(q, u)));
  for (const p of c.after.doc.features) {
    if (p.suppressed) continue;
    const row = p.type === 'lpattern' ? patternRow(c, p, u) : p.type === 'extrude' ? drawnRow(c, p, u, f1) : null;
    if (!row || row.spacing <= row.size) continue;
    const { lo, size, spacing, count } = row, margin = a.off - (lo + (count - 1) * spacing + size);
    if (margin < -1e-6 || margin > Math.max(3 * spacing, 2 * (lo - start))) continue;          // the pulled face is not the end of this row
    const room = b.off - margin - lo - size;
    if (room < spacing - 1e-9) continue;
    const fit = Math.floor(room / spacing + 1e-9) + 1, ways: Array<[Refill['kind'], number]> = fit === count ? [['spread', count]] : [['fill', fit], ['spread', count]];
    const options: Refill[] = [];
    for (const [kind, n] of ways) {
      const x = room / (n - 1), gap = near(x, Math.round(x * 100) / 100, 1e-7) ? Math.round(x * 100) / 100 : Math.floor(x * 100) / 100;
      if (gap <= size + 1e-6 || (n === count && near(gap, spacing, 1e-6))) continue;
      const doc = await built(c, row, n, gap, f1);
      if (doc) options.push({ kind, count: n, spacing: gap, doc });
    }
    if (options.length) return { feature: p.id, count, what: row.what, options };
  }
  return null;
}

const corners = (b: { min: V3; max: V3 }): V3[] => Array.from({ length: 8 }, (_, i) => [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);

/** Each way to write the new row is built; the first that gives this row, on a part that is otherwise as large as before and has no new error, is kept. */
async function built(c: RefillCtx, row: Row, n: number, gap: number, was: Facts): Promise<Doc | null> {
  for (const doc of row.make(n, gap)) {
    if (!doc) continue;
    const r = await c.request({ type: 'regen', tag: 'refill', part: doc });
    if (!r.ok || !r.result?.body) continue;
    const now = factsOf(r.result);
    if (now.errors.some((e) => !was.errors.includes(e)) || !now.box) continue;
    // a row that ran past the end of a shorter part made the part longer than its own body: there the box may shrink
    if ([0, 1, 2].some((i) => now.box!.min[i] < was.box!.min[i] - 1e-5 || now.box!.max[i] > was.box!.max[i] + 1e-5)) continue;
    if (row.holds(doc, r.result.body, now, n, gap)) return doc;
  }
  return null;
}

// ---- the copies of a linear pattern ----

/** 6 + 1.22 is 7.220000000000001, and a person reads these numbers. */
const plainOf = (x: unknown): unknown => (typeof x === 'number' ? +x.toFixed(9) : typeof x === 'string' && /^-?\d+\.\d{10,}$/.test(x) ? String(+(+x).toFixed(9)) : x);
const clean = (d: Doc): Doc => ({ ...d, ...(d.variables ? { variables: d.variables.map((v) => ({ ...v, expr: plainOf(v.expr) as typeof v.expr })) } : {}), features: d.features.map((f) => (typeof f.spacing === 'number' || typeof f.spacing === 'string' ? { ...f, spacing: plainOf(f.spacing) } : f)) });

/** Where the copies lie along `u`: from the first one's start to the last one's end. */
function copiesOf(doc: Doc, body: any, p: Feat, u: V3): { lo: number; hi: number; size: number; n: number } | null {
  const at = new Map<number, [number, number]>();
  for (const e of body?.edges ?? []) for (const id of e.faces ?? []) {
    const m = parseName(doc, id);
    if (!m || !(p.seeds ?? []).includes(m.feature) || m.copies.some((k) => k.feature !== p.id)) continue;
    const k = m.copies[0]?.k ?? 0, b = at.get(k) ?? [Infinity, -Infinity];
    for (const q of e.pts) { const t = dot(q, u); b[0] = Math.min(b[0], t); b[1] = Math.max(b[1], t); }
    at.set(k, b);
  }
  const first = at.get(0), all = [...at.values()];
  return first && all.length > 1 ? { lo: Math.min(...all.map((b) => b[0])), hi: Math.max(...all.map((b) => b[1])), size: first[1] - first[0], n: all.length } : null;
}

function patternRow(c: RefillCtx, p: Feat, u: V3): Row | null {
  if (p.dir2 || (p.distanceType && p.distanceType !== 'spacing')) return null;
  const raw: V3 | undefined = p.dir?.dir ?? AXIS[p.dir?.axis];
  if (!raw || dot(raw, u) * (p.reverse ? -1 : 1) < (1 - 1e-9) * Math.hypot(...raw)) return null;      // only the end that the copies run to
  const was = featOf(c.before.doc, p.id), count = valueOf(c.after.doc, p.count), spacing = valueOf(c.after.doc, p.spacing);
  if (!was || count === null || spacing === null || count < 2 || valueOf(c.before.doc, was.count) !== count || !near(valueOf(c.before.doc, was.spacing) ?? 0, spacing, 1e-9)) return null;
  const r0 = copiesOf(c.before.doc, c.before.reply.body, p, u), r1 = copiesOf(c.after.doc, c.after.reply.body, p, u);
  if (!r0 || !r1 || r0.n !== count || !near(r0.lo, r1.lo, 1e-6) || !near(r0.size, r1.size, 1e-6)) return null;
  return {
    feature: p.id, what: plural(featOf(c.after.doc, p.seeds?.[0])), count, spacing, lo: r0.lo, size: r0.size,
    // each number behind the count and the spacing is tried; the one that only moves the copies apart passes
    make(n, gap) {
      const counts = n === count ? [c.after.doc] : fieldDrives(c.after.doc, p.id, 'count', 1, { kind: 'other', name: 'Count' }).map((d) => d.apply(c.after.doc, n - count));
      return counts.flatMap((d) => (!d || near(gap, spacing, 1e-9) ? [d] : fieldDrives(d, p.id, 'spacing', 1, { kind: 'spacing', name: 'Spacing', min: 0 }).map((x) => { const e = x.apply(d, gap - spacing); return e && clean(e); })));
    },
    holds(doc, body, _facts, n, gap) {
      const r = copiesOf(doc, body, p, u);
      return !!r && r.n === n && near(r.lo, r0.lo) && near(r.size, r0.size) && near(r.hi, r0.lo + r0.size + (n - 1) * gap);
    },
  };
}

// ---- shapes drawn one by one in a sketch ----

const idsOf = (l: Loop): Set<string> => new Set(l.edges.map((e) => e.id));
/** The points an entity is drawn through: every field that names one. */
const pointsOf = (e: Feat, points: Set<string>): string[] => Object.entries(e).flatMap(([k, v]) => (k === 'id' || k === 'type' ? [] : Array.isArray(v) ? v : [v])).filter((v): v is string => typeof v === 'string' && points.has(v));

function drawnRow(c: RefillCtx, x: Feat, u: V3, now: Facts): Row | null {
  const doc = c.after.doc, sk = featOf(doc, x.sketch), fr: Frame | undefined = sk && now.frames.get(sk.id);
  if (!sk || sk.type !== 'sketch' || !fr || JSON.stringify(sk) !== JSON.stringify(featOf(c.before.doc, sk.id))) return null;
  if (doc.features.some((f) => f !== x && f.sketch === sk.id)) return null;                          // another feature is made from it too
  const v: V2 = [dot(u, fr.x), dot(u, fr.y)];
  if (Math.hypot(...v) < 1 - 1e-9) return null;
  const base = dot(fr.o, u), along = (l: Loop): [number, number] => { const t = l.edges.flatMap((e) => e.pts.map((p) => base + p[0] * v[0] + p[1] * v[1])); return [Math.min(...t), Math.max(...t)]; };
  const loops = loopsOf(sk);
  if (loops.length < 3 || loops.some((l) => l.hole) || loops.reduce((n, l) => n + l.edges.length, 0) !== (sk.entities ?? []).length) return null;
  loops.sort((a, b) => along(a)[0] - along(b)[0]);
  const first = loops[0], last = loops[loops.length - 1], at = loops.map(along), count = loops.length, spacing = (at[count - 1][0] - at[0][0]) / (count - 1), size = at[0][1] - at[0][0];
  for (let k = 1; k < count; k++) {
    const d: V2 = [loops[k].mid[0] - first.mid[0], loops[k].mid[1] - first.mid[1]];
    if (!near(at[k][0], at[0][0] + k * spacing, 3e-3) || !near(at[k][1] - at[k][0], size, 3e-3) || Math.abs(d[0] * v[1] - d[1] * v[0]) > 3e-3) return null;
    if (!lay(first, loops[k], 0).some((w) => !w.mirror && agree(w.turn, first.size))) return null;
  }
  // numbers that tie one shape to another would pull the row back
  const points = new Set<string>(sk.points.map((p: { id: string }) => p.id)), own = loops.map((l) => { const e = idsOf(l); return new Set([...e, ...sk.entities.filter((q: Feat) => e.has(q.id)).flatMap((q: Feat) => pointsOf(q, points))]); });
  if ((sk.constraints ?? []).some((k: { refs?: string[] }) => !own.some((o) => (k.refs ?? []).every((r) => o.has(r))))) return null;
  if (sk.points.some((p: { fixed?: boolean; id: string }) => p.fixed && own.some((o) => o.has(p.id)))) return null;

  const i = doc.features.indexOf(x), prefix = `${x.id}.S.`, own1 = loops.map(idsOf);
  /** Which of the shapes a name of a face belongs to: by its side, or for an end cap by its piece number. */
  const shapeOf = (name: string): number | null => { if (!name.startsWith(prefix)) return null; const e = name.slice(prefix.length).split(/[.~@]/)[0]; const k = own1.findIndex((s) => s.has(e)); return k < 0 ? null : k; };
  const make = (n: number, gap: number): Doc | null => {
    const step = gap - spacing, by = (k: number): number => k * step, sketch = structuredClone(sk), keep = Math.min(n, count);
    const used = new Set<string>([...sk.points, ...sk.entities, ...(sk.constraints ?? [])].map((q: { id: string }) => q.id)), fresh = (id: string): string => { const m = /^(.*?)(\d*)$/.exec(id)!; let k = 1; while (used.has(m[1] + k)) k++; used.add(m[1] + k); return m[1] + k; };
    const gone = new Set(own.slice(keep).flatMap((o) => [...o]));
    for (const p of sketch.points) { const k = own.findIndex((o) => o.has(p.id)); if (k > 0) { p.x += v[0] * by(k); p.y += v[1] * by(k); } }
    const names: Array<Map<string, string>> = [];                                                   // of each new shape: the last one's ids and its own
    for (let k = count; k < n; k++) {
      const m = new Map([...own[count - 1]].map((id) => [id, fresh(id)])), d = (k - count + 1) * spacing + by(k);
      names.push(m);
      const swap = (o: any): any => JSON.parse(JSON.stringify(o), (_key, val) => (typeof val === 'string' && m.has(val) ? m.get(val) : val));
      for (const p of sk.points) if (m.has(p.id)) sketch.points.push({ ...p, id: m.get(p.id), x: p.x + v[0] * d, y: p.y + v[1] * d });
      for (const e of sk.entities) if (m.has(e.id)) sketch.entities.push(swap(e));
      for (const q of sk.constraints ?? []) if (q.refs.every((r: string) => m.has(r))) sketch.constraints.push({ ...swap(q), id: fresh(q.id) });
    }
    for (const list of ['points', 'entities']) sketch[list] = sketch[list].filter((q: { id: string }) => !gone.has(q.id));
    if (sketch.constraints) sketch.constraints = sketch.constraints.filter((q: { refs: string[] }) => !q.refs.some((r) => gone.has(r)));

    // later features that name faces of the shapes (the chamfer round every fin): their references go along, are copied, or go
    let ok = true;
    const moved = (ref: any, d: number, rename?: Map<string, string>, cap?: (n: number) => number): any => {
      const o = structuredClone(ref);
      if (Array.isArray(o.at)) o.at = o.at.map((t: number, j: number) => t + u[j] * d);
      if (rename && Array.isArray(o.faces)) o.faces = o.faces.map((f: string) => { const e = f.startsWith(prefix) ? f.slice(prefix.length).split(/[.~@]/)[0] : ''; return rename.has(e) ? prefix + rename.get(e) + f.slice(prefix.length + e.length) : f.startsWith(`${x.id}.C`) ? f.replace(/~(\d+)/, (_s, q) => `~${cap!(Number(q))}`) : f; });
      return o;
    };
    const later = doc.features.slice(i + 1).map((f) => {
      const text = JSON.stringify(f);
      if (!text.includes(`"${x.id}.`)) return f;
      const out: Feat = { ...f };
      for (const [key, val] of Object.entries(f)) {
        if (!JSON.stringify(val ?? null).includes(`"${x.id}.`)) continue;
        if (!Array.isArray(val) || val.some((r) => !Array.isArray(r?.faces))) { ok = false; return f; }
        const list = val.map((r) => ({ r, k: Math.max(...r.faces.map((q: string) => shapeOf(q) ?? -1)) }));
        if (list.some((q) => q.k < 0 && JSON.stringify(q.r).includes(`"${x.id}.`))) { ok = false; return f; }
        const kept = list.filter((q) => q.k < keep).map((q) => (q.k > 0 ? moved(q.r, by(q.k)) : q.r)), tail = list.filter((q) => q.k === count - 1);
        out[key] = [...kept, ...names.flatMap((m, j) => tail.map((q) => moved(q.r, (j + 1) * spacing + by(count + j), m, (c0) => c0 + j + 1)))];
      }
      return out;
    });
    return ok ? { ...doc, features: [...doc.features.slice(0, i), x, ...later].map((f) => (f === sk ? sketch : f)) } : null;
  };
  /** Of each shape: how many faces it has, and where the body has it along `u`. */
  const seen = (d: Doc, facts: Facts, body: any): Array<{ faces: number; lo: number; hi: number }> | null => {
    const s = featOf(d, sk.id)!, ls = loopsOf(s).sort((a, b) => along(a)[0] - along(b)[0]), who = new Map<string, Set<number>>(), out = ls.map(() => ({ faces: 0, lo: Infinity, hi: -Infinity }));
    const mine = new Map<string, number>();
    ls.forEach((l, k) => { for (const e of idsOf(l)) mine.set(prefix + e, k); });
    for (const f of facts.faces) { const k = mine.get(f.stem); if (k === undefined) continue; for (const g of [f.id, ...f.near]) { const w = who.get(g) ?? new Set(); w.add(k); who.set(g, w); } }
    for (const w of who.values()) if (w.size === 1) out[[...w][0]].faces++;
    for (const e of body.edges ?? []) for (const g of e.faces ?? []) { const k = mine.get(stemOf(g)); if (k !== undefined) for (const p of e.pts) { const t = dot(p, u); out[k].lo = Math.min(out[k].lo, t); out[k].hi = Math.max(out[k].hi, t); } }
    return out;
  };
  const old = seen(c.before.doc, factsOf(c.before.reply), c.before.reply.body);
  if (!old || old.some((o) => !Number.isFinite(o.lo))) return null;
  const faces = Math.min(...old.map((o) => o.faces));                                               // a screw hole that nicks one of them gives it more
  return {
    feature: x.id, what: noun(first, x.op === 'cut'), count, spacing, lo: at[0][0], size, make: (n, gap) => [make(n, gap)],
    holds(d, body, facts, n, gap) {
      const s = seen(d, facts, body);
      return !!s && s.length === n && s.every((o, k) => o.faces >= faces && near(o.lo, old[0].lo + k * gap, 3e-3) && near(o.hi, old[0].hi + k * gap, 3e-3));
    },
  };
}
