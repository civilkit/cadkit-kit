import { describe, expect, it } from 'vitest';
import { followerOf, readCouples, readDriverCouples, readFollowers } from './followers';
import { NO_MOTION, readMotion } from './model';

const motion = readMotion({ version: 1, drivers: [], couplings: [
  { joint: 'B', mate: 'M2', follows: 'A', ratio: 2, root: 'A', rootRatio: -2, by: 'M9' },
  { joint: 'C', mate: 'M3', follows: 'A', ratio: 1, root: 'A', rootRatio: 0.5, by: null },   // not coupled by the kernel: keeps its own slider
  { joint: 'D', mate: 'M4', follows: 'Z', ratio: 1 },                                          // a loose one
  null, { by: 'M1', root: 'A' },
] });

describe('followers', () => {
  it('reads only the couplings the kernel carries out, and survives bad data', () => {
    const f = readFollowers(motion);
    expect(f).toEqual([{ mates: ['M9', 'M2'], root: 'A', ratio: -2, offset: 0 }]);
    expect(readFollowers(NO_MOTION)).toEqual([]);
    expect(readFollowers({ ...NO_MOTION, couplings: 'x' })).toEqual([]);
  });
  it('a follower mate takes the leader value times the ratio; a driver of its own and an unknown leader give null', () => {
    const f = readFollowers(motion);
    const lm = (n: string) => (n === 'A' ? 'M1' : undefined);
    expect(followerOf(f, 'M9', lm, { M1: 30 })).toEqual({ leader: 'A', leaderMate: 'M1', ratio: -2, offset: 0, value: -60 });
    expect(followerOf(f, 'M2', lm, {})).toMatchObject({ value: 0 });
    expect(followerOf(f, 'M1', lm, { M1: 30 })).toBeNull();
    expect(followerOf(f, 'M3', lm, { M1: 30 })).toBeNull();
    expect(followerOf(f, 'M9', () => undefined, { M1: 30 })).toBeNull();
  });
  it('couple features: ratio x leader + offset, a follower that leads another is followed up the chain, bad ones are ignored', () => {
    const f = readCouples([
      { type: 'couple', id: 'C1', leader: 'H1', follower: 'H2', ratio: 2, offset: 5 },
      { type: 'couple', id: 'C2', leader: 'H2', follower: 'H3', ratio: -1 },
      { type: 'couple', id: 'C3', leader: 'H1', follower: 'H1' }, { type: 'couple', id: 'C4', leader: 'H1', follower: 'H4', suppressed: true }, { type: 'hinge', id: 'x' },
    ]);
    expect(f).toHaveLength(2);
    const none = () => undefined;
    expect(followerOf(f, 'H2', none, { H1: 10 }, (m) => 'n' + m)).toEqual({ leader: 'nH1', leaderMate: 'H1', ratio: 2, offset: 5, value: 25 });
    expect(followerOf(f, 'H3', none, { H1: 10 })!.value).toBe(-25);
    expect(followerOf(f, 'H1', none, {})).toBeNull();
    // a ring never loops forever
    const ring = readCouples([{ type: 'couple', leader: 'A', follower: 'B' }, { type: 'couple', leader: 'B', follower: 'A' }]);
    expect(Number.isFinite(followerOf(ring, 'A', none, { A: 1 })!.value)).toBe(true);
  });
  it('the kernel\'s own couples field: the second mate and the coupling mate follow the first by the ratio; drivers without it are ignored', () => {
    const f = readDriverCouples([
      { mate: 'F7', kind: 'angle', unit: 'deg', value: 0, couples: ['F5', 'F6'], ratio: -0.667 },
      { mate: 'F5', kind: 'angle', unit: 'deg', value: 0 }, { mate: 'F8', kind: 'angle', unit: 'deg', value: 0, couples: ['F5', 'F5'], ratio: 1 },
    ]);
    expect(f).toEqual([{ mates: ['F6', 'F7'], leaderMate: 'F5', ratio: -0.667, offset: 0 }]);
    expect(followerOf(f, 'F7', () => undefined, { F5: 30 })!.value).toBeCloseTo(-20.01, 5);
    expect(followerOf(f, 'F5', () => undefined, { F5: 30 })).toBeNull();
    expect(readDriverCouples(null)).toEqual([]);
  });
});
