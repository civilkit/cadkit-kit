// Feeding a drag: a pool of kernels builds the part at a few travels, the front kernel shows any travel in between (kernel requests live*).
import type { Facts } from './facts';
import type { Doc, Plan, V3 } from './types';
import { ONLY_SHEETS } from './whole';

/** An answer with its binary part, when the caller needs it. */
export interface Answer { ok: boolean; result?: any; error?: string; bytes?: Uint8Array }
export interface Port {
  /** `block`: the bytes of a sample, for a `liveImport`. */
  call(msg: Record<string, unknown>, block?: Uint8Array): Promise<Answer>;
  /** Builds a part and hands out the finished sample, made whole in the worker. Without it, `makeSample` asks step by step. `like`: a path
   * of that kernel with samples of the same shape; the block then holds only what differs. */
  make?(part: Doc, like?: string): Promise<Seed | null>;
  /** Builds a part and says what its faces are, with the sample; the reply itself stays in the worker. */
  look?(part: Doc): Promise<{ facts: Facts | null; seed: Seed | null }>;
  /** Shared with others: the kernel is only got when it is free, and given back. What to build is chosen then, not before. */
  take?(): Promise<{ port: Port; back(): void }>;
  /** The sample of the part as it lies there: blocks of the same structure made after it hold only what differs (2 to 40 kB in place of megabytes). */
  base?(block: Uint8Array): void;
  close?(): void;
}
/** The kernel that shows frames. In the page it may answer at once (same thread) or later (a worker). */
export interface Front { call(msg: Record<string, unknown>, block?: Uint8Array): Answer | Promise<Answer> }

export interface LiveFrame {
  d: number;
  /** `held`: the kernel had only a wrong picture for this place; keep the last one. */
  kind: 'exact' | 'replay' | 'none' | 'held';
  proven: boolean;
  /** The kernel's frame reply: changed faces, mesh buffers (decode with `bytes`). */
  reply: any;
  bytes?: Uint8Array;
}

/** A finished sample: the block of `liveExport`, ready for `liveImport`. */
/** A place where the kernel expects the structure to change, and how far from it a sample is useful. */
interface Turn { s: number; margin: number }
export interface Seed { errors: string[]; data: Uint8Array; /** Which structure it has (faces, edges and how they meet). */ topo?: string }

let made = 0;
/** One sample by the kernel's own requests. The mesh and the checks come with it, so the front kernel has little left to do. */
export function sampleBy(call: (msg: Record<string, unknown>) => Answer, part: Doc, like?: string): Seed | null {
  const path = `made${++made}`, a = call({ type: 'liveSample', path, s: 0, part, ...(like ? { like } : {}) });
  const x = a.ok && a.result?.ok !== false ? call({ type: 'liveExport', path, s: 0, mold: true }) : null;
  call({ type: 'liveClose', path });
  return x?.ok && x.bytes && x.result?.ok !== false ? { errors: a.result.errors ?? [], data: blockOf(x).slice(), topo: a.result.topo } : null;
}
/** A part that does not build still comes back as a sample, with its errors. Nothing at all means the kernel did not get to it (a worker that stopped,
 *  a block it refused): that says nothing about the part, and one such answer would end the pull right there for good. So it is asked once more, whole. */
export async function makeSample(p: Port, part: Doc, like?: string): Promise<Seed | null> {
  return (await oneSample(p, part, like)) ?? oneSample(p, part);
}
async function oneSample(p: Port, part: Doc, like?: string): Promise<Seed | null> {
  if (p.make) return p.make(part, like);
  const path = `made${++made}`, a = await p.call({ type: 'liveSample', path, s: 0, part, ...(like ? { like } : {}) });
  const x = a.ok && a.result?.ok !== false ? await p.call({ type: 'liveExport', path, s: 0, mold: true }) : null;
  await p.call({ type: 'liveClose', path });
  return x?.ok && x.bytes && x.result?.ok !== false ? { errors: a.result.errors ?? [], data: blockOf(x).slice(), topo: a.result.topo } : null;
}

export interface LiveOptions {
  front: Front;
  workers: Port[];
  plan: Plan;
  /** Errors the part already has (`feature:code`); a sample with others marks the end of the range. */
  known?: string[];
  /** The part has surface bodies and none of them moves: the picture is complete without them. */
  still?: boolean;
  /** Says something to every kernel that builds: they get the first sample of each shape, so later blocks only hold what differs. */
  tell?(msg: Record<string, unknown>, block?: Uint8Array): void;
  /** Made before anybody pulls: its work waits while this says so. */
  wait?(): boolean;
  /** Samples that exist already (from the trials of the plan), by travel. The one the others were made after (`Pool.base`) comes first. */
  seeds?: Array<{ s: number } & Seed>;
  /** The front kernel answers at once and may build a part itself when the picture waits for it. */
  direct?: boolean;
  /** The front kernel shares a thread with the page: the first samples are also handed over in pieces, so the first picture comes a moment after the start. */
  gently?: boolean;
  /** How far around the pointer to have samples ready, mm. */
  reach?: number;
  /** Builds take long and nothing is known yet: one on each side at once, the next where the hand goes, as far as `reach`. Often the structure right
   * beside 0 is another one than at 0, and then a picture needs two samples on the side of the hand. */
  slow?: boolean;
  /** Stop after this many samples (default 80). */
  most?: number;
  /** The pulled face where it lies now, to tell a frame that has it in the wrong place: such a frame is not shown (`held`). */
  face?: { id: string; n: V3; off: number };
  /** Called when a new sample arrives, so an idle picture can be drawn again. */
  onSample?(s: number): void;
  /** Called when the part does not build at `s`, with what is wrong there (`feature:code`). */
  onFail?(s: number, errors: string[]): void;
}

let serial = 0;
/** Work for the front kernel is cut into pieces of about this long, ms. */
const PIECE = 2;
/** The same while there is no picture yet. */
const START = 8;
/** A change of structure is looked for until it is known to this part of the window. */
const NEAR = 1e-3;
/** Samples are never closer to each other than this, mm. */
const CLOSE = 1e-6;
/** After a move the pieces may go on for this long, ms: the next pointer event comes 16 ms after the last. */
const ROOM = 6;
/** Volume and area need no integral when the samples tell them this well, as a share of them. The bound of the kernel is nearly reached (an area off by
 * 9.4e-6 where it said 9.3e-6, hobby servo), so it has to be as small as the error allowed. */
export const SAME = 5e-7;
/** A build on this thread may end so much later than one that is waited for, ms: nothing is left to do after it. */
const HASTE = 2;
/** What the kernel says of a frame that is not proven though its shape passed every check: only the samples are too few or too far off. With any other
 * word, a new one too, the shape is broken, and its picture must not even be asked for: the kernel can run for ever drawing it. */
const WHOLE = ['the structure changes near here', 'no third sample', 'the samples lie evenly', 'the samples disagree'];
/** May the picture of this frame be asked for? `v` is the answer to the same request with `mesh: false`. */
export const drawable = (v: { proven?: boolean; why?: string | null }): boolean => !!v.proven || WHOLE.includes(v.why ?? '');
/** Shown, never as proven, when the samples disagree by no more than `AGREE` (`err`, mm). On a tapered boss the points of 64 such pictures were
 * within 4e-5 mm of the rebuild, and the area within 1.7e-6 of it; above that 54 of 56 frames of other pulls were off by more than 1e-6. */
const DOUBTFUL = 'the samples disagree', AGREE = 1e-3;
const doubtful = (v: { why?: string | null; err?: number }): boolean => v.why === DOUBTFUL && !((v.err ?? Infinity) <= AGREE);
/** A frame of a kernel on this thread, its picture only when it may be asked for. */
export function safeFrame(call: (msg: Record<string, unknown>) => Answer, msg: Record<string, unknown>): Answer {
  const a = call({ ...msg, mesh: false });
  return a.ok && a.result && a.result.kind !== 'none' && drawable(a.result) ? call(msg) : a;
}
const round = (s: number): number => Math.round(s * 1e9) / 1e9;

export class LivePull {
  readonly path = `pull${++serial}`;
  readonly plan: Plan;
  /** Where builds failed, each way. */
  private ends: [number, number] = [-Infinity, Infinity];
  /** Samples in the front kernel, sorted. */
  samples: number[] = [];
  /** Travels that did not build. */
  bad: number[] = [];
  built = 0;
  private at = 0;
  private next = 0;
  private then = 0;
  private speed = 0;
  /** Where the hand was in the last moments: time and travel. */
  private trail: Array<[number, number]> = [];
  /** How long a sample takes, ms. */
  took = 60;
  private lo = 0;
  private hi = 0;
  private busy = new Set<Port>();
  private asked = new Set<number>();
  private since = 0;
  private limit = 0;
  /** No more samples than this while it is not certain that the plan is the right one. */
  cap = Infinity;
  private closed = false;
  private again = false;
  private idle: Array<() => void> = [];

  constructor(private readonly o: LiveOptions) {
    this.plan = o.plan;
    this.around(0);
    for (const x of o.seeds ?? []) this.seed(x);
  }

  /** Puts a finished sample in the front kernel. */
  seed(x: { s: number } & Seed): void {
    if (this.asked.has(x.s) || x.errors.some((e) => !(this.o.known ?? []).includes(e))) return;
    this.asked.add(x.s);
    this.accept(x.s, x, true, !this.o.gently && this.inside < 2);
  }
  /** A sample that somebody else is building. */
  offer(s: number, seed: Promise<Seed | null | undefined>): void {
    if (this.asked.has(s)) return;
    this.asked.add(s);
    void seed.catch(() => null).then((x) => {
      if (this.closed) return;
      if (x && !x.errors.some((e) => !(this.o.known ?? []).includes(e))) this.accept(s, x, true, false); else { this.o.onFail?.(s, x?.errors ?? []); this.stopAt(s); this.later(); }
    });
  }
  private accept(s: number, x: Seed, like: boolean, now: boolean): void {
    if (x.topo) this.shapes.set(s, x.topo);
    this.take(s, x.data, like, now);
  }
  /** Hands a sample to the front kernel: at once, or in pieces of about 2 ms. */
  private take(s: number, data: Uint8Array, like = false, now = false): void {
    // two are enough for the first picture: until they are in there is nothing to hold up, so their pieces are larger
    const msg = { type: 'liveImport', path: this.path, s, budgetMs: PIECE };
    let first = true;
    const step = (): Answer | Promise<Answer> => { const a = this.o.front.call(this.inside < 2 ? { ...msg, budgetMs: START } : msg, first ? data : undefined); first = false; return a; };
    /** One piece; true when there is more to do. */
    const piece = async (): Promise<boolean> => after(await step());
    const after = (a: Answer): boolean => {
      if (this.closed) return false;
      // a block the kernel refuses (`noMold`) comes back as ok with a result that is not
      const took = a.ok && a.result?.ok !== false;
      if (took && a.result?.done === false) return true;
      if (took) {
        if (a.result?.fresh) { this.molds.push({ s, data }); this.spread(); }
        if (a.result?.topo) this.shapes.set(s, a.result.topo);
        this.inside++;
        this.add(s);
      } else if (like) this.once(s);
      return false;
    };
    if (now) {
      const a = this.o.front.call({ type: 'liveImport', path: this.path, s }, data);
      if (a instanceof Promise) { this.taking++; void a.then((r) => { this.taking--; after(r); this.later(); }); } else after(a);
      return;
    }
    this.inbox.push(piece);
    this.later();
  }
  /** The first sample of each structure, for the kernels that build; they need none before the face is pulled. */
  private molds: Array<{ s: number; data: Uint8Array }> = [];
  private spread(): void { if (this.limit) for (const m of this.molds.splice(0)) this.o.tell?.({ type: 'liveImport', path: this.like, s: m.s }, m.data); }
  /** Samples that pictures in between are made from. */
  private inside = 0;
  /** Whole samples on their way into a front kernel in a worker. */
  private taking = 0;
  /** Which structure each sample has, as the front kernel names it. */
  private shapes = new Map<number, string>();
  /** The front kernel no longer knows the shape a small block refers to: once more, whole. */
  private once(s: number): void { this.asked.delete(s); this.whole.add(s); this.quiet = ''; this.later(); }
  private whole = new Set<number>();
  /** The path in the building kernels with one sample of each shape. */
  private get like(): string { return 'like-' + this.path; }
  private add(s: number): void {
    if (!this.samples.includes(s)) { this.samples.push(s); this.samples.sort((p, q) => p - q); }
    if (s && this.bad.length) this.halve(s > 0 ? 1 : 0);
    this.o.onSample?.(s);
  }

  /** The face is only pointed at: build up to `n` samples in the middle and wait. */
  hover(n = 12): Promise<void> { this.limit = n; this.spread(); return this.pump(); }
  /** The drag starts: build whatever is useful. */
  grab(): Promise<void> { this.limit = this.o.most ?? 80; this.grabbed ||= performance.now(); this.spread(); return this.pump(); }
  private grabbed = 0;
  get kernels(): number { return this.o.workers.length; }
  /** One more kernel to build with: nothing else needs it any longer. */
  join(w: Port): void { this.o.workers.push(w); if (this.limit) this.later(); }
  /** Another plan is on screen: start nothing new. */
  pause(): void { this.limit = 0; }
  /** Where the pointer is now; the next samples are chosen for it. The latest call wins. */
  steer(d: number): void {
    // from where the hand was up to 80 ms ago: after a step that took long the next events come right after each other, and two of them tell nothing
    const t = performance.now();
    if (t - this.then > 200) { this.trail = []; this.speed = 0; }
    this.then = t;
    this.trail.push([t, d]);
    while (this.trail.length > 2 && t - this.trail[1][0] > 80) this.trail.shift();
    const [t0, d0] = this.trail[0];
    if (t - t0 > 10) this.speed = (d - d0) / (t - t0);
    this.at = this.clamp(d);
    this.hand = d;
    // a sample that starts now is there after about `took`: look where the pointer will be
    this.next = this.clamp(d + this.speed * Math.min(800, this.took));
    this.around(this.next);
    this.moved = t;
    this.soon(0);                                                // after the picture, not before it
  }
  /** Where the hand will be in `ms`, as it moves now; not clamped. */
  heading(ms: number): number { return this.hand + this.speed * ms; }
  /** Takes over a hand that is moving already, at `d`. */
  follow(l: LivePull, d = l.hand): void {
    this.speed = l.speed; this.then = l.then; this.trail = l.trail.slice(); this.moved = l.moved; this.hand = d;
    this.at = this.clamp(d);
    this.next = this.clamp(d + this.speed * Math.min(800, this.took));
    this.around(this.next);
  }
  private moved = -1e9;
  private hand = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private due = 0;
  /** Finished samples that wait for a quiet moment. */
  private inbox: Array<() => Promise<boolean>> = [];
  /** Work for the front kernel goes one piece at a time: right after a move, when the next pointer event is furthest away; without moves, one after
   * the other with the event loop let in between. */
  private soon(ms: number): void {
    const t = performance.now() + ms;
    if (this.timer !== undefined && this.due <= t) return;
    clearTimeout(this.timer);
    this.due = t;
    this.timer = setTimeout(() => { this.timer = undefined; void this.slice(); }, ms);
  }
  private async slice(): Promise<void> {
    if (this.closed) return;
    for (const f of this.waiting.splice(0)) f();
    if (!this.limit && this.o.wait?.()) { this.soon(100); return; }
    const t = performance.now();
    let did = false;
    while (this.inbox.length && performance.now() - t < PIECE) { const p = this.inbox[0]; if (!(await p())) this.inbox.splice(this.inbox.indexOf(p), 1); did = true; }
    if (did) this.later(); else await this.pump();
    this.rest();
  }
  /** The next piece: with the pointer moving there is room for a few after a move; then it waits for the next move, or a little longer should none come. */
  private later(): void { const t = performance.now() - this.moved; this.soon(this.samples.length > 1 && t > ROOM && t < 40 ? 24 : 0); }
  private rest(): void { if (this.settled()) { const l = this.idle; this.idle = []; for (const f of l) f(); } }
  /** The window and samples for which the kernel wanted nothing more. */
  private quiet = '';
  /** The travel allowed, narrowed as builds fail near an end. */
  get range(): [number, number] {
    const own = (i: 0 | 1): number => (this.stopped[i] ? (i ? this.hi : this.lo) : this.plan.range[i]);
    return [Math.max(this.ends[0], own(0)), Math.min(this.ends[1], own(1))];
  }
  clamp(d: number): number {
    const x = Math.min(this.ends[1], Math.max(this.ends[0], d));
    if (this.covers(x)) return x;
    if (this.stopped[1] && x > this.hi) return this.hi;
    if (this.stopped[0] && x < this.lo) return this.lo;
    if (this.plan.can(x)) return x;
    // the last place the numbers allow, to a thousandth of the way: each try can be a solve of the sketch
    let ok = 0, no = x;
    for (let i = 0; i < 10; i++) { const m = (ok + no) / 2; if (this.plan.can(m)) ok = m; else no = m; }
    return ok;
  }
  /** A place for a sample near `d`: while it is not known how far the plan goes, the window is far enough and costs no solves. */
  private spot(d: number): number { return this.plan.known === false && this.hi > this.lo ? Math.min(this.hi, Math.max(this.lo, d)) : this.clamp(d); }
  /** Did every build up to `d` work so far? */
  allows(d: number): boolean { return d >= this.ends[0] && d <= this.ends[1]; }
  /** Is `d` in the window that samples are made for? */
  covers(d: number): boolean { return d >= this.lo && d <= this.hi; }

  private around(d: number): void {
    const r = this.o.reach ?? 10;
    // the window grows in whole steps, so samples are not thrown about by every pointer event
    const none = this.lo === this.hi;
    const more = (i: 0 | 1): number => (this.loose[i] ? (this.plan.known === false ? 0 : 2 * r) : r / 2);        // a loose end is set right as soon as that is cheap
    if (none || (d - more(0) < this.lo && !this.stopped[0])) this.lo = this.end(d - r, 0, d);
    if (none || (d + more(1) > this.hi && !this.stopped[1])) this.hi = this.end(d + r, 1, d);
  }

  /** The window cannot grow further that way. */
  private stopped = [false, false];
  /** The window ends short of where the face can go: how far that is was not known yet, and finding out there and then would hold up the hand. */
  private loose = [false, false];
  private end(d: number, i: 0 | 1, from: number): number {
    this.loose[i] = false;
    if (this.plan.known === false && !this.plan.can(d)) for (const k of [0.6, 0.35, 0.15]) {
      const x = round(from + (d - from) * k);
      if (this.plan.can(x)) { this.loose[i] = true; return x; }
    }
    const x = this.clamp(d);
    this.stopped[i] = Math.abs(x - d) > 1e-12;
    return this.stopped[i] ? (i ? Math.floor(x * 1e6) : Math.ceil(x * 1e6)) / 1e6 : x;      // on the grid of the samples, inside the range
  }

  /** Resolves when nothing more is worth building. */
  ready(): Promise<void> { return this.settled() ? Promise.resolve() : new Promise((r) => this.idle.push(r)); }
  private settled(): boolean { return this.closed || (!this.busy.size && !this.taking && !this.inbox.length && this.timer === undefined); }

  /** Puts the kernels that are free to work. */
  private async pump(): Promise<void> {
    this.again = false;
    for (const w of this.o.workers) if (!this.busy.has(w) && !this.closed && this.built + this.busy.size < Math.min(this.limit, this.cap)) { this.busy.add(w); void this.fill(w); }
  }
  private async fill(w: Port): Promise<void> {
    const { port, back } = w.take ? await w.take() : { port: w, back: () => {} };
    const s = this.closed || !this.limit ? undefined : await (this.line = this.line.then(() => this.wanted()));
    if (s !== undefined) await this.sample(port, s);
    back();
    this.busy.delete(w);
    if (s !== undefined || this.again) this.later(); else this.rest();
  }
  /** How long the kernel thinks about where a sample is wanted, ms. */
  private asking = 0;
  /** When the hand moves: just after the next move, when there is the most time for something long. */
  private turn(): Promise<void> {
    const t = performance.now() - this.moved;
    return this.samples.length > 1 && t > ROOM && t < 40 ? new Promise((r) => { this.waiting.push(r); this.soon(24); }) : Promise.resolve();
  }
  private waiting: Array<() => void> = [];
  /** One choice at a time. */
  private line: Promise<number | undefined> = Promise.resolve(undefined);

  /** Is there a sample at `s` already, or as good as there? Two of them 1e-9 mm apart make the kernel's volume wrong by some 1e-6 of it a long way off
   * (dovetail joint, side of the slot), and the second one says nothing new. */
  private beside(s: number): boolean { for (const q of this.asked) if (Math.abs(q - s) < CLOSE) return true; return false; }

  /** The next travel to build, or nothing. It counts as asked for from then on. */
  private async wanted(): Promise<number | undefined> {
    const way = Math.sign(this.speed), have = this.samples, open = this.asked.size - have.length - this.bad.length;
    const take = (s: number): number => { this.asked.add(s); return s; };
    // both sides are known and the hand has not moved yet: in a moment it tells where to build
    const wait = this.grabbed ? 200 - (performance.now() - this.grabbed) : 0;
    if (!way && wait > 0 && have[0] < 0 && have[have.length - 1] > 0) { this.soon(wait); return undefined; }      // should it stay still, go on then
    // (travels are rounded, the ends of the window are not: the very end counts as inside)
    const free = (s: number): boolean => !this.beside(s) && s >= this.lo - 2e-9 && s <= this.hi + 2e-9;
    const now = `${this.lo} ${this.hi} ${have.length}`;
    if (now === this.quiet && this.unsure === undefined) return undefined;
    const w = this.hi - this.lo;
    // what the hand has left behind it does not need, unless it turns round
    const gone = (s: number): boolean => way !== 0 && (s - this.at) * way < -w * 0.01;
    // nobody knows yet which way the hand will go: a sample on each side before anything else
    if (!way) for (const k of [1, -1]) {
      const s = round(this.spot(k * w * 0.1));
      if (s * k > 0 && free(s) && ![...this.asked].some((q) => q * k > 0)) return take(s);
    }
    if (this.o.slow && this.asked.size < 6) {
      if (!way && wait > 0) { this.soon(Math.min(wait, 20)); return undefined; }
      const side = [...this.asked].filter((q) => q * way > 0), s = round(this.spot(way * (this.o.reach ?? 10)));
      if (way && side.length === 1 && Math.abs(s) > 1.5 * Math.abs(side[0]) && free(s)) return take(s);
      if (!way) for (const x of [this.o.reach ?? 10, -0.8 * (this.o.reach ?? 10)].map((q) => round(this.spot(q)))) if (free(x) && [...this.asked].filter((q) => q * x > 0).length === 1) return take(x);
    }
    // the hand is past a place that could not be built: all kernels look for the last one that can
    const end = this.verge();
    if (end !== undefined) return take(end);
    // nothing known ahead: first a place well ahead of the hand, so that all before it lies between two samples
    // (not where the numbers themselves end: there it often breaks, a wall of no thickness)
    const edge0 = this.stopped[way > 0 ? 1 : 0] ? (way > 0 ? this.hi : this.lo) : Infinity * way, ahead = this.next + way * w * 0.15;
    const far = round(this.spot(Math.abs(ahead) > Math.abs(edge0 * 0.7) && Math.abs(this.next) <= Math.abs(edge0) ? edge0 * 0.7 : ahead));
    if (way && free(far) && far * way > 0 && ![...this.asked].some((s) => s * way > 0 && (s - Math.min(far * way, this.next * way) * way) * way >= 0 && !this.bad.includes(s))) return take(far);
    if (this.asking > PIECE) await this.turn();
    // a hand at rest leaves time for every sample that helps; a moving one needs this thread
    let clear = way && performance.now() - this.moved < 60 ? await this.clear(way, w) : undefined;
    if (clear === false && !open) clear = undefined;                // looking takes a while here: no kernel waits for that
    if (clear === true) {                                            // all known up to the last sample: one more behind it before the hand gets there
      const last = way > 0 ? have[have.length - 1] : have[0], on = round(this.spot(last + way * w * 0.2));
      if (!open && Math.abs(last - this.next) < w * 0.2 && free(on) && (on - last) * way > w * 0.02) return take(on);
    }
    if (typeof clear === 'boolean') { if (clear) this.soon(60); else this.again = true; return undefined; }     // each move looks again anyway
    const t0 = performance.now(), a = await this.o.front.call({ type: 'liveNeed', path: this.path, lo: this.lo, hi: this.hi, s: this.next, budgetMs: PIECE });
    this.asking += (performance.now() - t0 - this.asking) * 0.3;
    this.turns = ((a.result?.change ?? []) as Turn[]).filter((c) => !gone(c.s));
    // two of one structure where the hand will be, unless there are some: a picture needs that much
    const count = new Map<string, number>();
    for (const t of this.shapes.values()) count.set(t, (count.get(t) ?? 0) + 1);
    const main = have.filter((s) => (count.get(this.shapes.get(s) ?? '') ?? 2) > 1), l = main.filter((s) => s <= this.next).pop(), r = main.find((s) => s >= this.next);
    if (this.shapes.size && !main.some((s) => Math.abs(s - this.next) < w * 0.08) && !(l !== undefined && r !== undefined && this.shapes.get(l) === this.shapes.get(r)))
      for (const x of [this.next, this.next + (way || 1) * w * 0.04, this.next + (way || 1) * w * 0.02].map((q) => round(this.spot(q)))) if (free(x) && ![...this.asked].some((q) => Math.abs(q - x) < w * 0.01)) return take(x);
    // a change of structure ahead of the hand: closed in on from both sides before the hand is there, by all kernels at once
    const edge = this.edge(free, gone, w);
    if (edge !== undefined) return take(edge);
    // the kernel does not know where the hand goes: the nearest to where it will be first
    const off = (s: number): number => Math.abs(s - this.next);
    // (what lies before `clear` is proven)
    const need = ((a.result?.need ?? []) as number[]).map(round).filter((s) => free(s) && !gone(s) && (clear === undefined || (s - clear) * way > 0)).sort((x, y) => off(x) - off(y));
    // not next to one that is being built: it may say all there is to know
    const step = Math.min(w / 40, way ? Math.abs(way > 0 ? this.hi : this.lo) / 8 : w);
    const apart = (s: number): boolean => [...this.asked].every((q) => have.includes(q) || Math.abs(q - s) > step);
    const s = need.find((x) => !open || apart(x)) ?? (open > 0 ? (clear !== undefined ? [0, 0.5, 1, 2].map((k) => clear + (k * way * w) / 12) : [0, this.next, this.next + w / 8, this.next - w / 5, this.next + w * 0.3, this.next - w * 0.35]).map(round).find((x) => free(x) && !gone(x) && [...this.asked].every((q) => Math.abs(q - x) > w / 40)) : need[0]);
    if (s !== undefined) return take(s);
    // the kernel wants nothing more and yet the picture at the hand cannot be shown: a build where the hand will be
    const here = round(this.spot(this.next));
    if (this.unsure !== undefined && free(here) && ![...this.asked].some((q) => Math.abs(q - here) < w * NEAR)) return take(here);
    if (a.result?.done === false) this.again = true;
    else if (!open) this.quiet = now;
    return undefined;
  }

  /** Travels where a picture was proven, or would have been. */
  private lit: number[] = [];
  /** One where it was not, with `n` samples. */
  private dark: { s: number; n: number } | undefined;
  /** Is every picture on the way ahead proven already? Then another sample is work for nothing, on this thread too: true. False: not all of it is
   * looked at yet, there is more next time. A travel: all before it is proven, so samples are only of use from there on.
   * Undefined: the next place that is not proven is near, or the last picture could not be shown. */
  private async clear(way: number, w: number): Promise<boolean | number | undefined> {
    const have = this.samples, step = w / 12, t = performance.now();
    if (this.unsure !== undefined || have.length < 3) return undefined;
    const from = this.at, to = way < 0 ? have[0] : have[have.length - 1], n = Math.ceil(Math.abs(to - from) / step);
    for (let i = 0; i <= n; i++) {
      const s = round(from + ((to - from) * i) / Math.max(1, n));
      if (this.lit.some((q) => Math.abs(q - s) < step * 0.6)) continue;
      const dark = this.dark?.n === have.length && Math.abs(this.dark.s - s) < step * 0.6;
      if (!dark && performance.now() - t > PIECE) return false;
      const a = dark ? undefined : await this.o.front.call({ type: 'liveFrame', path: this.path, s, mesh: false, ...(this.o.face ? { face: this.o.face.id } : {}) });
      if (!a?.ok || !a.result?.proven) { if (!dark) this.dark = { s, n: have.length }; return Math.abs(s - this.next) > w / 8 ? round(s - way * step * 0.5) : undefined; }
      this.lit.push(s);
    }
    return true;
  }

  /** Where the last picture was held. */
  private unsure: number | undefined;
  private turns: Turn[] = [];
  /** The next place to look for a change of structure: the middle of the largest piece, not yet asked for, between two samples of different
   * structure. Changes ahead come first; one the hand will not reach soon has to wait for the samples that prove what lies before it. */
  private edge(free: (s: number) => boolean, gone: (s: number) => boolean, w: number): number | undefined {
    let best: number | undefined, cost = this.inside < 4 ? w / 8 : w / 3;
    // where the kernel has computed that something will vanish or arrive: just before it and just after it
    for (const c of this.turns) for (const k of [-1, 1]) {
      const x = round(c.s + k * c.margin), off = Math.abs(c.s - this.next);
      if (off < cost && free(x)) { cost = off; best = x; }
    }
    if (best !== undefined) return best;
    const have = this.samples;
    for (let i = 1; i < have.length; i++) {
      const a = have[i - 1], b = have[i], ta = this.shapes.get(a), tb = this.shapes.get(b), tight = w * NEAR;
      if (!ta || !tb || ta === tb || b - a < tight) continue;
      const off = Math.max(a - this.next, this.next - b, 0);
      if (off >= cost || (gone(a) && gone(b))) continue;
      const cut = [a, ...[...this.asked].filter((x) => x > a && x < b).sort((x, y) => x - y), b];
      let k = 1;
      for (let j = 2; j < cut.length; j++) if (cut[j] - cut[j - 1] > cut[k] - cut[k - 1]) k = j;
      const m = round((cut[k] + cut[k - 1]) / 2);
      if (cut[k] - cut[k - 1] < tight || this.asked.has(m)) continue;
      cost = off; best = m;
    }
    return best;
  }

  private fits(s: number): boolean { return this.plan.can(s) && (this.plan.fits?.(s) ?? true); }

  private async sample(w: Port, s: number): Promise<void> {
    const t = performance.now();
    const like = this.o.tell && !this.whole.has(s) ? this.like : undefined;
    const x = this.fits(s) ? await makeSample(w, this.plan.docAt(s), like).catch(() => null) : null;
    this.built++;
    if (this.closed) return;
    const good = !!x && !x.errors.some((e) => !(this.o.known ?? []).includes(e));
    const took = performance.now() - t;
    this.took += (took - this.took) * 0.3;
    this.quick = this.quick > 1e6 ? took : this.quick + (took - this.quick) * 0.3;
    if (good) this.accept(s, x, !!like, false);
    else { this.o.onFail?.(s, x?.errors ?? []); this.stopAt(s); }
  }

  /** A frame that is not proven, made sure of by building the part right there, when that is quick enough to be shown in time: `until` is when
   * the picture has to be ready. Later than that the frame in hand is the answer, and the build is one more sample next to the hand. */
  async sure(f: LiveFrame, until: number, w: Port, extra: Record<string, unknown> = {}): Promise<LiveFrame> {
    const s = f.d, left = until - performance.now();
    if (f.proven || this.closed || !this.limit || this.beside(s) || !this.fits(s)) return f;
    const here = this.here(f, s, left + HASTE, extra);
    if (here) return here;
    if (this.quick * 1.15 > left) return f;
    this.asked.add(s);
    const t = performance.now();
    let late = false, timer: ReturnType<typeof setTimeout> | undefined;
    const made = (async (): Promise<LiveFrame> => {
      const { port, back } = w.take ? await w.take() : { port: w, back: () => {} };
      if (late) { back(); this.asked.delete(s); this.quick *= 1.1; return f; }      // no kernel was free
      const like = this.o.tell && !this.whole.has(s) ? this.like : undefined;
      const x = await makeSample(port, this.plan.docAt(s), like).catch(() => null);
      back();
      this.built++;
      this.quick += (performance.now() - t - this.quick) * 0.3;
      if (this.closed) return f;
      if (!x || x.errors.some((e) => !(this.o.known ?? []).includes(e))) { this.o.onFail?.(s, x?.errors ?? []); this.stopAt(s); return f; }
      this.accept(s, x, !!like, !late);
      return late || this.taking || !this.samples.includes(s) ? f : this.instead(f, s, extra);
    })();
    const out = await Promise.race([made, new Promise<LiveFrame>((r) => { timer = setTimeout(() => { late = true; r(f); }, Math.max(0, left)); })]);
    clearTimeout(timer);
    return out;
  }
  /** A picture in the place of `f`, which nobody gets to see: it says what changed since the one before `f`. */
  private instead(f: LiveFrame, s: number, extra: Record<string, unknown>): LiveFrame | Promise<LiveFrame> {
    this.unseen(f);
    return this.frame(s, extra);
  }
  private unseen(f: LiveFrame): void { if (f.reply?.frame !== undefined && f.reply.frame === this.since) this.since = this.held; }
  private held = 0;
  /** The same on the kernel that shows, when it is on this thread: nothing is handed over and no other work is in the way, so it is the quickest
   * there is. Only when nothing better than a doubtful picture can be shown, and only as long as such builds keep to the time. */
  private here(f: LiveFrame, s: number, left: number, extra: Record<string, unknown>): LiveFrame | undefined {
    if (!this.o.direct || (this.own ?? this.quick * 0.8) * 1.15 > left) { if (this.own) this.own *= 0.98; return undefined; }
    const t = performance.now(), a = this.o.front.call({ type: 'liveSample', path: this.path, s, part: this.plan.docAt(s) });
    if (a instanceof Promise) { this.o.direct = false; return undefined; }
    const ms = performance.now() - t;
    this.own = this.own === undefined ? ms : Math.max(ms, this.own * 0.8 + ms * 0.2);
    this.asked.add(s);
    this.built++;
    const errors = (a.result?.errors ?? []) as string[];
    if (!a.ok || a.result?.ok === false || errors.some((e) => !(this.o.known ?? []).includes(e))) { this.stain = a.ok; this.wash(); this.o.onFail?.(s, errors); this.stopAt(s); return f; }
    if (a.result.topo) this.shapes.set(s, a.result.topo);
    this.inside++;
    this.add(s);
    const g = this.instead(f, s, extra);
    return g instanceof Promise ? undefined : g;
  }
  /** A build that failed lies among the samples of the kernel that shows. */
  private stain = false;
  /** Takes it out: a part that lacks a feature that failed is no side of a picture, and two such builds look alike. The kernel cannot forget one sample, so the
   * others are put into a fresh path; not while one of them is still being read. */
  private wash(): void {
    if (!this.stain || this.inbox.length || this.taking) return;
    const call = (m: Record<string, unknown>, data?: Uint8Array): Answer => this.o.front.call(m, data) as Answer;
    const had = this.samples.map((s) => ({ s, x: call({ type: 'liveExport', path: this.path, s, mold: true }) })).filter(({ x }) => x.ok && x.bytes && x.result?.ok !== false).map(({ s, x }) => ({ s, data: blockOf(x).slice() }));
    call({ type: 'liveClose', path: this.path });
    for (const { s, data } of had) call({ type: 'liveImport', path: this.path, s }, data);
    this.stain = false;
    this.forget();
  }
  /** How long a build on the kernel that shows takes, ms. */
  own: number | undefined;
  /** How long it takes from asking for a build to its sample, ms: slow until seen otherwise. */
  quick = 1e9;

  /** The last good sample and the first failed one on the side of the hand (1 or -1 times these are travels), if one failed there. */
  private brink(d: number): { k: number; good: number; bad: number } | undefined {
    const k = d < 0 ? -1 : 1, bad = Math.min(...this.bad.filter((x) => x * k > 0).map((x) => x * k));
    return Number.isFinite(bad) ? { k, bad, good: Math.max(0, ...this.samples.filter((x) => x * k > 0 && x * k < bad).map((x) => x * k)) } : undefined;
  }
  /** The last place that can be built that way is known, to a fiftieth of the reach. */
  ended(way: 1 | -1): boolean { const e = this.brink(way); return !!e && e.bad - e.good < (this.o.reach ?? 10) / 50; }
  /** Where to look next for the end of the range. */
  private verge(): number | undefined {
    const e = this.brink(this.at);
    if (!e || this.hand * e.k < e.good) return undefined;
    const cut = [e.good, ...[...this.asked].map((x) => x * e.k).filter((x) => x > e.good && x < e.bad).sort((x, y) => x - y), e.bad];
    let j = 1;
    for (let i = 2; i < cut.length; i++) if (cut[i] - cut[i - 1] > cut[j] - cut[j - 1]) j = i;
    const m = round((e.k * (cut[j] + cut[j - 1])) / 2);
    return cut[j] - cut[j - 1] < (this.o.reach ?? 10) / 50 || this.asked.has(m) || !this.plan.can(m) ? undefined : m;
  }

  /** Built elsewhere, and it does not work there. */
  refuse(s: number): void { if (!this.asked.has(s)) { this.asked.add(s); this.stopAt(s); if (this.limit) this.later(); } }
  /** A build failed at `s`: the range ends before it. The place is looked for by halving, down to a fiftieth of the reach. */
  private stopAt(s: number): void {
    if (s === 0) return;
    this.bad.push(s);
    this.halve(s > 0 ? 1 : 0);
  }
  private halve(i: 0 | 1): void {
    const e = this.brink(i ? 1 : -1);
    if (!e) return;
    const { k, bad, good } = e;
    // where the numbers themselves end the part often breaks (a wall of no thickness): just before that it may still be whole
    const last = this.bad.filter((x) => x * k > 0).length === 1 && !this.plan.can(k * bad * 1.02);
    const near = bad - good < (this.o.reach ?? 10) / 50, to = round(near ? good : good + (bad - good) * (last ? 0.9 : 0.5));
    this.ends[i] = k * (near ? good : bad - Math.min(1e-6, bad / 2));
    if (i) this.hi = Math.min(this.hi, Math.max(to, this.lo)); else this.lo = Math.max(this.lo, Math.min(-to, this.hi));
    if (!near && (i ? this.hi : -this.lo) < to) { if (i) this.hi = to; else this.lo = -to; }
    this.stopped[i] = true;
  }

  /** The picture at `d`: only what changed since the last one. Its own cost is one kernel call. */
  frame(d: number, extra: Record<string, unknown> = {}): LiveFrame | Promise<LiveFrame> {
    this.wash();
    const f = this.draw(this.clamp(d), extra);
    // near the end of the range, which is not known yet, the face waits at the last place that could be built
    const last = (g: LiveFrame): LiveFrame | Promise<LiveFrame> => {
      const e = g.proven ? undefined : this.brink(g.d);
      return e && e.good && g.d * e.k > e.good && Math.abs(g.d - d) > 1e-6 ? (this.unseen(g), this.draw(e.k * e.good, extra)) : g;
    };
    return f instanceof Promise ? f.then(last) : last(f);
  }
  private draw(s: number, extra: Record<string, unknown>): LiveFrame | Promise<LiveFrame> {
    const ask = { type: 'liveFrame', path: this.path, s, ...(this.o.face ? { face: this.o.face.id } : {}) };
    // first without the picture, which takes a moment only: the picture of a body that broke can take a third of a second, and nobody would see it
    const known = (r: Answer): LiveFrame | undefined => {
      const v = r.result;
      if (!r.ok || !v || v.kind === 'none') return { d: s, kind: 'none', proven: false, reply: v };
      if (this.o.still && !v.proven && v.why === ONLY_SHEETS) Object.assign(v, { proven: true, why: null });
      const w = this.o.face, o = v.plane?.o;
      const off = !!w && !!o && Math.abs(o[0] * w.n[0] + o[1] * w.n[1] + o[2] * w.n[2] - w.off - s) > 1e-3;
      const held = !v.proven && (off || !drawable(v) || doubtful(v));
      this.unsure = held ? s : undefined;
      if (v.proven && !this.lit.some((q) => Math.abs(q - s) < 1e-3)) this.lit.push(s);
      return held ? { d: s, kind: 'held', proven: false, reply: v } : undefined;
    };
    const picture = (): LiveFrame | Promise<LiveFrame> => {
      const a = this.o.front.call({ ...ask, ...(this.since ? { since: this.since } : {}), ...extra, ...(extra.props ? { budgetMs: PIECE } : {}) });
      const done = (r: Answer): LiveFrame => {
        const no = known(r), v = r.result;
        if (no) return no;
        // it would have taken too long to draw: the last picture stays
        if (!v.mesh && !v.proven && extra.mesh !== false) return { d: s, kind: 'held', proven: false, reply: v };
        this.held = this.since;
        this.since = v.frame;
        this.unmeasured = v.propsDone === false ? { s, v, at: this.inside } : undefined;
        return { d: s, kind: v.kind, proven: !!v.proven, reply: v, bytes: r.bytes };
      };
      return a instanceof Promise ? a.then(done) : done(a);
    };
    if (extra.mesh === false) return picture();
    const a = this.o.front.call({ ...ask, mesh: false });
    return a instanceof Promise ? a.then((r) => known(r) ?? picture()) : known(a) ?? picture();
  }
  /** The last picture, when its volume and area are still to be worked out: the kernel draws first. */
  private unmeasured: { s: number; v: any; at: number } | undefined;
  /** The numbers of the last picture `f`, now, when the kernel is on this thread. Never done unasked: the integral of a single long face can take a
   * second, and no picture may wait for that. */
  numbers(f: LiveFrame): void {
    const u = this.unmeasured;
    if (!u || f.reply !== u.v) return;
    this.unmeasured = undefined;
    const c = u.v.course;
    // what the samples say of them, when they say it well enough
    if (c && c.off <= SAME) { Object.assign(u.v, { volume: c.volume, area: c.area, propsDone: true }); return; }
    if (u.at !== this.inside) return;                                                       // it has other samples now: those numbers would be of another picture
    const r = this.o.front.call({ type: 'liveFrame', path: this.path, s: u.s, mesh: false, props: true });
    if (r instanceof Promise || !r.ok || r.result?.volume === undefined) return;
    Object.assign(u.v, { volume: r.result.volume, area: r.result.area, proven: u.v.proven && (r.result.proven || (!!this.o.still && r.result.why === ONLY_SHEETS)), why: r.result.why, propsDone: true });
  }
  /** The next frame is sent whole. */
  forget(): void { this.since = 0; }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    void this.o.front.call({ type: 'liveClose', path: this.path });
    this.o.tell?.({ type: 'liveClose', path: this.like });
    for (const f of [...this.idle, ...this.waiting]) f();
    this.idle = [];
  }
}

/** The bytes of a `$buf` field of a reply. */
export function bufferOf(a: { bytes?: Uint8Array }, b: { offset: number; len: number; type: string }): Uint8Array {
  const u = a.bytes!, json = new DataView(u.buffer, u.byteOffset).getUint32(0, true), base = (4 + json + 7) & ~7;
  return u.subarray(base + b.offset, base + b.offset + b.len * (b.type === 'u8' ? 1 : b.type === 'f64' ? 8 : 4));
}
const blockOf = (a: Answer): Uint8Array => bufferOf(a, a.result.block);
