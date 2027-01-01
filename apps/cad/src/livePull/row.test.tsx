import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/preact';
import type { PartJson } from '@kit/live-view';
import { patched } from '../docFields';
import { PullRow } from './PullUi';
import { patchOf, pullRow, RowAfterPull, type RowHost } from './row';

const part = (depth: number, count: number, width = '70') => ({ variables: [{ name: 'width', expr: width }], features: [{ id: 'F1', type: 'extrude', depth }, { id: 'F2', type: 'lpattern', count }] }) as unknown as PartJson;
const before = part(5, 8), pulled = part(9, 8), fitted = part(9, 12), spread = part(9, 8, '71');
const fit: RowHost['fit'] = async () => ({ count: 8, what: 'slots', options: [{ kind: 'fill', count: 12, doc: fitted }, { kind: 'spread', count: 8, doc: spread }] });
const host = (over: Partial<RowHost> = {}) => { const did: PartJson[][] = []; return { did, row: new RowAfterPull({ fit, replace: async (a, b) => { did.push([a, b]); return true; }, ...over }) }; };
afterEach(() => { cleanup(); pullRow.value = null; });

describe('a row after a pull', () => {
  it('offers to keep it, to fit more in or to spread it, and each replaces the pull', async () => {
    const { did, row } = host(), { container, getAllByRole } = render(<PullRow row={row} />);
    expect(container.textContent).toBe('');
    await act(() => row.offer('F1.C1', { doc: before, reply: {} }, pulled));
    const press = (i: number) => act(async () => { getAllByRole('radio')[i].click(); await new Promise((r) => setTimeout(r, 0)); });
    const now = () => getAllByRole('radio').map((x) => [x.textContent, x.getAttribute('aria-checked')]);
    expect(now()).toEqual([['Keep 8', 'true'], ['Fit 12', 'false'], ['Spread 8', 'false']]);
    await press(1);
    expect(now().map((x) => x[1])).toEqual(['false', 'true', 'false']);
    await press(0);
    expect(did).toEqual([[before, fitted], [before, pulled]]);                    // always from the part before the pull: one step
  });
  it('stays with what it was when the new part cannot be built, and does one thing at a time', async () => {
    let done!: (x: boolean) => void, asked = 0;
    const { row } = host({ replace: () => { asked++; return new Promise((r) => { done = r; }); } });
    await row.offer('F1.C1', { doc: before, reply: {} }, pulled);
    const a = row.choose(1);
    expect(pullRow.value!.busy).toBe(true);
    await row.choose(2);
    done(false); await a;
    expect([asked, pullRow.value!.busy, pullRow.value!.chosen]).toEqual([1, false, 0]);
  });
  it('is gone when the part changed meanwhile, also when the answer comes late', async () => {
    let say!: (x: never) => void;
    const { row } = host({ fit: () => new Promise((r) => { say = r as never; }) }), a = row.offer('F1.C1', { doc: before, reply: {} }, pulled);
    row.forget();
    say((await fit('', { doc: before, reply: {} }, pulled)) as never); await a;
    expect(pullRow.value).toBeNull();
    await host({ fit: async () => { throw new Error('no kernel'); } }).row.offer('F1.C1', { doc: before, reply: {} }, pulled);
    expect(pullRow.value).toBeNull();
  });
  it('writes only what differs', () => {
    expect(patchOf(before, fitted)).toEqual({ features: { F1: fitted.features[0], F2: fitted.features[1] } });
    for (const to of [pulled, fitted, spread]) expect(patched(before as never, patchOf(before, to))).toEqual(to);
  });
});
