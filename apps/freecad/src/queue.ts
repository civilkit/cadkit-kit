// Files waiting to be opened, a few at a time, each with a time limit. One that takes long goes to the end of the queue first, so the others are
// held up for a few seconds at most; there it gets its full time, and when that is over too it comes in as its exact solid. Knows nothing of the page or the kernel (tested with stand-ins).
export interface QueueHost<J, R> {
  /** a worker for one place in the queue; `restart` throws away what it is doing */
  worker(): { open(job: J, noHistory?: string): Promise<R>; restart(): void };
  started(job: J): void;
  /** it takes long and went to the end of the queue */
  postponed(job: J): void;
  done(job: J, result: R | { failed: string }): void;
  /** seconds for the history while others wait, for the history at the end of the queue, and for the exact solid */
  limits: { first: number; history: number; solid: number };
}
export const TOO_LONG = (s: number): string => `its history was not rebuilt within ${s} seconds`;

const LATE = Symbol('late');
function within<R>(p: Promise<R>, seconds: number): Promise<R | typeof LATE> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<typeof LATE>((r) => { timer = setTimeout(() => r(LATE), seconds * 1000); })]).finally(() => clearTimeout(timer));
}

export class Queue<J, R> {
  private readonly waiting: J[] = [];
  private readonly idle: Array<ReturnType<QueueHost<J, R>['worker']>> = [];
  private readonly slow = new Set<J>();
  private lanes = 0;
  constructor(private readonly host: QueueHost<J, R>, private readonly size: number) {}

  add(jobs: readonly J[]): void { this.waiting.push(...jobs); this.pump(); }

  private pump(): void {
    while (this.waiting.length && (this.idle.length || this.lanes < this.size)) {
      const w = this.idle.pop() ?? (this.lanes++, this.host.worker());
      void this.run(w, this.waiting.shift()!).then(() => { this.idle.push(w); this.pump(); });
    }
  }
  private async run(w: ReturnType<QueueHost<J, R>['worker']>, job: J): Promise<void> {
    const { limits } = this.host;
    this.host.started(job);
    let out: R | { failed: string };
    try {
      const early = !this.slow.has(job) && this.waiting.some((j) => !this.slow.has(j));
      let r = await within(w.open(job), early ? Math.min(limits.first, limits.history) : limits.history);
      if (r === LATE && early) { w.restart(); this.slow.add(job); this.waiting.push(job); this.host.postponed(job); return; }
      if (r === LATE) { w.restart(); r = await within(w.open(job, TOO_LONG(limits.history)), limits.solid); }
      if (r === LATE) { w.restart(); out = { failed: `it was not opened within ${limits.history + limits.solid} seconds` }; } else out = r;
    } catch (e) { w.restart(); out = { failed: (e as Error).message || 'it could not be opened' }; }
    this.host.done(job, out);
  }
}
