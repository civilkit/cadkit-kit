import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs module without types
import { check, loadBudget, sourceFiles } from './size_check.mjs';

describe('source size budget', () => {
  it('every source file is within its budget', () => {
    const { violations } = check();
    expect(violations).toEqual([]);
  });
  it('the budget only names files that exist', () => {
    const { budget } = loadBudget();
    const files = new Set(sourceFiles());
    expect(Object.keys(budget).filter((f) => !files.has(f))).toEqual([]);
  });
});
