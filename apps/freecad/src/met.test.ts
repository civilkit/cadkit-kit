import { describe, expect, it } from 'vitest';
import { tooSmall, unmet } from './met';

const reply = (width: number, r: number) => [['F1', { sketch: { id: 'F1', points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: -20, y: 5 }], entities: [{ id: 'e1', type: 'circle', c: 'a', r: 3 }],
  constraints: [{ id: 'k1', type: 'hdist', refs: ['a', 'b'], value: width }, { id: 'k2', type: 'vdist', refs: ['a', 'b'], value: 5 }, { id: 'k3', type: 'diameter', refs: ['e1'], value: 2 * r }, { id: 'k4', type: 'horizontal', refs: ['e1'] }] } }]];

describe('did a sketch take its numbers', () => {
  it('says which lengths are not met', () => {
    expect(unmet(reply(20, 3))).toEqual([]); expect(unmet(reply(-20, 3))).toEqual([]);
    expect(unmet(reply(0, 3))).toEqual(['F1/k1']); expect(unmet(reply(25, 4))).toEqual(['F1/k1', 'F1/k3']);
    expect(unmet(undefined)).toEqual([]);
  });
  it('a size cannot go to nothing; an angle, or one that was zero or below, can', () => {
    expect([tooSmall(5, 0, 'mm'), tooSmall(3, -1, ''), tooSmall(5, 0.1, 'mm'), tooSmall(90, 0, '°'), tooSmall(0, -3, 'mm')]).toEqual([true, true, false, false, false]);
  });
});
