// The pictures of a pull (FrameSource) from the kernel's live frames. The page's own kernel answers with frames; which places are worth
// building, and handing the finished samples over in small pieces, is the solver's LivePull (@kit/live-pull). This file decides what may be
// shown: a picture that is not proven is never passed off as one that is.
import type { BufArray } from '@ck/kernel-client/protocol';
import { LivePull, type Answer, type Plan } from '@kit/live-pull';
import { drawable, type LiveFrame as Known, type Seed } from '../../live-pull/src/live';
import { LATER } from '../../live-pull/src/pool';
import { endReason } from './endReason';
import { uniqueNames } from './mesh';
import type { Planner } from './planner';
import type { FrameChange, FrameSource, KernelReply, LiveFrame, LiveKernel, PullPlan } from './types';

const buf = (v: unknown): BufArray => (v as { data: BufArray }).data;

interface FrameReply {
  kind: 'exact' | 'replay' | 'none'; proven: boolean; err: number | null; why: string | null; frame: number; full: boolean;
  plane?: { o: number[] } | null;
  changedFaces?: number[]; faces?: Array<{ id: string }>; edges?: Array<{ key?: string }>;
  mesh?: Record<'positions' | 'normals' | 'triFace' | 'triCounts' | 'edges' | 'edgeCounts' | 'edgePts', unknown>;
}
/** The page's kernel: it answers at once. */
export interface FrameKernel { /** Goes up when the kernel had to be started again, and `up` says when it is back. */ readonly life?: number; readonly up?: Promise<void>; answer(msg: Record<string, unknown>, block?: Uint8Array): KernelReply }

/** Shown, never as proven, when the samples disagree by no more than this, mm; with more, or when it is not known, held. As the solver does it (live.ts). */
const AGREE = 1e-3;
const doubtful = (f: { proven: boolean; why: string | null; err: number | null }): boolean => !f.proven && f.why === 'the samples disagree' && !((f.err ?? Infinity) <= AGREE);

/** Once the stops are settled, so many samples more that the kernel asks for. */
const MORE = 6;

/** When the hand is at a place that is not proven and the part builds that fast, ms, it is built right there and shown at the next refresh. */
const SURE_MS = 13;

/** The builds far ahead stay this far short of the end: right there two faces often fall together, and such a build took ten times as long. */
const SHY = 0.95;

/** A sample that says only what differs from another one the kernel does not have: the reply itself is fine, but nothing was taken in. */
const refused = (x: unknown): boolean => (x as { ok?: boolean } | undefined)?.ok === false;

export class PullSource implements FrameSource {
  onBetter: (() => void) | null = null;
  readonly stats = { builds: 0, failed: 0, buildMs: 0, frameMs: [] as number[] };
  private feed: LivePull | null = null;
  private closed = false;
  private held = false;
  private want = 0;
  /** Where the hand was before that. */
  private before = 0;
  private since: number | null = null;
  /** Where the picture on screen belongs, when it is a proven one. */
  private shown: number | null = 0;
  private faces: string[] = [];
  private edges: string[] = [];
  private here: number | null = null;
  private tried = new Set<number>();
  /** Why the last picture was not proven, in the kernel's words. */
  why: string | null = null;

  /** A hand is on it, or was not long ago: its builds go before the work done ahead. */
  used = false;
  /** `kept`: closing it only puts it back on the shelf (shelf.ts), with all it has; `end()` is the end. */
  constructor(private readonly front: FrameKernel, private readonly planner: Planner, private readonly plan: PullPlan, private readonly kept = false) {
    void this.start(plan.solver as Plan);
  }

  private async start(plan: Plan): Promise<void> {
    const seeds = await this.planner.seeds(plan), life = this.front.life;
    await this.front.up;
    if (this.closed || life !== this.front.life) return;
    this.life = life;
    const { base, pool, reach } = this.planner, at = base.byId.get(plan.face);
    this.feed = new LivePull({
      front: { call: (m, block): Answer => { const r = this.front.answer(m, block); return { ok: r.ok && !refused(r.result), result: r.result, error: r.error ?? r.trap }; } },
      workers: pool.seats(undefined, this.rank), tell: pool.tell, plan, known: base.errors, seeds, reach, gently: true, most: 160,
      ...(at?.n && at.off !== undefined ? { face: { id: plan.face, n: at.n, off: at.off } } : {}),
      onSample: () => { this.stats.builds++; this.onBetter?.(); }, onFail: (s, e) => this.failed(s, e),
    });
    this.coming = seeds.map((x) => x.s);
    if (this.want) this.scout(this.want > 0 ? 1 : -1);
    if (this.want) this.feed.steer(this.want);
    void (this.held ? this.feed.grab() : this.ahead());
    this.onBetter?.();
    this.begun();
  }
  private life: number | undefined;
  /** Places that brought the page's kernel down. */
  private never = new Set<number>();
  /** The page's kernel was started again and has none of the samples: they are handed over once more. */
  private revive(): void {
    this.feed?.close(); this.feed = null;
    this.since = null; this.tried.clear(); this.known.clear(); this.felt = false;
    this.out = { 1: { busy: false, wall: Infinity }, [-1]: { busy: false, wall: Infinity } } as never;
    void this.start(this.plan.solver as Plan);
  }
  /** A pull goes before everything, one that is pointed at comes next, and one that is only likely last. */
  private rank = (): number => (this.held ? 0 : this.used ? 1 : LATER + 6);
  /** Where a hand can stop (facePull.stopsOf). */
  private stops: number[] = [];
  private known = new Set<number>();
  private surveys = 0;
  private done: Promise<unknown> = Promise.resolve();
  /** The places a hand will stop at, from the nearest outwards, are built as far as the part allows (a build that fails can take ten times as long as one that works), wherever the samples there are do not settle them already. */
  private ahead(): Promise<unknown> {
    if (!this.felt && this.feed) { this.felt = true; this.done = Promise.all([1, -1].map((k) => this.feel(k as 1 | -1))); }
    const line = async (): Promise<void> => {
      this.surveys++;
      for (let d = this.nextStop(); d !== undefined; d = this.nextStop()) { this.tried.add(d); const o = this.out[d > 0 ? 1 : -1]; if (!(await this.place(d, this.rank))) o.wall = Math.min(o.wall, Math.abs(d)); await new Promise((r) => setTimeout(r, 0)); }
      this.surveys--;
    };
    const { pool } = this.planner;
    for (let n = Math.max(1, pool.ports.length - 1) - this.surveys; n > 0; n--) { const l = line(); this.done = Promise.all([this.done, l]); }
    return (this.done = this.done.then(() => { if (!this.closed && !this.held) return this.feed?.hover(MORE); }));
  }
  /** Does it go that way at all? Where no trial has shown it, a build right beside the part as it is tells, before a hand finds out. */
  private async feel(way: 1 | -1): Promise<void> {
    const d = Number(((way * this.planner.reach) / 60).toPrecision(3)), [lo, hi] = this.plan.range;
    if (d <= lo || d >= hi || this.coming.some((s) => s * way > 0) || (await this.place(d, this.rank)) || this.closed) return;
    this.out[way].wall = Math.abs(d);
    this.feed?.refuse(d);
  }
  private felt = false;
  /** Which ways it does not go at all, once that was tried. */
  async shut(): Promise<Array<1 | -1>> { await this.start0; await this.done; return ([1, -1] as const).filter((k) => this.out[k].wall < this.planner.reach / 50); }
  private nextStop(): number | undefined {
    const l = this.feed;
    if (!l || this.closed || !(this.used || this.kept) || this.resting || this.front.life !== this.life) return undefined;
    const [lo, hi] = l.range, way = Math.sign(this.want - this.before), far = (d: number): number => Math.abs(d - this.want) * (this.held && way && (d - this.want) * way < 0 ? 4 : 1);
    const left = this.stops.filter((d) => !this.known.has(d) && !this.tried.has(d) && d > Math.max(lo, -this.out[-1].wall) && d < Math.min(hi, this.out[1].wall)).sort((a, b) => far(a) - far(b));
    for (const d of left) { if (l.samples.length > 1 && this.settles(d)) this.known.add(d); else return d; }
    return undefined;
  }
  /** Whether the samples there are give a proven picture of this place. */
  private settles(d: number): boolean {
    const r = this.front.answer({ type: 'liveFrame', path: this.feed!.path, s: d, mesh: false, props: false });
    return r.ok && !!(r.result as FrameReply | undefined)?.proven;
  }
  private begun: () => void = () => {};
  private readonly start0 = new Promise<void>((r) => { this.begun = r; });
  /** Resolves when the samples worth having ahead are there. */
  async ready(): Promise<void> { await this.start0; await this.done; await this.feed?.ready(); }
  /** Taken off the shelf for a hand. */
  adopt(): void {
    this.used = true; this.resting = false;
    this.planner.pool.wake();
    if (this.feed && this.front.life !== this.life) this.revive(); else if (this.feed) void this.ahead();
  }
  private resting = false;
  /** Where the hand can stop from this view: whole steps of the number. */
  at(stops: number[]): this { this.stops = stops; return this; }

  /** The pull starts: build whatever helps, and nothing else meanwhile. */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    this.planner.pool.hold(on);
    if (on) void this.feed?.grab(); else void this.ahead();
  }
  limits(): [number, number] { return this.feed?.range ?? this.plan.range; }
  aim(d: number): void {
    const way = Math.sign(d - this.want) as 1 | -1 | 0;
    this.before = this.want; this.want = d;
    this.feed?.steer(d);
    // the hand has come to where a build far ahead has failed: from here on the end is looked for
    const w = this.broke[d > 0 ? 1 : -1];
    if (w && Math.abs(d) >= Math.abs(w.s)) this.feed?.refuse(w.s);
    if (way) this.scout(way);
  }

  /** The samples there were from the start: the kernel takes them in piece by piece. */
  private coming: number[] = [];
  /** Builds that are under way or done, far ahead of the hand, each way. */
  private out: Record<'1' | '-1', { busy: boolean; wall: number }> = { 1: { busy: false, wall: Infinity }, [-1]: { busy: false, wall: Infinity } } as never;
  /** The solver's LivePull asks for the places next to the hand. When a build takes as long as the hand needs to get there, they come too late: so one build
   *  is always well ahead. As long as the shape does not change on the way, everything up to it can then be worked out. */
  private scout(way: 1 | -1): void {
    const l = this.feed, o = this.out[way], { far, reach } = this.planner;
    if (!l || o.busy) return;
    const at = this.want * way, last = Math.max(0, ...[...this.coming, ...l.samples].map((s) => s * way)), end = Math.min(o.wall, l.range[way > 0 ? 1 : 0] * way * SHY);
    if (last >= at + reach || last >= end * 0.98) return;
    let s = Math.min(Math.max(at, 0) + far, end);
    // the last build that way failed: half way between what works and there
    if (s === o.wall) s = (last + o.wall) / 2;
    s = Number(s.toPrecision(6));
    if (s - last < reach / 20 || this.tried.has(s * way)) return;
    this.tried.add(s * way);
    o.busy = true;
    void this.place(s * way).then((ok) => { o.busy = false; if (this.closed) return; if (!ok) o.wall = Math.min(o.wall, s); this.scout(way); });
  }
  /** Build the part at this travel and hand it to the frames. False when it does not build that way. */
  private async place(d: number, rank?: () => number): Promise<boolean> {
    const t0 = performance.now(), known = this.planner.base.errors;
    let x: Seed | null = null;
    try { x = (this.plan.solver as Plan).can(d) ? await this.planner.sample(this.plan.docAt(d), rank) : null; } catch { /* past what the numbers allow */ }
    if (this.closed) return false;
    this.stats.buildMs = performance.now() - t0;
    if (!x || x.errors.some((e) => !known.includes(e))) { this.stats.failed++; this.failed(d, x?.errors ?? []); return false; }
    this.feed?.seed({ s: d, ...x });
    return true;
  }

  /** What is wrong with the part past the end of the range, nearest first, each way. */
  private broke: Partial<Record<'1' | '-1', { s: number; errors: string[] }>> = {};
  private failed(s: number, errors: string[]): void {
    const w = s > 0 ? 1 : -1, old = this.broke[w], fresh = errors.filter((e) => !this.planner.base.errors.includes(e));
    if ((!old || Math.abs(s) < Math.abs(old.s))) this.broke[w] = { s, errors: fresh };
  }
  ended(way: 1 | -1): boolean { return this.feed?.ended(way) ?? false; }
  wall(way: number): string | undefined { const b = this.broke[way > 0 ? 1 : -1]; return b?.errors.length ? endReason(this.planner.part, b.errors) : undefined; }

  frame(d0: number, guess: boolean): LiveFrame {
    const none: LiveFrame = { d: d0, kind: 'none', err: Infinity, change: null }, l = this.feed;
    if (!l || this.closed) return none;
    if (this.front.life !== this.life) { this.revive(); return none; }
    const d = l.clamp(d0), f = this.ask(d);
    if (f?.proven) { this.shown = d; return this.picture(d, f, f.kind === 'exact' ? 'built' : 'between'); }
    void this.build(d);
    // the nearest place that was really built, when it is closer to the hand than what is on screen: the part follows in steps instead of standing still
    const near = l.samples.reduce<number | null>((b, s) => (b === null || Math.abs(s - d) < Math.abs(b - d) ? s : b), null);
    if (near !== null && (this.shown === null || Math.abs(near - d) < Math.abs(this.shown - d))) {
      const g = this.ask(near);
      if (g?.proven && g.kind === 'exact') { this.shown = near; return this.picture(near, g, 'near'); }
    }
    // drawn lighter only when what is on screen lies far from the hand: changing between the two would flicker
    if (f && guess && f.err !== null && (this.shown === null || Math.abs(this.shown - d) > this.planner.reach / 2)) { this.shown = null; return this.picture(d, f, 'guess'); }
    return none;
  }

  /** The only place where a picture is asked for, always in two steps. */
  private ask(s: number): FrameReply | null {
    const id = (this.plan.solver as Plan).face, msg = { type: 'liveFrame', path: this.feed!.path, s, face: id };
    // first without the picture, which takes a moment only: the kernel can run for ever drawing a shape that is broken
    if (this.never.has(s)) return null;
    const q = this.front.answer({ ...msg, mesh: false }), v = q.result as FrameReply | undefined;
    if (q.trap) this.never.add(s);
    if (!v || v.kind === 'none') return null;
    this.why = v.why;
    if (!drawable(v) || doubtful(v) || (!v.proven && this.astray(v, s))) return null;
    const r = this.front.answer({ ...msg, ...(this.since !== null ? { since: this.since } : {}) });
    if (r.ms !== undefined) { this.stats.frameMs.push(r.ms); if (this.stats.frameMs.length > 2000) this.stats.frameMs.shift(); }
    if (r.trap) this.never.add(s);
    const f = r.ok ? (r.result as FrameReply) : null;
    if (!f || f.kind === 'none' || !f.mesh) return null;
    this.why = f.why;
    if (!drawable(f) || doubtful(f)) return null;
    if (f.proven && f.kind !== 'exact' && insideOut(buf(f.mesh.positions) as Float32Array, buf(f.mesh.normals) as Float32Array) > this.planner.base.size ** 2 * 1e-6) { f.proven = false; this.why = 'triangles turned inside out'; }
    return f;
  }
  /** The pulled face is not even where the hand is: this picture belongs to another place. */
  private astray(f: FrameReply, s: number): boolean {
    const w = this.planner.base.byId.get((this.plan.solver as Plan).face), o = f.plane?.o;
    return !!w?.n && w.off !== undefined && !!o && Math.abs(o[0] * w.n[0] + o[1] * w.n[1] + o[2] * w.n[2] - w.off - s) > 1e-3;
  }

  /** No proven picture where the hand is: build the part right there, one at a time. */
  private async build(d: number): Promise<void> {
    if (this.here !== null || this.tried.has(d) || !this.held || !this.feed || this.feed.samples.includes(d)) return;
    const l = this.feed, from = performance.now();
    this.here = d; this.tried.add(d);
    // a part that builds fast is taken in whole at once, so that the next refresh has it; else it comes in pieces like the others
    const f: Known = { d, kind: 'none', proven: false, reply: null };
    if (l.quick < SURE_MS) await l.sure(f, from + SURE_MS, this.planner.pool.seats(1, this.rank)[0], { mesh: false }); else if (!(await this.place(d)) && !this.closed) this.feed?.refuse(d);
    this.here = null;
  }

  private picture(d: number, f: FrameReply, kind: LiveFrame['kind']): LiveFrame {
    this.since = f.frame;
    return { d, kind, err: f.err ?? (f.proven ? 0 : Infinity), change: this.changeOf(f) };
  }

  private changeOf(f: FrameReply): FrameChange {
    const m = f.mesh!, c: FrameChange = { faces: [], edges: [] };
    if (f.full) {
      c.full = true;
      if (f.faces) this.faces = uniqueNames(f.faces.map((x) => x.id), 'face');
      if (f.edges) this.edges = uniqueNames(f.edges.map((x) => x.key), 'edge');
    }
    const p = buf(m.positions) as Float32Array, n = buf(m.normals) as Float32Array, tris = buf(m.triCounts);
    let at = 0;
    (f.changedFaces ?? []).forEach((face, i) => {
      const len = tris[i] * 9;
      if (len) c.faces.push({ name: this.faces[face], positions: p.subarray(at, at + len), normals: n.subarray(at, at + len) });
      else (c.gone ??= {}).faces = [...(c.gone.faces ?? []), this.faces[face]];
      at += len;
    });
    const which = buf(m.edges), counts = buf(m.edgeCounts), pts = buf(m.edgePts);
    let q = 0;
    for (let i = 0; i < which.length; i++) {
      const k = counts[i], seg = new Float32Array(Math.max(0, k - 1) * 6);
      for (let j = 0; j + 1 < k; j++) for (let t = 0; t < 6; t++) seg[j * 6 + t] = pts[(q + j) * 3 + t];
      c.edges.push({ name: this.edges[which[i]], segments: seg });
      q += k;
    }
    return c;
  }

  rewind(): void { this.since = null; this.shown = 0; this.want = 0; this.before = 0; }

  close(): void {
    if (!this.kept) { this.end(); return; }
    this.hold(false);
    this.feed?.pause(); this.resting = true;
    this.rewind();
    this.used = false; this.onBetter = null;
  }
  end(): void {
    if (this.closed) return;
    this.hold(false);
    this.begun();
    this.closed = true;
    this.feed?.close();
  }
}

/** The area of the triangles whose corners run against their own normals. Points carried over right can still leave a triangle inside out where a
 *  rounded rim shrank: a corner of the face would be drawn over its neighbour. */
export function insideOut(p: Float32Array, n: Float32Array): number {
  let area = 0;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    if (x * n[i] + y * n[i + 1] + z * n[i + 2] < 0) area += Math.hypot(x, y, z) / 2;
  }
  return area;
}

/** Whether this kernel has the live requests (an older one answers with an error, and plain rebuilds are used instead). */
export async function hasLiveFrames(k: LiveKernel): Promise<boolean> {
  const r = await k.request({ type: 'liveNeed', path: 'probe', lo: -1, hi: 1, s: 0 });
  return r.ok && Array.isArray((r.result as { need?: unknown } | undefined)?.need);
}
