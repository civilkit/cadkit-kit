import { describe, expect, it } from 'vitest';
import { importShownIn, importTarget, tabChangeBlocked } from './importTab';

describe('import and tabs', () => {
  const open = (ids: number[]) => (id: number) => ids.includes(id);
  it('loads straight away when the origin tab is still the active one', () => {
    expect(importTarget(1, 1, open([1, 2]))).toBe('here');
  });
  it('goes back to the origin tab when the user switched away mid-import', () => {
    expect(importTarget(1, 2, open([1, 2]))).toBe('switch');
  });
  it('drops the result when the origin tab was closed, never loading into another tab', () => {
    expect(importTarget(1, 2, open([2, 3]))).toBe('closed');
  });
  it('shows the Opening card only in the tab that began the import', () => {
    expect(importShownIn(1, 1)).toBe(true);
    expect(importShownIn(1, 2)).toBe(false);
  });
});

describe('tabs while an import loads into its tab', () => {
  it('lets the user change tabs freely when no import is loading', () => {
    for (const op of ['switch', 'add', 'close'] as const) expect(tabChangeBlocked(false, op, 2, 1)).toBe(false);
  });
  it('refuses to add a tab, to switch to another tab and to close the active tab mid-load (the part would land in no tab)', () => {
    expect(tabChangeBlocked(true, 'add', -1, 1)).toBe(true);
    expect(tabChangeBlocked(true, 'switch', 2, 1)).toBe(true);
    expect(tabChangeBlocked(true, 'close', 1, 1)).toBe(true);
  });
  it('still allows what cannot disturb the load: staying on the tab, closing another one', () => {
    expect(tabChangeBlocked(true, 'switch', 1, 1)).toBe(false);
    expect(tabChangeBlocked(true, 'close', 2, 1)).toBe(false);
  });
});
