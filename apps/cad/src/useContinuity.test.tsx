import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/preact';
import { useContinuity, type ContinuityHost } from './useContinuity';
import { createContinuityStore } from './continuityState';
import { DEFAULT_TOL, type ContReport } from './continuity';

afterEach(cleanup);
const sample = (x: number, g2: number) => ({ at: [x, 0, 0], gap: 0, angle: 0, g2, g3: null, status: 'fail' as const });
const report: ContReport = { required: 'G2', tol: DEFAULT_TOL, edges: [{ key: 'A|B#0', faces: ['A', 'B'], kind: 'judged', status: 'fail', length: 1, max: [0, 0, 0.5, null], worst: null, samples: [sample(0, 0.5), sample(1, 0.5)] }] };

function Probe(p: { host: ContinuityHost; store: ReturnType<typeof createContinuityStore>; sel: string[]; set(l: unknown): void; blocked?: boolean }) {
  useContinuity(p.host, p.store, p.sel, p.set, !!p.blocked);
  return null;
}
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('useContinuity', () => {
  it('asks nothing while off', async () => {
    const store = createContinuityStore(), continuity = vi.fn(async () => report), set = vi.fn();
    render(<Probe host={{ revision: 0, continuity }} store={store} sel={['A', 'B']} set={set} />);
    await flush();
    expect(continuity).not.toHaveBeenCalled();
    expect(set).toHaveBeenLastCalledWith(null);
  });
  it('when on, asks for the picked faces and hands the coloured edge to the viewport', async () => {
    const store = createContinuityStore(); store.on.value = true;
    const continuity = vi.fn(async () => report), set = vi.fn();
    render(<Probe host={{ revision: 0, continuity }} store={store} sel={['A', 'B']} set={set} />);
    await flush();
    expect(continuity).toHaveBeenCalledWith(['A', 'B'], { required: 'G2', whole: false });
    expect(store.view.value.state).toBe('ok');
    const lines = set.mock.calls.at(-1)![0] as Array<{ points: number[][]; ratios: number[] }>;
    expect(lines).toHaveLength(1);
    expect(lines[0].ratios[0]).toBeCloseTo(10);
  });
  it('with nothing usable picked it shows the hint and clears the edges; a failed request shows the error', async () => {
    const store = createContinuityStore(); store.on.value = true;
    const set = vi.fn();
    render(<Probe host={{ revision: 0, continuity: async () => null }} store={store} sel={[]} set={set} />);
    await flush();
    expect(store.view.value.state).toBe('hint');
    expect(set).toHaveBeenLastCalledWith(null);
    cleanup();
    render(<Probe host={{ revision: 0, continuity: async () => null }} store={store} sel={['A', 'B']} set={set} />);
    await flush();
    expect(store.view.value.state).toBe('error');
  });
  it('whole body asks for every edge without a selection; a sketch in progress blocks it', async () => {
    const store = createContinuityStore(); store.on.value = true; store.whole.value = true;
    const continuity = vi.fn(async () => report), set = vi.fn();
    render(<Probe host={{ revision: 0, continuity }} store={store} sel={[]} set={set} />);
    await flush();
    expect(continuity).toHaveBeenCalledWith([], { required: 'G2', whole: true });
    cleanup();
    continuity.mockClear();
    render(<Probe host={{ revision: 0, continuity }} store={store} sel={[]} set={set} blocked />);
    await flush();
    expect(continuity).not.toHaveBeenCalled();
    expect(store.view.value.state).toBe('hint');
  });
});
