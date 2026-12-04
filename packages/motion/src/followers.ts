// A joint that follows another has no motion of its own: the leader moves it. Two sources say so:
//  * `couple` features of the document ({leader, follower, ratio, offset}, mate ids): the kernel sets the follower to ratio x leader + offset whenever the
//    leader is driven (a follower may itself lead another);
//  * `motion.couplings` written by the pycad importer ({joint, mate, follows, ratio, root, rootRatio, by}); `by` is the coupling mate the kernel drives
//    (null: the follower could not be coupled and keeps its own slider).
// The Motion list shows such a joint as a follower: its value is worked out from the leader's, not a slider the user can move (moving it would fight the
// coupling). No DOM, no kernel.
import type { KernelDriver, MotionDoc } from './model';

export interface Follower {
  /** the mates whose sliders become followers (the follower joint's own mate and, for an import, the coupling mate that drives it) */
  mates: string[];
  /** the leader, by mate id (a `couple` feature) or by joint name (an import: `root`) */
  leaderMate?: string;
  root?: string;
  /** follower value = leader value x ratio + offset */
  ratio: number;
  offset: number;
}

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** The couplings of a motion document that the kernel carries out (those with a coupling mate), read defensively. */
export function readFollowers(motion: MotionDoc): Follower[] {
  const raw = motion.couplings;
  if (!Array.isArray(raw)) return [];
  const out: Follower[] = [];
  for (const c of raw as Array<Record<string, unknown>>) {
    if (!c || typeof c.by !== 'string' || typeof c.root !== 'string' || !num(c.rootRatio)) continue;
    out.push({ mates: [c.by, ...(typeof c.mate === 'string' ? [c.mate] : [])], root: c.root, ratio: c.rootRatio, offset: 0 });
  }
  return out;
}

/** The `couple` features of a document, read defensively. */
export function readCouples(features: ReadonlyArray<Record<string, unknown>>): Follower[] {
  const out: Follower[] = [];
  for (const f of features) {
    if (!f || f.type !== 'couple' || f.suppressed === true || typeof f.leader !== 'string' || typeof f.follower !== 'string' || f.leader === f.follower) continue;
    out.push({ mates: [f.follower], leaderMate: f.leader, ratio: num(f.ratio) ? f.ratio : 1, offset: num(f.offset) ? f.offset : 0 });
  }
  return out;
}

/**
 * For one mate: who it follows (the leader's mate and name) and the value it has now, or null when it is a driver of its own. `leaderMate` maps a joint
 * name to its mate (for an import's couplings); a leader that itself follows is followed up the chain.
 */
export function followerOf(followers: ReadonlyArray<Follower>, mate: string, leaderMate: (root: string) => string | undefined, values: Readonly<Record<string, number>>, nameOf: (mate: string) => string = (m) => m): { leader: string; leaderMate: string; ratio: number; offset: number; value: number } | null {
  const lead = (f: Follower): string | undefined => f.leaderMate ?? (f.root !== undefined ? leaderMate(f.root) : undefined);
  const valueOf = (m: string, depth: number): number => {
    const f = depth < 16 ? followers.find((x) => x.mates.includes(m)) : undefined;
    const l = f && lead(f);
    return f && l && l !== m ? valueOf(l, depth + 1) * f.ratio + f.offset : values[m] ?? 0;
  };
  const f = followers.find((x) => x.mates.includes(mate));
  if (!f) return null;
  const lm = lead(f);
  if (!lm || lm === mate) return null;
  return { leader: f.root ?? nameOf(lm), leaderMate: lm, ratio: f.ratio, offset: f.offset, value: valueOf(mate, 0) };
}

/** What the kernel says a gear, screw or rack and pinion mate couples (`drivers[].couples` = [leader, follower], `ratio` = follower change per leader change): the follower and the coupling mate follow the leader. */
export function readDriverCouples(drivers: ReadonlyArray<KernelDriver> | null | undefined): Follower[] {
  const out: Follower[] = [];
  for (const d of drivers ?? []) {
    const c = d.couples;
    if (!Array.isArray(c) || c.length !== 2 || typeof c[0] !== 'string' || typeof c[1] !== 'string' || c[0] === c[1] || !num(d.ratio)) continue;
    out.push({ mates: [...new Set([c[1], d.mate])].filter((m) => m !== c[0]), leaderMate: c[0], ratio: d.ratio, offset: 0 });
  }
  return out;
}
