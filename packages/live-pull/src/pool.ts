// A few kernels shared by planning and by the samples of a drag. Every part a trial builds is kept as a sample too, so a plan that is
// accepted has its first pictures at once.
import type { Facts } from './facts';
import { makeSample, type Answer, type Port, type Seed } from './live';
import type { Doc } from './types';

interface Wait { rank(): number; go(p: Port, late: boolean): void }
/** Work for later: only done while nothing is being pulled. */
export const LATER = 3;
/** So many built parts are remembered with their samples, 10 to 200 kB each. */
const KEEP = 160;
interface Made { part: Doc; ranks: Array<() => number>; answer: Promise<Answer & { facts?: Facts }> }

/** So many kernels may build at once on this machine: one core is left for the picture, and on four or fewer two builds are the most. A build that
 * takes that core costs more pictures than it brings. */
export function builders(cores = globalThis.navigator?.hardwareConcurrency || 4): number { return Math.max(1, cores <= 4 ? Math.min(2, cores - 1) : cores - 1); }

export class Pool {
  private free: Port[];
  private queue: Wait[] = [];
  private kept = new WeakMap<Doc, Seed>();
  constructor(readonly ports: Port[]) { this.free = [...ports]; }

  /** A kernel for as long as it is needed: samples (rank 0) go before trials (rank 1), and both before work done ahead (`LATER`). The rank is
   * read when a kernel comes free, so work done ahead can become urgent while it waits. */
  private take(rank: () => number): Promise<Port> { return new Promise((r) => { this.queue.push({ rank, go: (p, late) => { if (late) this.late.add(p); r(p); } }); this.serve(); }); }
  private give(p: Port): void { this.late.delete(p); this.free.push(p); this.serve(); }
  /** Kernels at work for later. One is always left for the press, two when a build takes long. */
  private late = new Set<Port>();
  private serve(): void {
    while (this.free.length && this.queue.length) {
      let i = 0;
      for (let k = 1; k < this.queue.length; k++) if (this.queue[k].rank() < this.queue[i].rank()) i = k;
      const late = this.queue[i].rank() >= LATER;
      if (late && (this.held || this.late.size >= (performance.now() + 1.3 * this.took < this.alone ? this.ports.length : this.took > 250 ? 1 : Math.max(1, this.ports.length - 1)))) return;
      this.queue.splice(i, 1)[0].go(this.free.shift()!, late);
    }
  }
  /** Until then the part is being opened and no press can come: every kernel may do work for later that is over by then. */
  alone = 0;
  /** Look at the queue again: something in it counts more, or less, than before. */
  wake(): void { this.serve(); }
  private held = 0;
  get pulling(): boolean { return this.held > 0; }
  /** While something is pulled, work for later waits. */
  hold(on: boolean): void { this.held = Math.max(0, this.held + (on ? 1 : -1)); this.serve(); }
  /** The part is closed: what was meant for later is never done. */
  reset(): void { this.held = 0; this.made.clear(); this.queue = this.queue.filter((w) => w.rank() < LATER); }

  /** Any request, on the next free kernel. A `regen` of a part is kept as a sample; from a worker that can `look`, only the facts come back. */
  call = async (msg: Record<string, unknown>, rank: () => number = () => 1): Promise<Answer & { facts?: Facts }> => {
    const part = msg.type === 'regen' && msg.tag === 'pull' ? (msg.part as Doc | undefined) : undefined;
    if (!part) return this.ask(msg, undefined, rank);
    // seven fins, one number: what was built for one face is there for the next, and the sooner one of them needs it, the sooner it is built
    const key = JSON.stringify(part), old = this.made.get(key);
    if (old) {
      old.ranks.push(rank);
      this.serve();
      const a = await old.answer, s = this.kept.get(old.part);
      if (s) this.kept.set(part, s);
      return a;
    }
    const ranks = [rank], w: Made = { part, ranks, answer: this.ask(msg, part, () => Math.min(...ranks.map((r) => r()))) };
    this.made.set(key, w);
    const drop = (): void => { if (this.made.get(key) === w) this.made.delete(key); };
    w.answer.then((a) => { if (!a.ok) drop(); }, drop);
    if (this.made.size > KEEP) this.made.delete(this.made.keys().next().value!);
    return w.answer;
  };
  private made = new Map<string, Made>();
  private async ask(msg: Record<string, unknown>, part: Doc | undefined, rank: () => number): Promise<Answer & { facts?: Facts }> {
    const p = await this.take(rank);
    try {
      if (part && p.look) {
        const t = performance.now();
        const { facts, seed } = await p.look(part);
        this.took += (performance.now() - t - this.took) * 0.3;
        if (seed) this.kept.set(part, seed);
        return facts ? { ok: true, facts } : { ok: false, error: 'the part could not be built' };
      }
      const a = await p.call(msg);
      if (a.ok && part) await this.keep(p, part);
      return a;
    } finally { this.give(p); }
  }

  private async keep(p: Port, doc: Doc): Promise<void> {
    if (this.kept.has(doc)) return;
    const s = await makeSample(p, doc);
    if (s) this.kept.set(doc, s);
  }
  /** The sample kept from building exactly this document. */
  sampleOf = (doc: Doc): Seed | undefined => this.kept.get(doc);

  /** Work ahead on whichever kernel is free, after everything else; the function gets the kernel. */
  async later<T>(f: (p: Port) => Promise<T>): Promise<T> { const p = await this.take(() => LATER + 9); try { return await f(p); } finally { this.give(p); } }

  /** How long one build takes, ms, waiting for a core included. */
  took = 100;
  /** The pool as workers of a `LivePull`, which gets a kernel before anybody else. One is left for the plans that are still compared, unless a build takes long. */
  seats(n = this.took > 250 ? this.ports.length : Math.max(1, this.ports.length - 1), rank: () => number = () => 0): Port[] {
    return Array.from({ length: n }, () => ({
      call: async (msg, block) => { const p = await this.take(rank); try { return await p.call(msg, block); } finally { this.give(p); } },
      take: async () => { const port = await this.take(rank); return { port, back: () => this.give(port) }; },
    }));
  }
  /** The same message to every kernel. */
  tell = (msg: Record<string, unknown>, block?: Uint8Array): void => {
    // a block of megabytes takes a moment to be copied: one kernel in each turn of the event loop
    for (const p of this.ports) this.said.push(() => void p.call(msg, block));
    if (this.said.length === this.ports.length) this.say();
  };
  private said: Array<() => void> = [];
  private say(): void { this.said[0]?.(); this.said.shift(); if (this.said.length) setTimeout(() => this.say(), 0); }
  /** The sample of the part as it lies there, for every kernel: what is built from now on comes as the difference to it. A `LivePull` of such samples needs this one first. */
  base(x: Seed): void { for (const p of this.ports) p.base?.(x.data); }
  /** Builds the part once in every kernel, so the first trial only builds what changed. */
  async warm(part: Doc): Promise<Answer> {
    const t = performance.now(), all = this.ports.map((p) => p.call({ type: 'regen', tag: 'pull', part }));
    const a = await all[0];
    this.took = Math.max(20, 0.35 * (performance.now() - t));         // until a changed part was built: about a third of the first build
    if (a.ok) await this.keep(this.ports[0], part);
    const zero = this.kept.get(part);
    if (zero) this.base(zero);
    return a;
  }
  close(): void { for (const p of this.ports) p.close?.(); }
}
