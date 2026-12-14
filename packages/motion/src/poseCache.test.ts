import { describe, expect, it } from 'vitest';
import { cacheKey, cacheState, cachedOf, decodeSolved, encodeSolved, hashKey, withCached } from './poseCache';
import type { Solved } from './studies';

const solved = (): Solved => ({
  deltas: [new Map(), new Map([['F6', { r: [0, 0, -1, 0, 1, 0, 1, 0, 0], t: [0.123456789012, 0, 5] }]])],
  contacts: [null, { a: 'F1', b: 'F6', kind: 'near', distance: 0.25 }],
  failed: [null, null],
});

describe('solved pose cache', () => {
  it('round trips the frames (rounded to 9 digits), contacts and failures', () => {
    const s = solved(); s.failed[0] = { frame: 0, error: 'mateConflict' };
    const back = decodeSolved(JSON.parse(JSON.stringify(encodeSolved(s, 'k', 'b', 1))))!;
    expect(back.deltas[0].size).toBe(0);
    expect(back.deltas[1].get('F6')!.r).toEqual([0, 0, -1, 0, 1, 0, 1, 0, 0]);
    expect(back.deltas[1].get('F6')!.t[0]).toBeCloseTo(0.123456789, 9);
    expect(back.contacts).toEqual(s.contacts);
    expect(back.failed[0]).toEqual({ frame: 0, error: 'mateConflict' });
    expect(back.failed[1]).toBeNull();
  });
  it('refuses a damaged entry', () => {
    const c = JSON.parse(JSON.stringify(encodeSolved(solved(), 'k', 'b')));
    expect(decodeSolved({ ...c, n: 3 })).toBeNull();
    expect(decodeSolved({ ...c, v: 2 })).toBeNull();
    c.frames[1].d.F6 = [1, 2, 3];
    expect(decodeSolved(c)).toBeNull();
    expect(decodeSolved(null)).toBeNull();
  });
  it('a key follows the assembly, the study and the kernel build, and nothing else', () => {
    const k = cacheKey('asm', 'study', 'wasm1');
    expect(cacheKey('asm', 'study', 'wasm1')).toBe(k);
    expect(cacheKey('asm2', 'study', 'wasm1')).not.toBe(k);
    expect(cacheKey('asm', 'study2', 'wasm1')).not.toBe(k);
    expect(cacheKey('asm', 'study', 'wasm2')).not.toBe(k);
    expect(hashKey('a')).not.toBe(hashKey('b'));
  });
  it('is stale, never fresh, once the key differs; fresh only on the same key; none without an entry', () => {
    const key = cacheKey('asm', 'study', 'w');
    const motion = { version: 1, solved: withCached({}, 's1', encodeSolved(solved(), key, 'w')) } as Record<string, unknown>;
    expect(cacheState(motion, 's1', key)).toBe('fresh');
    expect(cacheState(motion, 's1', cacheKey('asm-edited', 'study', 'w'))).toBe('stale');
    expect(cacheState(motion, 's1', cacheKey('asm', 'study-edited', 'w'))).toBe('stale');
    expect(cacheState(motion, 's2', key)).toBe('none');
    expect(cacheState({}, 's1', key)).toBe('none');
    expect(cachedOf(motion, 's1')?.n).toBe(2);
  });
  it('withCached keeps the other studies and drops the field when empty', () => {
    const a = withCached({}, 's1', encodeSolved(solved(), 'k', 'w'))!;
    const both = withCached({ solved: a }, 's2', encodeSolved(solved(), 'k2', 'w'))!;
    expect(Object.keys(both)).toEqual(['s1', 's2']);
    expect(withCached({ solved: both }, 's1', null)).toEqual({ s2: both.s2 });
    expect(withCached({ solved: a }, 's1', null)).toBeUndefined();
  });
});

describe('the cache keeps a stretched part', () => {
  it('a stretched part (with its normal matrix) survives encode and decode; a rigid one stays 12 numbers', () => {
    const solved = { deltas: [new Map([['S', { r: [1, 0, 0, 0, 1, 0, 0, 0, 3], t: [0, 0, 1], n: [1, 0, 0, 0, 1, 0, 0, 0, 1 / 3] }], ['R', { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [1, 2, 3] }]])], contacts: [null], failed: [null] };
    const c = encodeSolved(solved as never, 'k', 'v1', 0);
    expect(c.frames[0]!.d.S!.length).toBe(21);
    expect(c.frames[0]!.d.R!.length).toBe(12);
    const back = decodeSolved(c)!;
    expect(back.deltas[0]!.get('S')!.n![8]).toBeCloseTo(1 / 3, 8);
    expect(back.deltas[0]!.get('S')!.r[8]).toBe(3);
    expect(back.deltas[0]!.get('R')!.n).toBeUndefined();
  });
});
