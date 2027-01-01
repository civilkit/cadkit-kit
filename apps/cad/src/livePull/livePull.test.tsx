import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, act } from '@testing-library/preact';
import type { FacePull, PartJson, PullPlan, PullState } from '@kit/live-view';
import { patched } from '../docFields';
import { editOf } from './commit';
import { PullChoice, PullHint, PullMeanings, PullMeter, liveNote } from './PullUi';
import { meterNow, noteFor, pullDone, pullNow } from './state';

const doc = { variables: [{ name: 'width', expr: '70' }], features: [{ id: 'F1', type: 'sketch' }, { id: 'F2', type: 'extrude', depth: 5 }] } as unknown as PartJson;
const plan = (over: Partial<PullPlan>): PullPlan => ({ id: 'a', label: 'Width', numbers: [], range: [-5, 5], docAt: () => doc, sideEffects: ['2 other faces move'], ...over });
const state = (over: Partial<PullState>): PullState => ({ face: 'F2.C1', phase: 'pulling', plans: [plan({})], chosen: 0, d: 1, numbers: [], picture: 'between', err: 0, ...over });

afterEach(() => { cleanup(); pullNow.value = null; pullDone.value = null; meterNow.value = null; });

describe('a finished pull as one edit', () => {
  it('passes ordinary operations on', () => {
    const ops = [{ op: 'set', id: 'F2', path: 'depth', value: 8 }];
    expect(editOf(doc, plan({ opsAt: () => ops }), 3)).toEqual({ ops });
  });
  it('turns a variable into document fields, with the steps that changed along with it', () => {
    const after = { ...doc, variables: [{ name: 'width', expr: '80' }], features: [doc.features[0], { ...doc.features[1], depth: 6 }] } as PartJson;
    const e = editOf(doc, plan({ opsAt: () => [{ op: 'variables', variables: after.variables }, { op: 'set', id: 'F2', path: 'depth', value: 6 }], docAt: () => after }), 10);
    expect(e).toEqual({ patch: { variables: after.variables, features: { F2: after.features[1] } } });
    expect(patched(doc as never, (e as { patch: object }).patch)).toEqual(after);
  });
});

describe('what a pull shows', () => {
  it('lights the owning row up only while pulling', () => {
    const numbers = [{ feature: 'F2', field: 'depth', name: 'Depth', from: 5, to: 8, unit: 'mm' }];
    expect(noteFor(state({ numbers, phase: 'ready' }), 'F2')).toBeNull();
    const { container } = render(<div>{liveNote('F2')}{liveNote('F1')}</div>);
    expect(container.textContent).toBe('');
    act(() => { pullNow.value = state({ numbers }); });
    expect(container.textContent).toBe('8 mm');
  });
  it('says why a face stays, and when a picture is not checked', () => {
    const { container } = render(<PullHint />);
    act(() => { pullNow.value = state({ phase: 'fixed', reason: 'It stands on the Top plane.' }); });
    expect(container.textContent).toBe('It stands on the Top plane.');
    act(() => { pullNow.value = state({ picture: 'guess' }); });
    expect(container.querySelector('.warn')?.textContent).toContain('not checked');
  });
  it('offers the other meanings', () => {
    const got: number[] = [], pull = { choose: (i: number) => { got.push(i); } } as unknown as FacePull;
    pullNow.value = state({ phase: 'ready', plans: [plan({}), plan({ id: 'b', label: 'Depth' })] });
    const { getAllByRole } = render(<PullMeanings pull={pull} />);
    const b = getAllByRole('radio');
    expect(b.map((x) => [x.textContent, x.getAttribute('aria-checked')])).toEqual([['Width', 'true'], ['Depth', 'false']]);
    b[1].click();
    expect(got).toEqual([1]);
  });
  it('offers all equal shapes or only one while pointed at, and after letting go', () => {
    const got: string[] = [], pull = { choose: (i: number) => { got.push(`choose ${i}`); }, instead: (i: number) => { got.push(`instead ${i}`); } } as unknown as FacePull;
    const all = plan({ id: 'all', scope: 'matching', pair: 'one', count: 7 }), one = plan({ id: 'one', scope: 'one', pair: 'all' });
    pullNow.value = state({ phase: 'ready', plans: [all, one, plan({ id: 'c', label: 'Spacing' })] });
    const { container, getAllByRole } = render(<><PullChoice pull={pull} /><PullMeanings pull={pull} /></>);
    expect(getAllByRole('radio').map((x) => [x.textContent, x.getAttribute('aria-checked')])).toEqual([['All 7', 'true'], ['Only this one', 'false'], ['Spacing', 'false']]);
    getAllByRole('radio')[1].click();
    act(() => { pullNow.value = null; pullDone.value = { face: 'F2.C1', d: 3, before: doc, pair: [all, one], chosen: 1, busy: false }; });
    expect(container.textContent).toBe('ChangedAll 7Only this one');
    getAllByRole('radio')[0].click();
    expect(got).toEqual(['choose 1', 'instead 0']);
  });
  it('counts frames', () => {
    meterNow.value = { shown: 60, inTime: 0.95, median: 8.4, p90: 12, worst: 30, late: 2, refreshes: 62, step: 16.7 };
    const { container } = render(<PullMeter />);
    expect(container.textContent).toBe('60 frames, 95% within 16.7 ms, typical 8.4 ms');
  });
});
