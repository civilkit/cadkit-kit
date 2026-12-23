import { describe, expect, it } from 'vitest';
import { isIntended, readMarks, withMark, withoutMark } from './overlaps';

describe('intended overlaps', () => {
  const marks = withMark([], '@body:F2.C0', '@body:F4.C0', -12.34567);
  it('matches the pair either way round', () => {
    expect(isIntended(marks, '@body:F4.C0', '@body:F2.C0', 12.3457)).toBe(true);
    expect(isIntended(marks, '@body:F2.C0', '@body:F9.C0', 12)).toBe(false);
  });
  it('reports the pair again once the overlap grows', () => {
    expect(isIntended(marks, '@body:F2.C0', '@body:F4.C0', 12.9)).toBe(true);
    expect(isIntended(marks, '@body:F2.C0', '@body:F4.C0', 20)).toBe(false);
  });
  it('reads the document field and leaves nothing behind when the last mark goes', () => {
    expect(readMarks({ allowedOverlaps: [...marks, { a: 1 }] })).toEqual(marks);
    expect(withoutMark(marks, '@body:F4.C0', '@body:F2.C0')).toBeNull();
  });
});
