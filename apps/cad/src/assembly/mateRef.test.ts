import { describe, expect, it } from 'vitest';
import { mateRefOf, nextEmptySlot, isComplete } from './mateRef';
import { mateKind } from './mateKinds';

const circle = (c: [number, number, number], r: number) => Array.from({ length: 25 }, (_, i) => [c[0] + r * Math.cos((i / 24) * 2 * Math.PI), c[1] + r * Math.sin((i / 24) * 2 * Math.PI), c[2]]);
// a plate top (F2.C1) with a hole whose wall (F4.S.h1) runs from z = 10 down to 0
const EDGES = [
  { key: 'F2.C1|F4.S.h1#1', faces: ['F2.C1', 'F4.S.h1'], pts: circle([0, 0, 10], 3) },
  { key: 'F2.C0|F4.S.h1#2', faces: ['F2.C0', 'F4.S.h1'], pts: circle([0, 0, 0], 3) },
  { key: 'F2.C1|F2.S.e1#3', faces: ['F2.C1', 'F2.S.e1'], pts: [[0, 0, 10], [40, 0, 10]] },
];
const FACES = new Set(['F2.C1', 'F2.C0', 'F4.S.h1', 'F2.S.e1']);
const slot = (kind: string, key: 'a' | 'b') => mateKind(kind)!.refs.find((r) => r.key === key)!;

describe('what a click gives a mate', () => {
  it('a face is taken as it is', () => expect(mateRefOf(['F2.C1'], FACES, EDGES, slot('coincident', 'a'))).toEqual({ ref: 'F2.C1' }));
  it('a hole rim stands for the hole when an axis is wanted', () => {
    expect(mateRefOf(['F2.C1|F4.S.h1#1'], FACES, EDGES, slot('concentric', 'a'))).toEqual({ ref: 'F4.S.h1' });
    expect(mateRefOf(['F2.C1|F4.S.h1#1'], FACES, EDGES, slot('hinge', 'b'))).toEqual({ ref: 'F4.S.h1' });
  });
  it('says what to click instead', () => {
    expect(mateRefOf(['F2.C1|F2.S.e1#3'], FACES, EDGES, slot('concentric', 'a'))).toEqual({ why: 'round' });
    expect(mateRefOf(['F2.C1|F4.S.h1#1'], FACES, EDGES, slot('coincident', 'a'))).toEqual({ why: 'face' });
    expect(mateRefOf(['something.else'], FACES, EDGES, slot('concentric', 'a'))).toEqual({ why: 'round' });
    expect(mateRefOf([], FACES, EDGES, slot('concentric', 'a'))).toBeNull();
  });
  it('moves on to the next slot that must be filled, and knows when all are', () => {
    const k = mateKind('hinge')!;
    expect(nextEmptySlot(k, {})).toBe('a');
    expect(nextEmptySlot(k, { a: 'x' })).toBe('b');
    expect(nextEmptySlot(k, { a: 'x', b: 'y' })).toBeNull();   // the stops are optional: not armed by themselves
    expect(isComplete(k, { a: 'x', b: 'y' })).toBe(true);
    expect(isComplete(k, { a: 'x' })).toBe(false);
    expect(nextEmptySlot(mateKind('fastened')!, {})).toBeNull();   // connector kinds are chosen from a list
  });
});
