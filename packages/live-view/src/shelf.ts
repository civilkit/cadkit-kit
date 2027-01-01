// Pulls made ready before anybody asks. A pull runs smoothly once the kernel has a few samples of every shape the part takes on the way; where a face
// passes many others (the fins of a heat sink) that is dozens of builds, more than the workers can do under a moving hand. So the likeliest pulls get
// theirs while nothing else happens, and a pull that was used keeps what it has for the next time.
import type { Plan } from '@kit/live-pull';
import type { Planner } from './planner';
import { PullSource, type FrameKernel } from './pullSource';
import type { PullPlan } from './types';

/** So many faces get their first meaning ready, */
const FACES = 6;
/** and so many pulls are kept: each holds a few MB in the page's kernel. */
const KEPT = 8;
/** No longer than this, ms: a part that builds slowly would keep a phone warm for pulls nobody makes. */
const AHEAD_MS = 10000;

export class PullShelf {
  private on = new Map<Plan, PullSource>();
  private open = true;
  /** `stops`: where a hand can stop with this plan, as the part is seen now. */
  constructor(private readonly front: FrameKernel, private readonly planner: Planner, private readonly stops: (plan: PullPlan) => number[]) {}

  /** The pictures of this plan, for a hand. */
  take(plan: PullPlan): PullSource {
    const s = this.get(plan);
    s.adopt();
    return s;
  }
  /** A hand may need this one next: its samples are made behind all other work. */
  warm(plan: PullPlan): void { this.get(plan); }
  private get(plan: PullPlan): PullSource {
    const key = plan.solver as Plan;
    let s = this.on.get(key);
    if (s) this.on.delete(key); else s = new PullSource(this.front, this.planner, plan, true);
    this.on.set(key, s.at(this.stops(plan)));                                          // the last used is the last to go
    for (const [k, x] of this.on) { if (this.on.size <= KEPT) break; if (x !== s && !x.used) { x.end(); this.on.delete(k); } }
    return s;
  }

  /** Get the first meaning of the likeliest of these faces ready, one after the other, behind all other work. */
  async ahead(faces: string[]): Promise<void> {
    const t0 = performance.now();
    for (const f of faces.slice(0, FACES)) {
      const p = this.open && performance.now() - t0 < AHEAD_MS ? await this.planner.firstOf(f) : null;
      if (!p || !this.open) continue;
      await this.get(p).ready();
    }
  }
  /** The part changed or was put away. */
  close(): void { this.open = false; for (const s of this.on.values()) s.end(); this.on.clear(); }
}
