import { describe, expect, it } from 'vitest';
import { posix, win32 } from 'node:path';
// @ts-expect-error plain script module
import { inside } from './inside.mjs';

describe('inside(root, path)', () => {
  it('works with either path separator', () => {
    expect(inside('C:\\work\\kit', 'C:\\work\\kit\\dist-cli', win32)).toBe(true);
    expect(inside('/work/kit', '/work/kit/dist-cli', posix)).toBe(true);
  });
  it('refuses the root itself and anything outside it', () => {
    expect(inside('/work/kit', '/work/kit', posix)).toBe(false);
    expect(inside('/work/kit', '/work/kit-other', posix)).toBe(false);
    expect(inside('/work/kit', '/work', posix)).toBe(false);
    expect(inside('C:\\work\\kit', 'D:\\kit\\out', win32)).toBe(false);
  });
});
