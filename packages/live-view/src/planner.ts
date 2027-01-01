// What the pulls of one part need, made ready before anybody asks: for each flat face the numbers that move it, and the part built at a few
// places along that pull. While the part lies open the faces are worked through, the likeliest first; a face that is pointed at or pressed
// goes before all others. The kernels and their order of work are the solver's own pool (@kit/live-pull).
import { factsOf, pullFace, type Facts, type Plan, type Pool, type PullAnswer } from '@kit/live-pull';
import { makeSample, type Seed } from '../../live-pull/src/live';
import { BASE } from './base';
import { LATER } from '../../live-pull/src/pool';
import { asPlans } from './solver';
import type { PartJson, PlanResult, PullPlan } from './types';

/** Builds these parts once in every kernel while nothing else happens: a kernel remembers what it built, so opening one of them later is quick.
 *  Not with a single kernel: a long build would then stand in the way of a press. */
export async function buildAhead(pool: Pool, parts: PartJson[], on: () => boolean): Promise<void> {
  if (pool.ports.length < 2) return;
  const left = new Map(pool.ports.map((p) => [p, [...parts]]));
  const line = async (): Promise<void> => {
    while (on() && [...left.values()].some((l) => l.length)) {
      await pool.later(async (p) => { const part = left.get(p)?.shift(); if (part && on()) await p.call({ type: 'regen', tag: 'pull', part }); });
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await Promise.all(Array.from({ length: pool.ports.length - 1 }, line));
}

/** Faces that also get samples to both sides and all their other meanings ahead of time. */
const FULL = 8;
/** Work ahead stops after this long, ms: a part that builds slowly would keep the machine busy for faces nobody touches. */
const AHEAD_MS = 12000;

/** So many samples are kept for other pulls of the same part, 10 to 200 kB each. */
const SAMPLES = 160;

interface Work { first: Promise<Plan | null>; /** The other choice, all equal shapes or only this one, when there is one. */ pair: Promise<Plan | null>; answer: Promise<PullAnswer>; /** A hand is on this face. */ wanted: boolean; /** Compare the other meanings too. */ go(): void }

export class Planner {
  readonly base: Facts;
  private works = new Map<string, Work>();
  private open = true;
  private zero: Promise<Seed | null>;
  private turn = 0;
  private like: string | undefined;
  constructor(readonly pool: Pool, readonly part: PartJson, private readonly reply: unknown) {
    this.base = factsOf(reply);
    // the part as it is, as a sample: every pull starts from it
    // (the kernels may still have the one of the part before: what is built against that cannot be read with this one)
    for (const p of pool.ports) if (p.base) void p.call({ type: 'liveClose', path: BASE });
    this.zero = this.sample(part).catch(() => null);
    // from then on they hand over only what differs from it: some 30 kB in place of megabytes
    void this.zero.then((x) => { if (x && this.open) { pool.base(x); this.like = BASE; } });
  }

  /** Samples by what the part says, to a millionth of a mm: pulling any of the seven fins makes the same parts. */
  private made = new Map<string, Promise<Seed | null>>();
  /** This part built and handed over as a sample, before all other work or when `rank` says. */
  sample(part: PartJson, rank?: () => number): Promise<Seed | null> {
    const key = JSON.stringify(part, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)), old = this.made.get(key);
    if (old) return old;
    const s = this.make(part, rank);
    this.made.set(key, s);
    s.then((x) => { if (!x) this.made.delete(key); }, () => this.made.delete(key));
    if (this.made.size > SAMPLES) this.made.delete(this.made.keys().next().value!);
    return s;
  }
  private async make(part: PartJson, rank?: () => number): Promise<Seed | null> { const { port, back } = await this.pool.seats(1, rank)[0].take!(); try { return await makeSample(port, part as never, port.base && this.like); } finally { back(); } }

  /** The step the first trial of a face is built at, and how far to both sides samples are kept ready. */
  get probe(): number { return Math.max(1, this.base.size * 0.03); }
  get reach(): number { return Math.max(5, this.base.size * 0.1); }

  /** How far to both sides the first samples lie: between them and the part as it is, everything can be worked out as long as the shape does not change. */
  get far(): number { return this.reach * 2.5; }

  /** `place`: where the face stands in the list of likely ones. */
  private begin(face: string, wanted: boolean, place: number): Work {
    let go!: () => void, first!: (p: Plan | null) => void, second!: (p: Plan | null) => void, found = false, slept = 0, extra = place * 0.1;
    const gone = new Promise<void>((r) => { go = r; }), got = new Promise<Plan | null>((r) => { first = r; }), self = this, { pool } = this;
    const w = { wanted, go, first: got, pair: new Promise((r) => { second = r; }) } as Work;
    w.answer = !this.open ? Promise.resolve({ plans: [], trials: 0, reason: 'closed' }) : pullFace(this.part as never, face, {
      request: (m) => pool.call(m, () => (w.wanted ? 1 : LATER + extra)), reply: this.reply, probe: this.probe, max: 5,
      get width() { return w.wanted && !found ? pool.ports.length : 1; },
      now: () => performance.now() - slept,
      onFirst: (p) => { found = true; first(p); },
      onPair: (_p, other) => second(other),
      async hold(p, more) {
        const t = performance.now();
        extra += 0.5;                                           // samples of the likeliest face come before the first meaning of the sixth
        if (place < FULL) for (const d of [self.far, -self.far]) if (!w.wanted && self.open) await more(d);
        if (!w.wanted) await gone;
        extra += 3;
        slept += performance.now() - t;
      },
    });
    w.answer.then(() => { first(null); second(null); }, () => { first(null); second(null); });
    if (wanted) go();
    return w;
  }

  /** Work through these faces while nothing else happens. A later call replaces the list. `then` comes once every face has its first meaning, before the other meanings. */
  async ahead(faces: string[], then?: () => Promise<void>): Promise<void> {
    const my = ++this.turn, t0 = performance.now(), on = () => this.open && my === this.turn && performance.now() - t0 < AHEAD_MS, list = faces.map((f, i) => ({ f, i }));
    const line = async (): Promise<void> => {
      for (let x = list.shift(); x && on(); x = list.shift()) {
        if (this.works.has(x.f)) continue;
        const w = this.begin(x.f, false, x.i);
        this.works.set(x.f, w);
        await w.first;
        await new Promise((r) => setTimeout(r, 0));             // the page gets its turn between two
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, this.pool.ports.length - 1) }, line));
    if (on()) await then?.();
    for (const f of faces.slice(0, FULL)) { if (!on()) return; const w = this.works.get(f); w?.go(); await w?.answer.catch(() => null); }
  }

  /** The first meaning of a pull on this face, when it was worked out ahead. */
  async firstOf(face: string): Promise<PullPlan | null> { const p = await this.works.get(face)?.first; return p ? asPlans(this.part, [p])[0] : null; }

  /** The meanings of a pull on this face: the first as soon as there is one, the others through `more`. The face goes before all others until another one is asked for. */
  async plan(face: string): Promise<PlanResult> {
    for (const w of this.works.values()) w.wanted = false;
    let w = this.works.get(face);
    if (!w) this.works.set(face, (w = this.begin(face, true, 0)));
    w.wanted = true; w.go();
    this.pool.hold(true); this.pool.hold(false);               // the pool looks at its queue again: this face counts now
    const p = await w.first, all = w.answer;
    if (!p) { const a = await all; return a.plans.length ? { movable: true, plans: asPlans(this.part, a.plans) } : { movable: false, reason: a.reason ?? 'No number in the history moves this face.' }; }
    return { movable: true, plans: asPlans(this.part, [p]), pair: async () => { const q = await w.pair; return q && asPlans(this.part, [q])[0]; }, more: async () => asPlans(this.part, (await all).plans) };
  }

  /** The samples that exist already for a plan: the part itself, and what its trials built. */
  async seeds(plan: Plan): Promise<Array<{ s: number } & Seed>> {
    const zero = await this.zero, more = plan.seeds.flatMap(({ d, part }) => { const x = this.pool.sampleOf(part); return x ? [{ s: d, ...x }] : []; });
    return [...(zero ? [{ s: 0, ...zero }] : []), ...more];
  }

  /** The part changed or was put away. */
  close(): void { this.open = false; this.turn++; for (const w of this.works.values()) w.wanted = false; this.works.clear(); this.made.clear(); this.pool.reset(); }
}
