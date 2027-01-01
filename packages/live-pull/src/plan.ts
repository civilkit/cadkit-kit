// planPull: which numbers of the history move this face, confirmed by building the part, best first (docs/live-pull.md).
import { anyNumbers, drivesOf, parseName, planeDrives } from './drives';
import { clean, featOf, isExpr, withFeat } from './fields';
import { stirred } from './effect';
import { build, factsOf, movedFaces, travel, type Face, type Facts } from './facts';
import type { Doc, Drive, Feat, Plan, PullAnswer, PullCtx, PullOp } from './types';
import { inPieces, piece } from './pieces';
import { mm, STD, titleOf } from './words';

/** Ranked plans for pulling `face`; empty when nothing in the history can move it. */
export async function planPull(part: Doc, face: string, ctx: PullCtx): Promise<Plan[]> { return (await pullFace(part, face, ctx)).plans; }

/** The plan for a travel: the first in order that reaches it. Pulled past where the first one ends (a slot closed by its own wall), the next takes over. */
export const planFor = (plans: Plan[], d: number): Plan => plans.find((p) => follows(plans[0], p) && p.can(d)) ?? plans[0];
/** May `p` take over from `first` in the middle of a pull? Not when it changes other shapes than the first one does: all fins, then suddenly one. */
export const follows = (first: Plan, p: Plan): boolean => p === first || (first.scope !== 'matching' && p.scope !== 'matching');

/** The travels to build ahead of any answer, each brought back to where the numbers can go. */
export const eagerly = (at: number[] = [], can: (d: number) => boolean): number[] => at.flatMap((a) => [1, 0.5, 0.2].map((k) => a * k).find(can) ?? []);

interface Tried { drive: Drive; plan: Plan; same: string }

export async function pullFace(part: Doc, faceName: string, ctx: PullCtx): Promise<PullAnswer> {
  const now = ctx.now ?? (() => performance.now());
  const t0 = now(), budget = ctx.budgetMs ?? 2500, max = ctx.max ?? 6;
  const base = ctx.facts ?? (ctx.reply ? factsOf(ctx.reply) : await build(ctx.request, part));
  if (!base) return { plans: [], reason: 'The part could not be built.', trials: 0 };
  const face = base.byId.get(faceName);
  if (!face) return { plans: [], reason: 'That face is not on the part.', trials: 0 };
  if (!face.planar || !face.n || face.off === undefined) return { plans: [], reason: 'Only flat faces can be pulled so far.', trials: 0 };

  const lab = new Lab(part, base, face, ctx);
  const left = ctx.list?.slice() ?? (await listOf(part, base, face, ctx, lab));
  const got: Tried[] = [];
  let told = false;
  const seen = new Set<string>();
  /** Tries the list in order: the first that moves the face leads and stays, whatever the later ones do and however fast the machine is.
   *  `limit` only ends the search for further choices, or for a number nobody can name (`wide`). */
  const run = async (list: Drive[], limit: number, wide: boolean, enough: () => boolean): Promise<void> => {
    const flying: Array<Promise<Tried | null>> = [], t0 = now();
    const stop = (n: number): boolean => {
      const spent = now() - t0;
      if (!got.length) return wide && spent > limit * 4;
      if (spent <= limit * 3 && got.some((x) => x.drive.all) && !got.some((x) => !x.drive.all)) return false;       // the plan for this one alone belongs next to it
      return (n >= 4 && spent > limit) || spent > limit * 3 || enough();
    };
    for (let n = 0; ;) {
      while (flying.length < (ctx.width ?? 1) && list.length && !stop(n)) {
        const d = list.shift()!;
        if (seen.has(d.key)) continue;
        seen.add(d.key);
        n++;
        flying.push(lab.trial(d));
        if (n === 1 && !got.length && !wide) for (const a of eagerly(ctx.eager, (x) => d.apply(part, x) !== null)) { const doc = d.apply(part, a); if (doc) void ctx.request({ type: 'regen', tag: 'pull', part: doc }); }
      }
      if (!flying.length) return;
      const r = await flying.shift()!;                         // answers are looked at in the order of the list, not as they come in
      if (!r || got.some((x) => x.same === r.same)) continue;
      if (ctx.travel !== undefined && !(await lab.reaches(r.plan, ctx.travel))) { short.push(r); continue; }
      got.push(r);
      if (got.length === 1) {
        ctx.onFirst?.(r.plan);
        if (!r.plan.known) void r.plan.measure?.();
        await ctx.hold?.(r.plan, (d) => lab.reaches(r.plan, d));
        const i = list.findIndex((x) => x.all);                // the one for all matching shapes is the next question
        if (i > 0) list.unshift(...list.splice(i, 1));
      }
      order(got);
      ctx.onPlan?.(got.map((x) => x.plan));
      const [a, b] = got, p = a.drive.all ? b?.plan : undefined;
      if (p && a.plan.partner === p && !told) { told = true; ctx.onPair?.(a.plan, p); }
    }
  };
  /** Those that move the face, but not as far as asked for. */
  const short: Tried[] = [];
  await run(left, budget, false, () => got.length >= max || !!ctx.quick);
  const blind = got.length || short.length ? [] : (await inPieces(() => lab.ranked(anyNumbers(part, faceName, 60, base, face.n)), PIECE))!;
  if (blind.length) await run(blind, budget, true, () => got.length >= 3);
  if (!got.length) got.push(...short);
  order(got);
  const plans = got.map((x) => x.plan);
  if (!plans.length) return { plans, trials: lab.trials, reason: blind.length ? 'No number that moves this face was found in time: this part takes long to rebuild.' : whyNot(part, faceName, base) };
  const more = async (): Promise<Plan[]> => { await run(left, Infinity, false, () => got.length >= max); order(got); return got.map((x) => x.plan); };
  return { plans, trials: lab.trials, more };
}

/** No longer than this at a time, ms: the picture has to keep up with the hand. */
const PIECE = 5;
/** With so many constraints in a sketch, each "may it go there" is a solve: how far it goes is found out once, before the hand asks. */
const TIED = 12;
/** The numbers a pull of this face would try, in their order, worked out before anybody asks: from the history alone, a few ms at a time with `rest` in
 * between. Nothing for a face of an inserted part, which needs builds, or when `rest` gives up. */
export async function listFor(part: Doc, base: Facts, face: Face, probe: number, rest?: () => Promise<boolean | void>): Promise<Drive[] | undefined> {
  if (face.id.includes('@') || !face.planar || !face.n || face.off === undefined) return undefined;
  const lab = new Lab(part, base, face, { request: () => Promise.reject(new Error('nothing is built here')), probe });
  return inPieces(() => lab.ranked(drivesOf(part, base, face.id, face.n!)), PIECE, rest);
}
async function listOf(part: Doc, base: Facts, face: Face, ctx: PullCtx, lab: Lab): Promise<Drive[]> {
  if (!face.id.includes('@')) return (await inPieces(() => lab.ranked(drivesOf(part, base, face.id, face.n!)), PIECE))!;
  const l = await guess(part, base, face, ctx);
  return (await inPieces(() => lab.ranked(l), PIECE))!;
}

/** The guesses from the face's name; for a face of an inserted part, those of the part's own history. */
async function guess(part: Doc, base: Facts, face: Face, ctx: PullCtx): Promise<Drive[]> {
  const cut = face.id.lastIndexOf('@'), id = cut < 0 ? '' : face.id.slice(cut + 1, face.id.lastIndexOf('.'));
  const ins = id ? featOf(part, id) : undefined;
  if (ins?.type !== 'insertPart') return drivesOf(part, base, face.id, face.n!);
  const out: Drive[] = [];
  const inner = ins.part as Doc | undefined, name = face.id.slice(0, cut);
  if (inner?.features) {
    const f = await build(ctx.request, inner, 'pull-inner'), g = f?.byId.get(name) ?? f?.byStem.get(name.replace(/~\d+/g, ''))?.find((x) => x.n);
    if (f && g?.n) {
      const list = [...(await guess(inner, f, g, ctx)), ...anyNumbers(inner, name, 12, f, g.n)];
      for (const d of list) out.push({ ...d, key: `${id}/${d.key}`, numbers: d.numbers.map((n) => ({ ...n, feature: `${id}/${n.feature}` })),
        apply: (doc, a) => withFeat(doc, id, (x) => { const p = d.apply(x.part, a); return p ? { ...x, part: p } : null; }),
        read: d.read && ((doc) => d.read!(featOf(doc, id)!.part)) });
    }
  }
  const n = face.n!, at = ins.place?.o ? 'place.o.' : null;
  const place = (doc: Doc, a: number): Doc | null => withFeat(doc, id, (x) => {
    if (at) return { ...x, place: { ...x.place, o: x.place.o.map((v: number, i: number) => clean(v + n[i] * a)) } };
    const y: Feat = { ...x };
    ['dx', 'dy', 'dz'].forEach((k, i) => { if (n[i] && !isExpr(x[k])) y[k] = clean(Number(x[k] ?? 0) + n[i] * a); });
    return y;
  });
  out.push({ key: `${id}.place`, kind: 'place', label: `Move ${titleOf(part, id)}`, far: 2, numbers: [{ feature: id, path: 'place', name: 'Position', from: 0 }], apply: place });
  return out;
}

/** In the order they were ranked and found. The plan for all matching shapes that does not lead comes right after the best one for this shape alone. */
function order(got: Tried[]): void {
  for (const x of got) x.plan.scope = x.plan.pair = x.plan.partner = undefined;
  const i = got.findIndex((x) => x.drive.all);
  if (i < 0) return;
  if (i > 1) got.splice(1, 0, ...got.splice(i, 1));
  const all = got[i > 1 ? 1 : i], one = got.find((x) => x !== all);
  all.plan.scope = 'matching';
  if (!one) return;
  one.plan.scope = 'one';
  Object.assign(all.plan, { pair: one.plan.id, partner: one.plan });
  Object.assign(one.plan, { pair: all.plan.id, partner: all.plan });
}

/** The changed parts already worked out: where a sketch has to be solved, or shapes kept off each other, one takes up to 25 ms, and each is asked for a few
 * times (may it go there, what is it then). The last 64. */
function once(part: Doc, apply: Drive['apply']): Drive['apply'] {
  const had = new Map<number, Doc | null>();
  return (doc, a) => {
    if (doc !== part) return apply(doc, a);
    let x = had.get(a);
    if (x === undefined) { x = apply(doc, a); had.set(a, x); if (had.size > 64) had.delete(had.keys().next().value!); }
    return x;
  };
}

const COST: Record<Drive['kind'], number> = { size: 0, dimension: 0, thickness: -2, variable: 0.4, start: 0.3, side: 0.5, spacing: 1, other: 1.5, move: 1.5, base: 2, place: 3 };
const prior = (d: Drive): number => (d.all?.even ? -20 : 0) + COST[d.kind] + 0.3 * d.far - (d.symmetric ? 1.6 : 0) + (d.key.endsWith('.stiff') ? 0.6 : 0);
const many = (n: number): number => (n <= 6 ? n : 6 + Math.log2(n / 6));
/** Hardly any room before a small size is used up. */
const TIGHT = 1.5;
/** No room worth the name: the face stops as soon as it is pulled. */
const STUCK = 6;
/** Builds and measures. */
class Lab {
  trials = 0;
  private readonly known: Set<string>;
  constructor(readonly part: Doc, readonly base: Facts, readonly face: Face, readonly ctx: PullCtx) { this.known = new Set(base.errors); }

  /** The guesses in their order, told from the history alone before anything is built: what kind of number it is, how many other faces it takes along,
   *  and the room it has. Nothing here depends on time, so a pull means the same on every machine. */
  ranked(l: Drive[]): Drive[] {
    const cost = (d: Drive): number => {
      if (d.all) return -100;                                  // its place is known below, and moving many shapes at once takes a while to work out
      const step = this.step, doc = [step, -step, step / 10, -step / 10].reduce<Doc | null>((x, a) => x ?? d.apply(this.part, a), null);
      if (!doc) return Infinity;
      const room = this.roomy(d, 0.03) ? 0 : this.roomy(d, 0.01) ? TIGHT : STUCK;
      return prior(d) + many(piece(() => stirred(this.part, doc, this.base, this.face.id))) + room;
    };
    const list = l.flatMap((d) => { const all = d.all && this.there(d.all); return all === null ? [] : [all ? { ...d, all } : d]; }).map((d, i) => ({ d, i, c: cost(d) })).sort((a, b) => (a.c === b.c ? a.i - b.i : a.c - b.c)).map((x) => x.d);
    // all matching shapes at once: first when they stand in a row, a grid or a ring, else only after this one alone
    const some = list.filter((d) => d.all && !d.all.even);
    return [...list.filter((d) => !some.includes(d)), ...some].map((d) => ({ ...d, apply: once(this.part, d.apply) }));
  }
  private get step(): number { return this.ctx.probe ?? Math.min(1, Math.max(0.02, this.base.size * 0.01)); }

  async build(doc: Doc): Promise<Facts | null> { this.trials++; const f = await build(this.ctx.request, doc); return f && !f.errors.some((e) => !this.known.has(e)) ? f : null; }

  /** Does the plan put the face at `d` without new errors? */
  async reaches(p: Plan, d: number): Promise<boolean> {
    if (p.seeds.some((x) => x.d === d)) return true;
    if (!p.can(d)) return false;
    const doc = p.docAt(d);
    const f = await this.build(doc), t = f && travel(this.face, f, d);
    const there = t !== null && t !== undefined && Math.abs(t - d) < 1e-3;
    if (there) p.seeds.push({ d, part: doc });
    return there;
  }

  async trial(d: Drive): Promise<Tried | null> {
    const step = this.step;
    let tried = 0;
    for (const a0 of [step, -step, step / 10, -step / 10]) {
      const doc = d.apply(this.part, a0);
      if (!doc) continue;
      tried++;
      if (!this.trials) this.ctx.onGuess?.(this.plan(d, new Amounts(), { moved: [], turned: [], gone: [] }), a0);
      const f = await this.build(doc);
      const t = f && travel(this.face, f, a0);
      if (!f || t === null || t === undefined) { if (tried > 1 && Math.abs(a0) < step) return null; continue; }
      if (Math.abs(t) < 1e-3 * Math.abs(a0)) return null;                    // it does not move this face
      const map = new Amounts();
      if (Math.abs(t - a0) > 1e-6) { map.add(t, a0); if (!(await this.calibrate(d, map, a0))) continue; }   // perhaps too far: once more with a small step
      if (d.all && !this.alike(d.all, f, t)) return null;
      const r = this.accept(d.all ? { ...d, label: `All ${d.all.count} ${d.all.what} alike` } : d, map, f, doc);
      if (Math.abs(t - a0) <= 1e-6) r.plan.seeds.push({ d: a0, part: doc });
      return r;
    }
    return null;
  }

  /** The matching faces that are there: those that something later cut away do not count. Null when only one is left. */
  private there(all: NonNullable<Drive['all']>): Drive['all'] | null {
    if (!all.faces) return all;
    const faces = all.faces.filter((x) => this.base.byStem.has(x));
    return faces.length < 2 ? null : { ...all, faces, count: faces.length, even: all.even && faces.length > 2 };
  }
  /** Do all matching faces go the same way out? One that goes another distance speaks against it. */
  private alike(all: NonNullable<Drive['all']>, f: Facts, d: number): boolean {
    return (all.faces ?? []).every((x) => this.base.byStem.get(x)!.every((y) => { const t = travel(y, f, d); return t !== null && Math.abs(t - d) < 1e-6; }));
  }

  /** The travel is not the amount asked for: find the scale, and keep more points when it is not a straight line. */
  private async calibrate(d: Drive, map: Amounts, want: number): Promise<boolean> {
    for (let i = 0; i < 6; i++) {
      const a = map.amount(want), doc = d.apply(this.part, a), f = doc && (await this.build(doc)), t = f && travel(this.face, f, want);
      if (t === null || t === undefined) return false;
      if (Math.abs(t - want) < 1e-6) return true;
      map.add(t, a);
    }
    return false;
  }

  private accept(d: Drive, map: Amounts, f: Facts, doc: Doc): Tried {
    const plan = this.plan(d, map, movedFaces(this.base, f, this.face.id));
    return { drive: d, plan, same: JSON.stringify([doc.variables !== this.part.variables && doc.variables, doc.features.filter((x, i) => x !== this.part.features[i])]) };
  }

  /** Can it go this share of the part's size in both directions? */
  private roomy(d: Drive, share: number): boolean { return [1, -1].every((k) => d.apply(this.part, k * share * this.base.size) !== null); }

  private plan(d: Drive, map: Amounts, m: { moved: string[]; turned: string[]; gone: string[] }): Plan {
    const { part, face } = this;
    const docAt = (x: number): Doc => {
      if (x === 0) return part;
      const doc = d.apply(part, map.amount(x));
      return doc ?? d.apply(part, map.amount(self.range[x > 0 ? 1 : 0])) ?? part;            // past the end: the last place it can be
    };
    const can = (x: number): boolean => x === 0 || d.apply(part, map.amount(x)) !== null;
    const read = (doc: Doc): number | null => { const v = d.read?.(doc); return v === undefined || v === null || !Number.isFinite(v) ? null : v; };
    const v0 = read(part), unit = /angle/i.test(d.label) ? ' deg' : ' mm';
    const word = (v: number | null): string => (v === null ? d.label : `${d.label} ${mm(v)}${unit}`);
    const same: string[] = [], size = this.base.size, slow = part.features.some((f) => f.type === 'sketch' && (f.constraints?.length ?? 0) >= TIED);
    let room: [number, number] | undefined;
    if (d.all) same.push(`${d.all.count - 1} matching ${d.all.count === 2 ? 'shape moves' : 'shapes move'} too`);
    if (m.moved.length) same.push(`${m.moved.length} other ${m.moved.length === 1 ? 'face moves' : 'faces move'}`);
    if (m.turned.length) same.push(`${m.turned.length} ${m.turned.length === 1 ? 'face tilts' : 'faces tilt'}`);
    if (m.gone.length) same.push(`${m.gone.length} ${m.gone.length === 1 ? 'face goes' : 'faces go'} away`);
    const self: Plan = {
      id: d.key, kind: d.kind, label: word(v0), numbers: d.numbers, sideEffects: same, others: [...m.moved, ...m.turned, ...m.gone], face: face.id, seeds: [], ...(d.all ? { scope: 'matching' as const, count: d.all.count, what: d.all.what } : {}),
      labelAt: (x) => { const doc = d.apply(part, map.amount(x)); return doc ? word(v0 === null ? null : read(doc)) : word(v0); },
      docAt, can: (x) => (room ? x >= room[0] && x <= room[1] : can(x)), fits: can, opsAt: (x) => opsBetween(part, docAt(x)),
      get range() { return (room ??= reach(can, size)); }, set range(r) { room = r; }, amount: (x) => map.amount(x),
      get known() { return !!room || !slow; },
      measure: async () => {
        const r = room ?? (await inPieces(() => reach((x) => piece(() => can(x)), size), PIECE, async () => { await new Promise((q) => setTimeout(q, 10)); return !room; }));
        room ??= r;
      },
      refine: async (x) => {
        const doc0 = d.apply(part, map.amount(x)), f0 = doc0 && (await this.build(doc0)), t0 = f0 && travel(face, f0, x);
        if (t0 === null || t0 === undefined) return false;
        if (Math.abs(t0 - x) < 1e-6) return true;
        map.add(t0, map.amount(x));
        return this.calibrate(d, map, x);
      },
    };
    return self;
  }
}

/** Travel to amount: 1:1 until told otherwise, then through the measured points. */
export class Amounts {
  private pts: Array<[number, number]> = [];
  add(t: number, a: number): void { if (!this.pts.some((p) => Math.abs(p[0] - t) < 1e-12)) { this.pts.push([t, a]); this.pts.sort((x, y) => x[0] - y[0]); } }
  amount(d: number): number {
    if (!this.pts.length || d === 0) return d;
    // the four measured points nearest to d, with (0, 0): the polynomial through them
    const near = [[0, 0] as [number, number], ...[...this.pts].sort((a, b) => Math.abs(a[0] - d) - Math.abs(b[0] - d)).slice(0, 4)];
    let s = 0;
    for (let i = 0; i < near.length; i++) { let l = near[i][1]; for (let j = 0; j < near.length; j++) if (j !== i) l *= (d - near[j][0]) / (near[i][0] - near[j][0]); s += l; }
    return s;
  }
}

/** How far the numbers themselves allow it to go, each way (up to twenty times the part). */
function reach(can: (d: number) => boolean, size: number): [number, number] {
  const end = (dir: 1 | -1): number => {
    const top = size * 20;
    if (can(dir * top)) return dir * top;
    let ok = 0, bad = top;
    for (let x = size * 1e-3; x < top; x *= 2) { if (can(dir * x)) ok = x; else { bad = x; break; } }
    for (let i = 0; i < 24 && bad - ok > Math.max(1e-4, size * 1e-5); i++) { const m = (ok + bad) / 2; if (can(dir * m)) ok = m; else bad = m; }
    return dir * ok;
  };
  return [end(-1), end(1)];
}

/** Tightens a plan's range to where the part still builds without new errors and the face still exists. At most `builds` builds. */
export async function measureRange(plan: Plan, ctx: PullCtx, base: Facts, builds = 12): Promise<[number, number]> {
  const known = new Set(base.errors), face = base.byId.get(plan.face)!;
  const good = async (d: number): Promise<boolean> => {
    if (!plan.can(d)) return false;
    const f = await build(ctx.request, plan.docAt(d));
    return !!f && !f.errors.some((e) => !known.has(e)) && travel(face, f, d) !== null;
  };
  const span = Math.max(base.size, 1);
  const side = async (limit: number): Promise<number> => {
    const dir = Math.sign(limit) || 1;
    let far = Math.min(Math.abs(limit) * 0.999, span), ok = 0, n = builds / 2;
    if (await good(dir * far)) return Math.abs(limit) <= span ? limit : dir * far;
    while (n-- > 0) { const m = (ok + far) / 2; if (await good(dir * m)) ok = m; else far = m; }
    return dir * ok;
  };
  plan.range = [await side(plan.range[0]), await side(plan.range[1])];
  return plan.range;
}

/** The edit operations that turn one document into the other: `set` for numbers, `replace` for sketches. */
export function opsBetween(a: Doc, b: Doc): PullOp[] {
  const ops: PullOp[] = [];
  if (a.variables !== b.variables && b.variables) ops.push({ op: 'variables', variables: b.variables });
  a.features.forEach((f, i) => {
    const g = b.features[i];
    if (f === g) return;
    if (f.type === 'sketch' || f.type === 'insertPart') { ops.push({ op: 'replace', id: f.id, feature: g }); return; }
    const walk = (x: any, y: any, path: string): void => {
      if (x === y) return;
      if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of Object.keys(y)) walk(x[k], y[k], path ? `${path}.${k}` : k); return; }
      ops.push({ op: 'set', id: f.id, path, value: y });
    };
    walk(f, g, '');
  });
  return ops;
}

/** Plain words for a face that nothing in the history moves. */
function whyNot(part: Doc, face: string, base: Facts): string {
  const nm = parseName(part, face), f = nm?.feature ? featOf(part, nm.feature) : undefined;
  if (!f) return 'This face has no feature in the history that places it.';
  if (/^import|^mesh/.test(f.type)) return 'This body was imported, so it has no numbers in its history to change.';
  const sk = featOf(part, f.sketch), n = base.byId.get(face)?.n;
  if (nm!.role[0] === 'C' && sk?.plane?.kind === 'std' && n && Math.abs(base.byId.get(face)!.off ?? 1) < 1e-6 && !planeDrives({ doc: part, facts: base, n, copied: false, depth: 0 }, sk.plane, n, 0).length) {
    return `This is where ${titleOf(part, f.id)} starts, on the ${STD[sk.plane.id] ?? sk.plane.id} plane, which does not move. Pull the opposite face instead.`;
  }
  return `No number of ${titleOf(part, f.id)}, or of what it stands on, moves this face straight along its normal.`;
}
