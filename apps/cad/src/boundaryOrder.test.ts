import { describe, expect, it } from 'vitest';
import { nextSlot, placeSide, toSlots, toWire } from './boundarySlots';

// a square ring of four sides: a-b-c-d, each sharing a corner with the next
const P = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]];
const edges = [0, 1, 2, 3].map((i) => ({ faces: [`f${i}`], mid: [i, i, i], pts: [P[i], P[(i + 1) % 4]] }));
const ref = (i: number) => ({ kind: 'edge', faces: [`f${i}`], at: [i, i, i] });
const orders = (xs: number[]): number[][] => (xs.length < 2 ? [xs] : xs.flatMap((x) => orders(xs.filter((y) => y !== x)).map((r) => [x, ...r])));

describe('picking the four sides of a boundary surface', () => {
  it('works in every order: the U curves end up facing, and so do the V curves', () => {
    const bad: string[] = [];
    for (const order of orders([0, 1, 2, 3])) {
      let s = toSlots({});
      for (const side of order) s = placeSide('F1', s, nextSlot(s.boundaries)!, ref(side), edges);
      const at = s.boundaries.map((r) => Number(String((r?.faces as string[])[0]).slice(1)));   // U1 V1 U2 V2
      if (Math.abs(at[0] - at[2]) !== 2 || Math.abs(at[1] - at[3]) !== 2 || !toWire(s)) bad.push(`${order.join('')} -> ${at.join('')}`);
    }
    expect(bad).toEqual([]);
  });

  it('two neighbouring sides picked first are not left as two touching U curves: the second waits as a V curve', () => {
    let s = toSlots({});
    for (const side of [0, 1]) s = placeSide('F1', s, nextSlot(s.boundaries)!, ref(side), edges);
    expect(s.boundaries.map((r) => !!r)).toEqual([true, true, false, false]);   // U1 and V1
    expect(toWire(s)).toBeNull();               // nothing to refuse yet
    expect(nextSlot(s.boundaries)).toBe(2);     // U2 is asked for next
  });
});
