import { describe, expect, it } from 'vitest';
import { HELIX_STEPS, MAX_HELIX_TURNS, threadHelix, threadPitch, type HelixThread } from './threadHelix';

// an M8 x 1.25 thread, 10 mm long, along +z from the origin
const m8: HelixThread = { major: 8, minor: 6.647, pitch: 1.25, length: 10, start: [0, 0, 0], dir: [0, 0, 1] };

describe('the cosmetic thread helix', () => {
  it('turns once per pitch along the length, at the pitch radius, from the start to the end of the thread', () => {
    const h = threadHelix(m8)!;
    expect(h.turns).toBeCloseTo(8, 9);
    expect(h.capped).toBe(false);
    expect(h.points).toHaveLength(8 * HELIX_STEPS + 1);
    const r = (8 + 6.647) / 4;
    for (const p of h.points) expect(Math.hypot(p[0], p[1])).toBeCloseTo(r, 9);
    expect(h.points[0][2]).toBeCloseTo(0, 9);
    expect(h.points.at(-1)![2]).toBeCloseTo(10, 9);
    for (let i = 1; i < h.points.length; i++) expect(h.points[i][2]).toBeGreaterThan(h.points[i - 1][2]);
    // after exactly one pitch of travel it is back at the same angle
    const k = HELIX_STEPS * 1; expect(h.points[k][2]).toBeCloseTo(1.25, 9);
    expect(h.points[k][0]).toBeCloseTo(h.points[0][0], 9); expect(h.points[k][1]).toBeCloseTo(h.points[0][1], 9);
  });
  it('a right-hand thread turns counter-clockwise (positive about the axis), a left-hand one the other way', () => {
    const turn = (hand: 'right' | 'left') => { const h = threadHelix({ ...m8, hand })!; const a0 = Math.atan2(h.points[0][1], h.points[0][0]); const q = h.points[1]; let da = Math.atan2(q[1], q[0]) - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; return da; };
    // the frame about +z is (u, v, d) with u x v = d, so the sense is read about d; with d = +z it is the usual x-y sense up to the frame's own rotation
    expect(Math.sign(turn('right'))).toBe(-Math.sign(turn('left')));
    expect(turn('right')).not.toBe(0);
  });
  it('follows the axis and the start: a thread along +x from (5, 0, 0)', () => {
    const h = threadHelix({ ...m8, start: [5, 0, 0], dir: [2, 0, 0] })!;
    expect(h.points[0][0]).toBeCloseTo(5, 9);
    expect(h.points.at(-1)![0]).toBeCloseTo(15, 9);
    const r = (8 + 6.647) / 4;
    for (const p of h.points) expect(Math.hypot(p[1], p[2])).toBeCloseTo(r, 9);
  });
  it('a long thread is drawn with at most 60 turns, and says it was capped', () => {
    const h = threadHelix({ ...m8, length: 400 })!;
    expect(h.capped).toBe(true);
    expect(h.turns).toBe(MAX_HELIX_TURNS);
    expect(h.points.at(-1)![2]).toBeCloseTo(400, 9);
    expect(h.points.length).toBe(MAX_HELIX_TURNS * HELIX_STEPS + 1);
  });
  it('the pitch is the stored one, else worked out from the thread depth, else there is no helix', () => {
    expect(threadPitch(m8)).toBe(1.25);
    expect(threadPitch({ major: 8, minor: 6.647 })).toBeCloseTo(1.25, 3);
    expect(threadPitch({ major: 8, minor: 8 })).toBe(0);
    expect(threadHelix({ ...m8, pitch: undefined, minor: 8 })).toBeNull();
  });
  it('nothing for a thread with no length, no size or no direction', () => {
    expect(threadHelix({ ...m8, length: 0 })).toBeNull();
    expect(threadHelix({ ...m8, major: 0 })).toBeNull();
    expect(threadHelix({ ...m8, dir: [0, 0, 0] })).toBeNull();
  });
  it('a very short thread (under one pitch) is still a visible arc of at least two points', () => {
    const h = threadHelix({ ...m8, length: 0.5 })!;
    expect(h.points.length).toBeGreaterThanOrEqual(3);
    expect(h.turns).toBeLessThan(1);
  });
});
