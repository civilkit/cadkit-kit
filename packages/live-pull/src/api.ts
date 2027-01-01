// The node entry: open a part, pull a face, get frames (used by the judge and by tests). Bundled to one file; the same file is the worker.
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { dot, factsOf, travel, type Face } from './facts';
import { bufferOf, LivePull, safeFrame, type Answer, type Front, type Port, type Seed } from './live';
import { servePort, workerPort } from './browser';
import { builders, LATER, Pool } from './pool';
import { eagerly, follows, listFor, planFor, pullFace } from './plan';
import { WasmKernel } from './host';
import { rebuilt, SHEETS, sheetFaces, still } from './whole';
import type { Doc, Drive, Plan, PullAnswer, V3 } from './types';

export { planPull, pullFace, planFor, measureRange } from './plan';
export { factsOf, travel, movedFaces } from './facts';
export { LivePull, sampleBy } from './live';

if (!isMainThread && workerData?.livePull) {
  const wire = { postMessage: (m: unknown, t?: any) => parentPort!.postMessage(m, t), onmessage: null as any };
  servePort(wire);
  parentPort!.on('message', (data) => wire.onmessage({ data }));
}

interface Kernels { mod: WebAssembly.Module; front: WasmKernel; pool: Pool; workers: Worker[] }
const idle = new Map<string, Kernels[]>();

/** Kernels for one open part: used again after `close`, so only the first part of a process waits for them to start. */
function kernels(path: string, n: number): { k: Kernels; back(fit?: boolean): void } {
  const key = `${path} ${statSync(path).mtimeMs} ${n}`, rest = idle.get(key) ?? idle.set(key, []).get(key)!;
  let k = rest.pop();
  if (!k) {
    const mod = [...idle.values()].flat().find((x) => key.startsWith(path))?.mod ?? new WebAssembly.Module(readFileSync(path));
    const workers = Array.from({ length: n }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { livePull: true } }));
    const ports = workers.map((w) => {
      const wire = { postMessage: (m: unknown, t?: any) => w.postMessage(m, t), onmessage: null as any, terminate: () => void w.terminate() };
      w.on('message', (data) => wire.onmessage({ data }));
      return workerPort(wire, mod);
    });
    k = { mod, front: new WasmKernel(mod), pool: new Pool(ports), workers };
  }
  const all = k;
  for (const w of all.workers) w.ref();
  return { k: all, back: (fit = true) => { if (!fit) { for (const w of all.workers) void w.terminate(); return; } for (const w of all.workers) w.unref(); rest.push(all); } };
}

export interface PartOptions {
  wasmPath: string; part: Doc;
  /** Kernels that build, at most (default 3), next to the one that shows; fewer on a machine with few cores (`builders`). */
  workers?: number;
  /** Plan ahead for the faces while nothing is pulled (default true). `openPart` waits for this work, `aheadMs` at most (default 1500): the time that passes between opening a part and the first pull. */
  ahead?: boolean;
  aheadMs?: number;
}
export interface PullOptions {
  /** Wait until every plan is compared, instead of starting on the first guess that moves the face. */
  sure?: boolean;
  budgetMs?: number;
  /** So long, ms, a kernel may say nothing (default 15000): then the face is refused. */
  patienceMs?: number;
  /** Samples ready this far each way, mm (default 10% of the part, at least 5). */
  reach?: number;
}
export type OpenOptions = PartOptions & PullOptions & { face: string };
export interface MoveResult {
  /** From the call to a mesh ready for the graphics card. */
  ms: number; /** The travel the picture shows. */ d: number; /** The hand is past where the face can go. */ stopped: boolean; shown: boolean; /** Never true when `stopped`: the face is not where the hand is. */ proven: boolean; kind: string; why?: string | null; plan: string; part: Doc; topo?: string; names: string[];
  /** Of the whole body in the picture. On long parts they are worked out when they are read, or a moment later: the picture does not wait for them. */
  readonly volume?: number; readonly area?: number; /** Where the pulled face lies along its own normal. */ planeOffset?: number; planeNormal?: V3; wallclock: number; triangles: number; changed: number;
}

/** Opens a part once; then `hover` and `pull` its faces. */
export async function openPart(o: PartOptions) {
  const { k, back } = kernels(o.wasmPath, Math.max(1, Math.min(o.workers ?? 3, builders()))), { front, pool } = k;
  const warm = pool.warm(o.part);
  front.call({ type: 'regen', tag: 'pull', part: o.part });                  // meanwhile here too: a build this kernel makes in a drag must only build what changed
  const first = await warm;
  if (!first.ok) { back(); throw new Error(`The part could not be built: ${first.error}`); }
  const base = factsOf(first.result), zero = pool.sampleOf(o.part);
  if (zero) {                                                    // the first frame of a kernel is slow: draw one nobody sees
    front.call({ type: 'liveImport', path: 'warm', s: 0 }, zero.data);
    for (let i = 0; i < 3; i++) safeFrame((m) => front.call(m), { type: 'liveFrame', path: 'warm', s: 0, props: true, face: base.faces.find((f) => f.planar)?.id });
    front.call({ type: 'liveClose', path: 'warm' });
  }
  let fit = true;
  const pulls = new Map<string, Promise<Pull>>(), all: LivePull[] = [], early = new Map<string, Early>();
  const set = { part: o.part, base, sheets: sheetFaces(first.result), zero, front, pool, all, early, lists: new Map(), open: true, stuck: () => { fit = false; } };
  const start = (face: string, p: PullOptions, hover: boolean): Promise<Pull> => pullOf(Object.assign(Object.create(set) as Opened, { face }), p, hover);
  if (o.ahead !== false) {
    const ms = o.aheadMs ?? 1500;
    pool.alone = performance.now() + ms;
    await Promise.race([planAhead(set), new Promise((r) => setTimeout(r, ms))]);
    pool.alone = 0;
  }
  return {
    faces: base.faces, base: first,
    /** The pointer rests on a face: compare its plans and build the samples in the middle. Resolves with the first plan. */
    async hover(face: string, p: PullOptions = {}): Promise<void> {
      if (!pulls.has(face)) pulls.set(face, start(face, p, true));
      const x = await pulls.get(face)!;
      if (x.movable) await x.opened;
    },
    /** The press on a face. */
    async pull(face: string, p: PullOptions = {}): Promise<Pull> {
      const x = await (pulls.get(face) ?? start(face, p, false));
      pulls.delete(face);
      if (x.movable) x.grab();
      return x;
    },
    close(): void { set.open = false; early.clear(); for (const l of all) l.close(); pool.reset(); back(fit); },
  };
}
export type OpenPart = Awaited<ReturnType<typeof openPart>>;

/** Opens the part and pulls one face. With `openPart` the opening is over before the press. */
export async function openPull(o: OpenOptions): Promise<Pull> {
  let p: OpenPart;
  try { p = await openPart(o); } catch (e) { return none((e as Error).message); }
  const x = await p.pull(o.face, o);
  const close = x.close;
  x.close = () => { close(); p.close(); };
  if (!x.movable) p.close();
  return x;
}

interface Opened { /** How long a build of a changed part takes on the kernel that shows, ms, once it is known. */ direct?: number; part: Doc; /** Faces of surface bodies. */ sheets: string[]; base: ReturnType<typeof factsOf>; zero?: Seed; front: Front; pool: Pool; all: LivePull[]; early: Map<string, Early>; /** What a pull of each face would try, worked out ahead. */ lists?: Map<string, Drive[]>; open: boolean; /** Bytes of samples read ahead. */ ahead?: number; /** A worker does not answer: do not use them again. */ stuck(): void }
interface Setting extends Opened { face: string }

/** A picture is ready this long after its pointer event, ms, or it is too late for its screen refresh. */
const IN_TIME = 13;
const probeOf = (base: { size: number }): number => Math.max(1, base.size * 0.03);
const reachOf = (base: { size: number }): number => Math.max(5, base.size * 0.1);

/** Work ahead rests while something is pulled: working out which numbers move a face costs this thread up to 70 ms a face. `now`: it is wanted after all. */
async function calm(s: Opened, now = (): boolean => false): Promise<void> { while (s.open && s.pool.pulling && !now()) await new Promise((r) => setTimeout(r, 60)); }
/** The planning of one face, begun before anybody asked. */
interface Early { /** The plan its first trial is about, and the travel of that trial. */ guess?: { plan: Plan; at: number }; guessed: Promise<void>; eager: boolean; first: Promise<Plan | null>; /** Settled when the first plan has samples on both sides too. */ sampled: Promise<void>; answer: Promise<PullAnswer>; done?: PullAnswer; /** From now on it is wanted. */ go(): void; /** The plans found so far, in their order, and again with each one more. */ plans: Plan[]; onPlan?(): void; /** The hand is about to need the next plan: its builds go before the samples. */ hurry: boolean }
/** Travels built together with the first trial when nothing is known of a face yet: most often the first guess is the one. */
/** From here on, ms a build, a pull does not wait for its first trial: it opens on the guess, and what is built next goes where the hand goes. */
const SLOW = 200;
const eagerOf = (base: { size: number }): number[] => [-0.7 * probeOf(base), reachOf(base)];
function begin(s: Setting, wanted: boolean, budgetMs?: number): Early {
  const t0 = performance.now();
  let urgent = wanted, pressed = t0, found = false, step = 0, first!: (p: Plan | null) => void, sampled!: () => void, guessed!: () => void, early: Early['guess'];
  const got = new Promise<Plan | null>((r) => { first = r; }), both = new Promise<void>((r) => { sampled = r; }), some = new Promise<void>((r) => { guessed = r; });
  // ahead of time the first plan of every face comes first, then samples on both sides of it, then the other plans
  const rank = (): number => (urgent ? (e?.hurry ? -0.5 : 1) : LATER + step);
  let e: Early | undefined;
  const answer = pullFace(s.part, s.face, {
    request: (m) => s.pool.call(m, rank), facts: s.base, list: s.lists?.get(s.face), budgetMs, probe: probeOf(s.base), ...(wanted && s.pool.took < SLOW ? { eager: eagerOf(s.base) } : {}),
    // where a build takes long one kernel stays with the first guess, which is nearly always the right one: a second sample of it is worth more than a try of the next
    get width() { return urgent && !found ? Math.max(1, s.pool.ports.length - (s.pool.took >= SLOW ? 1 : 0)) : 1; },
    now: () => (urgent ? performance.now() - pressed : 0),                        // nobody waits, so no time passes
    onPlan: (l) => { if (e) { e.plans = l; e.onPlan?.(); } },
    onGuess: (plan, at) => { if (e) e.guess ??= { plan, at }; else early = { plan, at }; guessed(); },
    onFirst: (p) => { found = true; first(p); },                                  // from here on the other kernels build samples of it
    async hold(p, more) {
      const r = reachOf(s.base);
      step = 1;
      // not evenly spaced: -x, 0, x cannot tell a bend from a straight line, so three such samples prove nothing
      // not at the very end of what the numbers allow: there it often breaks. (`p.range` finds the end, but on a gear that takes this thread more than a second)
      const to = (d: number): number | undefined => { const x = [1, 0.7, 0.5, 0.35, 0.2, 0.1, 0.04].map((k) => k * d).find((a) => p.can(a)); return x === d || x === undefined || p.can(x * 1.3) ? x : 0.7 * x; };
      for (const d of [-0.7 * probeOf(s.base), r, -0.8 * r]) { await calm(s, () => urgent); const x = !urgent && s.open ? to(d) : undefined; if (x !== undefined) await more(x); }
      // a drag begins at 0: where the structure changes near there, two samples of each are worth more than anything else
      for (let i = 0; i < 4 && !urgent && s.open; i++) { const d = between(p, s, r); if (d === undefined || !(await more(d))) break; }
      step = 2;
      sampled();
      await calm(s, () => urgent);
    },
  });
  const all: Early = (e = { plans: [], hurry: false, guess: early, guessed: some, eager: wanted && s.pool.took < SLOW, first: got, sampled: both, answer, go() { if (!urgent) pressed = performance.now(); urgent = true; } });
  answer.then((a) => { all.done = a; first(null); sampled(); guessed(); }, () => { first(null); sampled(); guessed(); });
  return all;
}

/** The middle of the largest gap between two samples of different structure, no further than `r` from 0. */
function between(p: Plan, s: Opened, r: number): number | undefined {
  const at = [{ d: 0, t: s.zero?.topo }, ...p.seeds.map(({ d, part }) => ({ d, t: s.pool.sampleOf(part)?.topo }))].filter((q) => q.t).sort((a, b) => a.d - b.d);
  let best: number | undefined, gap = r * 0.05;
  for (let i = 1; i < at.length; i++) if (at[i].t !== at[i - 1].t && at[i].d - at[i - 1].d > gap) { gap = at[i].d - at[i - 1].d; best = (at[i].d + at[i - 1].d) / 2; }
  return best;
}

/** Plans for the faces of a part that lies open, the big ones first: for 8 s, or as long as 25 builds take, on one kernel when they take long. It also gets the kernels up to speed: their code is compiled better the more it ran. */
async function planAhead(s: Opened): Promise<void> {
  const faces = s.base.faces.filter((f) => f.planar && f.n).sort((a, b) => b.span - a.span).slice(0, 40), t0 = performance.now();
  const line = async (): Promise<void> => {
    for (let f = faces.shift(); f && s.open && performance.now() - t0 < Math.max(8000, 25 * s.pool.took); f = faces.shift()) {
      await calm(s);
      if (s.early.has(f.id)) continue;
      const e = begin(Object.assign(Object.create(s) as Opened, { face: f.id }), false);
      s.early.set(f.id, e);
      void e.first.then(async (p) => { const l = p && prepare(s, p); await e.sampled; if (l) for (const x of made(s, p)) l.seed(x); });
      await e.first;
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  if (s.pool.took >= SLOW) void listAhead(s, faces.slice());
  await Promise.all(Array.from({ length: s.pool.ports.length }, line));
  // pictures nobody sees: the code that draws a drag is compiled while there is time, not in the first moments of the first pull
  const first = [...s.early.values()][0], all = Promise.all([...s.early.values()].map((e) => e.sampled));
  await first?.sampled;
  const plan = await first?.first;
  if (plan) await rehearse(s, plan);
  await all;
}
/** On slow parts most faces are pressed before their first trial is made. What it would be is worked out here, one face at a time, while this thread
 * has nothing to do: in the press it would hold up the first steps of the hand. */
async function listAhead(s: Opened, faces: Face[]): Promise<void> {
  for (const f of faces) {
    await new Promise((r) => setTimeout(r, 5));
    await calm(s);
    if (!s.open) return;
    if (s.early.has(f.id)) continue;
    const r = reachOf(s.base), l = await listFor(s.part, s.base, f, probeOf(s.base), async () => { await new Promise((q) => setTimeout(q, 0)); await calm(s); return s.open && !s.early.has(f.id); });
    if (!l) continue;
    s.lists?.set(f.id, l);
    // the first thing a pull asks: how far its numbers can go
    for (const a of [r, -r]) { await calm(s); l[0]?.apply(s.part, a); }
  }
}
async function rehearse(s: Opened, plan: Plan): Promise<void> {
  const call = (m: Record<string, unknown>): Answer => s.front.call(m) as Answer;                  // on this thread, so it answers at once
  const path = 'rehearsal', at = plan.seeds.flatMap(({ d, part }) => { const x = s.pool.sampleOf(part); return x ? [{ d, x }] : []; });
  if (s.zero) at.unshift({ d: 0, x: s.zero });
  if (at.length < 2) return;
  const lo = Math.min(...at.map((q) => q.d)), hi = Math.max(...at.map((q) => q.d)), rest = (): Promise<void> => new Promise((r) => setTimeout(r, 0)), go = (): boolean => s.open && !s.pool.pulling;
  for (const { d, x } of at) if (go()) { s.front.call({ type: 'liveImport', path, s: d }, x.data); await rest(); }
  // where a build is quick enough to be made while a picture waits for it, its code is run in too
  for (let i = 1; i < 6 && go() && s.pool.took < 60; i++) { const t = performance.now(); call({ type: 'liveSample', path: path + 's', s: i, part: plan.docAt((hi * i) / 9) }); s.direct = performance.now() - t; await rest(); }
  call({ type: 'liveClose', path: path + 's' });
  for (let i = 1, since = 0; i < 60 && go(); i++) {
    const a = safeFrame(call, { type: 'liveFrame', path, s: lo + ((hi - lo) * (i % 30)) / 30.5, props: true, face: plan.face, ...(since ? { since } : {}) });
    since = a.result?.mesh ? a.result.frame : since;
    if (i % 4 === 0) s.front.call({ type: 'liveNeed', path, lo, hi, s: 0, budgetMs: 2 });
    await rest();
  }
  s.front.call({ type: 'liveClose', path });
}
export type Pull = ReturnType<typeof none> | Awaited<ReturnType<typeof movable>>;

/** A kernel that says nothing for this long, ms, is not waited for: the face cannot be pulled live, and the workers are started anew. */
const PATIENCE = 15000;
export async function pullOf(s: Setting, o: PullOptions, hover: boolean): Promise<Pull> {
  const open = pullNow(s, o, hover);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((r) => { timer = setTimeout(() => r(null), o.patienceMs ?? PATIENCE); });
  const x = await Promise.race([open, slow]);
  clearTimeout(timer);
  if (x) return x;
  s.stuck();
  s.pool.hold(false);
  void open.then((p) => p.close(), () => {});
  return none('This part takes too long to rebuild to be pulled.');
}
async function pullNow(s: Setting, o: PullOptions, hover: boolean): Promise<Pull> {
  const t0 = performance.now(), e = s.early.get(s.face) ?? begin(s, true, o.budgetMs);
  s.early.delete(s.face);
  e.go();
  s.pool.hold(true);                                             // also looks through the queue again: this face is urgent now
  if (!o.sure && !e.done && s.pool.took >= SLOW && !(await Promise.race([e.first.then(() => true), e.guessed.then(() => false)])) && e.guess) return guessedPull(s, o, e, t0, hover);
  const first = o.sure || e.done ? null : await e.first;
  if (!first) {
    const ans = e.done ?? await e.answer;
    if (!ans.plans.length) { s.pool.hold(false); return none(ans.reason ?? 'Nothing moves this face.'); }
    const on = movable(s, o, ans, performance.now() - t0, hover);
    on.compared(ans, performance.now() - t0);
    return on;
  }
  const on = movable(s, o, { plans: [first], trials: 1 }, performance.now() - t0, hover, e.eager, e);
  const some = (): void => { if (e.plans[0] === first) on.known(e.plans); };
  e.onPlan = some;
  some();
  void e.answer.then((ans) => on.compared(ans, performance.now() - t0), () => {});
  return on;
}

/** A pull on a guess that is still being built: nothing to show yet, but the hand tells already where to build. */
function guessedPull(s: Setting, o: PullOptions, e: Early, t0: number, hover: boolean): Pull {
  const { plan, at } = e.guess!, on = movable(s, o, { plans: [plan], trials: 0 }, performance.now() - t0, hover, false, e);
  on.waitFor(at, e.first, (first) => {
    e.onPlan = () => { if (e.plans[0] === first) on.known(e.plans); };
    e.onPlan();
  });
  void e.answer.then((ans) => on.compared(ans, performance.now() - t0), () => {});
  return on;
}

/** The samples of a plan, and more of them while it is pulled. */
function feed(s: Opened, p: Plan, more: { workers: Port[]; reach?: number; gently?: boolean; slow?: boolean; wait?(): boolean }): LivePull {
  const { base } = s, face = base.byId.get(p.face)!, seeds = made(s, p);
  if (s.zero) seeds.unshift({ s: 0, ...s.zero });
  return new LivePull({ ...more, front: s.front, tell: s.pool.tell, plan: p, known: s.sheets.length ? [...base.errors, SHEETS] : base.errors, still: still(p, s.sheets), direct: true, seeds, reach: more.reach ?? reachOf(base), face: { id: p.face, n: face.n!, off: face.off! } });
}
/** The samples of a plan found ahead go into the kernel that shows before anybody presses: they are megabytes for a large part, too much for the moment of the press. */
function prepare(s: Opened, p: Plan): LivePull | undefined {
  if (!s.open || s.pool.pulling || !s.zero || (s.ahead = (s.ahead ?? 0) + s.zero.data.length) > AHEAD) return undefined;
  const l = feed(s, p, { workers: s.pool.seats(), gently: true, wait: () => s.pool.pulling });
  s.all.unshift(l);
  return l;
}
/** The samples that the trials of a plan left. */
const made = (s: Opened, p: Plan): Array<{ s: number } & Seed> => p.seeds.flatMap(({ d, part }) => { const x = s.pool.sampleOf(part); return x ? [{ s: d, ...x }] : []; });
/** Bytes of samples read ahead, at most. */
const AHEAD = 4e7;
/** So many pulls of an open part keep their samples, for the next time the same number moves. */
const KEPT = 6;
/** The pulls that are not over, by face and number, the oldest first. */
const shelf = (all: LivePull[]): Map<string, LivePull> => new Map(all.map((l) => [l.plan.face + ' ' + l.plan.id, l]));
function movable(set: Setting, o: PullOptions, ans: PullAnswer, planMs: number, hover: boolean, eager = false, search?: Early) {
  const { front, base, pool } = set, face = base.byId.get(set.face)!;
  let t0 = performance.now();
  let live!: LivePull, plan!: Plan, names: string[] = [], pinned = false, at = 0, shut = false, held = !hover, settled: () => void;
  const comparing = new Promise<void>((r) => { settled = r; });
  let full = false;                                              // the plans are compared: every kernel builds samples
  const n0: V3 = face.n!, lives = new Map<Plan, LivePull>();
  /** The first plan that reaches `d`, as far as its numbers and the builds so far tell. */
  const reaching = (d: number): Plan => ans.plans.find((p) => follows(ans.plans[0], p) && p.can(d) && (lives.get(p)?.allows(d) ?? true)) ?? planFor(ans.plans, d);
  /** The pull of a plan: the one it has, one made ready, or a new one. */
  const pullOn = (p: Plan): LivePull => {
    let l = lives.get(p) ?? shelf(set.all).get(p.face + ' ' + p.id);         // pulled before: its samples are still there
    if (l) { for (const x of made(set, p)) l.seed(x); lives.set(p, l); set.all.push(...set.all.splice(set.all.indexOf(l), 1)); }
    else {
      l = feed(set, p, { workers: pool.seats(full ? pool.ports.length : undefined), reach: o.reach, slow: pool.took >= SLOW, gently: pool.took >= SLOW });
      if (eager && lives.size === 0) for (const d of eagerly(eagerOf(base), p.can)) if (p.amount?.(d) === d) { const part = p.docAt(d); l.offer(d, pool.call({ type: 'regen', tag: 'pull', part }, () => 0).then(() => pool.sampleOf(part))); }
      lives.set(p, l);
      set.all.push(l);
    }
    if (!l.built) { l.own = set.direct; l.quick = pool.took; l.took = Math.max(l.took, pool.took); }     // as the trials went
    return l;
  };
  const show = (p: Plan): void => {
    if (p === plan) return;
    live?.pause();
    const l = pullOn(p);
    if (live && held) l.follow(live);
    plan = p;
    live = l;
    next = undefined;
    live.forget();
    names = [];
    // the first build of a kernel is slow and says nothing about the next ones: it is done before the hand moves
    if (!still(p, set.sheets) && pool.took < 150) rebuilt(front, p, 0, base.errors);
    void (held ? live.grab() : live.hover());
  };
  /** The hand will soon be past the end of this plan: the one that takes over then gets its samples now. */
  let next: LivePull | undefined, last: Plan | undefined;
  const lookAhead = (l: LivePull): void => {
    const to = l.heading(400);
    if (l.covers(to)) { next?.pause(); next = last = undefined; return; }
    if (next || pinned || last === plan || plan.can(to)) return;
    const p = reaching(to);
    if (search) search.hurry = !full && (p === plan || !p.can(to));
    if (p === plan || !p.can(to)) { if (full) last = plan; return; }       // nothing takes over: not asked again
    next = pullOn(p);
    next.follow(l, to);
    void next.grab();
  };
  /** How long a build takes on the kernel that shows, ms. The workers share the machine with each other, so theirs take longer. */
  let direct = pool.took < 150 ? IN_TIME * 0.7 : pool.took / 4;
  /** A kernel for a build the picture waits for: before anybody else. */
  const [own] = pool.seats(1, () => -1);
  show(ans.plans[0]);
  /** The plan is a guess until its first trial is built. `failed`: nothing moves this face after all. */
  let doubt = false, failed = false;
  const me = {
    get movable() { return !failed as true; }, reason: undefined as string | undefined, plans: ans.plans, planMs, trials: ans.trials,
    /** The first plan is certain, or there is none. */
    opened: Promise.resolve(),
    /** The first picture takes at least about this long, ms (when it needs two builds, two or three times as long); 0 when there are samples. Known at the press, so the page can say at once that the shape follows on release. */
    get wait(): number { return failed || live.samples.some((s) => s !== 0) ? 0 : Math.max(1, Math.round(pool.took * 1.1 - (performance.now() - t0))); },
    /** The plan shown is a guess, and its trial at `d` is being built: no picture before that is known. */
    waitFor(d: number, first: Promise<Plan | null>, then: (p: Plan | null) => void): void {
      doubt = true;
      me.opened = first.then(() => {});
      const guess = plan, mine = live;
      mine.cap = 2;                                                // the kernels are for the search, should the guess be wrong
      mine.offer(d, new Promise((take) => {
        void first.then((p) => {
          const x = p?.id === guess.id ? p.seeds.find((q) => q.d === d) : undefined;
          doubt = false;
          mine.cap = Infinity;
          if (p) ans.plans = me.plans = [p];
          if (p && x) { lives.set(p, mine); plan = p; take(pool.sampleOf(x.part)); } else {
            lives.delete(guess);
            mine.close();
            set.all.splice(set.all.indexOf(mine), 1);
            if (p) show(p); else failed = true;
          }
          if (!shut) then(p);
        });
      }));
    },
    /** Some of the other plans are known; those that come later go behind them. */
    known(l: Plan[]): void { if (!full) ans.plans = me.plans = l; },
    /** The other plans are known now. The first one stays: it was the best before anything was built, so the number in hand never changes by itself. */
    compared(a: PullAnswer, ms: number): void {
      if (a.plans.length) {
        ans.plans = a.plans;
        if (plan.id === ans.plans[0].id) { lives.set(ans.plans[0], live); plan = ans.plans[0]; } else if (!pinned) show(reaching(at));
        me.plans = ans.plans; me.planMs = ms; me.trials = a.trials;
      }
      if (!full) { full = true; for (const l of lives.values()) while (l.kernels < pool.ports.length) l.join(pool.seats(1)[0]); }
      if (!a.plans.length) me.reason = a.reason;
      settled();
    },
    /** All plans, once they are compared. */
    async alternatives(): Promise<Plan[]> { await comparing; return ans.plans; },
    grab(): void { if (!held) t0 = performance.now(); held = true; void live.grab(); },
    get plan() { return plan; },
    get range() { return live.range; },
    get samples() { return live.samples.slice(); },
    get ready(): Promise<void> { return comparing.then(() => live.ready()); },
    /** Stay with plan `i`. Without a choice the first plan leads, and hands over to the next that reaches when pulled past its end. */
    choose(i: number): void { pinned = true; show(ans.plans[i]); },
    async move(d: number): Promise<MoveResult> {
      const t = performance.now();
      at = d;
      if (doubt || failed) {
        if (doubt) live.steer(d);
        const p = plan, gone = failed;
        return { ms: performance.now() - t, d, stopped: false, shown: false, proven: false, kind: 'none', why: failed ? me.reason : 'the first build is under way', plan: plan.label, get part() { return gone ? set.part : p.docAt(d); }, names, wallclock: Date.now(), triangles: 0, changed: 0 };
      }
      if (!pinned && !(plan === ans.plans[0] && live.covers(d))) show(reaching(d));
      const l = live, shown = plan;
      l.steer(d);
      lookAhead(l);
      // a surface that moves is in no sample: the part is built anew for each picture, if that is quick
      const anew = !still(shown, set.sheets), whole = anew && direct < IN_TIME ? rebuilt(front, shown, l.clamp(d), base.errors) : null;
      if (anew) direct = whole ? direct * 0.7 + (performance.now() - t) * 0.3 : direct * 0.95;                  // too slow for now: tried again a little later
      const f = whole ?? await l.sure(await l.frame(d, { props: true }), t + IN_TIME, own, { props: true });
      let tri = 0, changed = 0;
      const drawn = f.kind !== 'none' && f.kind !== 'held' && (!anew || !!whole);
      if (drawn) {
        const m = f.reply.mesh;
        for (const k of ['positions', 'normals', 'triFace', 'edgePts']) if (m?.[k]) { const b = bufferOf(f, m[k]); void new Float32Array(b.buffer, b.byteOffset, m[k].len); }
        tri = (m?.triFace?.len ?? 0); changed = f.reply.changedFaces?.length ?? 0;
      }
      const ms = performance.now() - t;
      if (drawn && f.reply?.faces) names = [...f.reply.faces.map((x: any) => x.id ?? x), ...(whole ? [] : set.sheets)];
      const pl = f.reply?.plane;
      let doc: Doc | undefined;
      const stopped = Math.abs(f.d - d) > 1e-6;
      const number = (k: 'volume' | 'area'): number | undefined => { if (!drawn) return undefined; if (!whole && f.reply[k] === undefined) l.numbers(f); return f.reply[k]; };
      return {
        ms, d: f.d, stopped, shown: drawn, get proven() { return f.proven && !stopped && f.reply.proven !== false; }, kind: f.kind, why: f.reply?.why ?? null, plan: shown.label, get part() { return (doc ??= shown.docAt(f.d)); }, topo: f.reply?.topo, names, get volume() { return number('volume'); }, get area() { return number('area'); },
        planeOffset: pl ? dot(pl.o, n0) : undefined, planeNormal: pl?.n, wallclock: Date.now(), triangles: tri, changed,
      };
    },
    /** A plain rebuild where the drag stopped, corrected when the travel is not proportional to the number. */
    async settle(d?: number): Promise<{ part: Doc; reply: Answer; travel: number | null; ops: unknown[]; plan: string }> {
      if (doubt || (!pinned && !ans.plans[0].can(d ?? at))) await comparing;      // past the end of the first: which one takes over is only known once they are all looked at
      if (!pinned && !failed) show(reaching(d ?? at));
      const x = failed ? 0 : live.clamp(d ?? at);
      if (plan.refine) await plan.refine(x);
      const part = plan.docAt(x), reply = await Promise.race([pool.call({ type: 'regen', tag: 'main', part }), new Promise<Answer>((r) => { const t = setTimeout(() => { set.stuck(); r({ ok: false, error: 'The rebuild took too long.' }); }, 4 * PATIENCE); (t as { unref?(): void }).unref?.(); })]);
      return { part, reply, travel: reply.ok ? travel(face, factsOf(reply.result), x) : null, ops: plan.opsAt(x), plan: plan.label };
    },
    close(): void {
      if (!shut) pool.hold(false);
      shut = true;
      for (const l of lives.values()) l.pause();
      const old = [...shelf(set.all).values()].filter((l) => l.built);
      for (const l of old.slice(0, -KEPT)) { l.close(); set.all.splice(set.all.indexOf(l), 1); }
    },
  };
  return me;
}
const none = (reason: string) => ({ movable: false as const, reason, planMs: 0, plans: [] as Plan[], range: [0, 0] as [number, number], ready: Promise.resolve(), close: () => {} });
