import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs module without types
import { check, compareBudgets, loadBudget, sourceFiles } from './size_check.mjs';

// The peak of each pinned file's budget. The budget may lower a pin freely, but raising one, adding a
// new debt entry or dropping a pin is a deliberate decision: it has to be changed here too.
const PINNED: Record<string, number> = {
  'apps/cad/src/main.tsx': 684,
  'apps/cad/src/controller.ts': 2693,
  'apps/cad/src/FeatureOptions.tsx': 1982,
  'packages/aec/src/ifc.ts': 1516,
  'packages/ipt/src/index.ts': 3112,
  'packages/pycad/src/interpret.ts': 3745,
  'packages/script/src/recorder.ts': 2018,
  'packages/solidcraft/src/import.ts': 2318,
  'packages/viewport/src/viewport.ts': 3742,
};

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
  it('pins only ratchet down: no pin is raised, dropped or added', () => {
    const { maxLines, budget } = loadBudget();
    expect(maxLines).toBeLessThanOrEqual(1500);
    for (const [f, cap] of Object.entries(budget)) {
      expect(PINNED[f], `${f}: new budget entry - split the file instead of budgeting it`).toBeDefined();
      expect(cap, `${f}: pin raised above ${PINNED[f]}`).toBeLessThanOrEqual(PINNED[f]);
    }
    const files = new Set(sourceFiles());
    for (const [f, cap] of Object.entries(PINNED)) {
      if (!files.has(f)) continue;
      expect(typeof budget[f], `${f}: pinned file lost its budget entry (the cap would jump to maxLines)`).toBe('number');
      expect(budget[f], `${f}: pin raised above ${cap}`).toBeLessThanOrEqual(cap);
    }
  });
  it('compareBudgets accepts lowering a pin and rejects every raise', () => {
    const base = { maxLines: 1500, budget: { 'a.ts': 100, 'b.ts': 50 } };
    expect(compareBudgets(base, { maxLines: 1500, budget: { 'a.ts': 90, 'b.ts': 50 } })).toEqual([]);
    expect(compareBudgets(base, { maxLines: 1500, budget: { 'a.ts': 101, 'b.ts': 50 } })).toHaveLength(1);
    expect(compareBudgets(base, { maxLines: 1500, budget: { 'b.ts': 50 } })).toHaveLength(1);
    expect(compareBudgets(base, { maxLines: 1500, budget: { 'b.ts': 50 } }, (f: string) => f !== 'a.ts')).toEqual([]);
    expect(compareBudgets(base, { maxLines: 1500, budget: { 'a.ts': 100, 'b.ts': 50, 'c.ts': 1600 } })).toHaveLength(1);
    expect(compareBudgets(base, { maxLines: 2000, budget: { 'a.ts': 100, 'b.ts': 50 } })).toHaveLength(1);
  });
});
