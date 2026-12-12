import { describe, expect, it } from 'vitest';
import { SEED_STALE_MS, nextSeed } from './SketchFields';

/** The characters typed before a value box has focus are collected and put in the box. They must not outlive that moment: a value typed in a later
 *  sketch used to be appended to every number typed before it ("6.60318061.37..." in the X box, "309830" mm for 30). */
describe('seed buffer for typed values', () => {
  it('collects a burst of keys', () => {
    let buf = '', at = 0;
    for (const ch of '-15') { buf = nextSeed(buf, ch, at, at + 20); at += 20; }
    expect(buf).toBe('-15');
  });
  it('starts over when the last key was long ago (a new entry, not a continuation)', () => {
    const buf = nextSeed('6.603', '1', 1000, 1000 + SEED_STALE_MS + 1);
    expect(buf).toBe('1');
  });
  it('keeps a slow typist\'s digits together inside the window', () => {
    expect(nextSeed('1', '5', 1000, 1000 + SEED_STALE_MS - 1)).toBe('15');
  });
  it('an empty buffer just takes the key', () => { expect(nextSeed('', '7', 0, 5)).toBe('7'); });
});
