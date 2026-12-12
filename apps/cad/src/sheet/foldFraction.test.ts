import { describe, expect, it, vi } from 'vitest';
import { getFoldFraction, onFoldFraction, setFoldFraction } from './foldFraction';

describe('fold fraction', () => {
  it('is 1 (folded), is clamped to 0..1 and reports changes once', () => {
    setFoldFraction(1);
    const seen = vi.fn();
    const off = onFoldFraction(seen);
    expect(getFoldFraction()).toBe(1);
    expect(setFoldFraction(1)).toBe(false);
    expect(setFoldFraction(0.5)).toBe(true);
    expect(setFoldFraction(7)).toBe(true);
    expect(getFoldFraction()).toBe(1);
    expect(setFoldFraction(-2)).toBe(true);
    expect(getFoldFraction()).toBe(0);
    expect(seen.mock.calls.map((c) => c[0])).toEqual([0.5, 1, 0]);
    off();
    setFoldFraction(0.3);
    expect(seen).toHaveBeenCalledTimes(3);
    setFoldFraction(1);
  });
  it('a value the kernel would refuse (above 0, under 0.001) becomes 0', () => {
    setFoldFraction(0.0004);
    expect(getFoldFraction()).toBe(0);
    setFoldFraction(1);
  });
});
