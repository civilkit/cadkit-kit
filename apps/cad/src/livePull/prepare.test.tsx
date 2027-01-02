import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, act } from '@testing-library/preact';
import { signal } from '@preact/signals-core';

const hovered = vi.fn();
vi.mock('@kit/live-view', () => ({
  FacePull: class { state = null; done = null; pulling = false; hover = hovered; pin() {} prepare() {} reset() {} forget() {} },
  Planner: class { close() {} }, PullShelf: class { close() {} }, BetweenSource: class {},
  anchorOf: () => null, facesInView: () => [], stopsOf: () => [],
}));
let built: (() => void) | null = null;
const reply = { ok: true, result: { body: { faces: [{ id: 'F2.C1', planar: true }, { id: 'F2.C2', planar: true }] } } };
const livePool = vi.fn(async () => ({ workers: [{ request: () => new Promise((r) => { built = () => r(reply); }) }], pool: {}, front: {}, live: false }));
vi.mock('./pool', () => ({ livePool, livePoolStarted: () => false }));
const { useLivePull } = await import('./useLivePull');

afterEach(() => { cleanup(); livePool.mockClear(); hovered.mockClear(); built = null; });

function mount(possible = true) {
  const store = { hover: signal<string | null>(null), selection: signal<string[]>([]) };
  const viewport = { live: { possible }, cameraState: () => ({ pos: [0, 0, 0] }) };
  const deps = { on: true, others: false, meter: false, store, wasmUrl: () => 'ck.wasm', viewport: () => viewport,
    controller: { revision: 1, document: () => ({ features: [] }), bodyFaces: () => ({ faceIds: ['F2.C1', 'F2.C2'] }) }, commitInPlace: async () => {} };
  const Host = () => { useLivePull({ ...deps } as never); return <div />; };
  const view = render(<Host />);
  const pick = (...ids: string[]) => act(async () => { store.selection.value = ids; view.rerender(<Host />); await new Promise((r) => setTimeout(r, 0)); });
  return { pick };
}

describe('getting a pull ready from a selection', () => {
  it('starts when a face is selected, without the pointer having rested on it', async () => {
    const t = mount();
    expect(livePool).not.toHaveBeenCalled();
    await t.pick('F2.C1');
    expect(livePool).toHaveBeenCalledTimes(1);
  });
  it('does not start for an edge, for two faces, or where the view cannot draw a pull', async () => {
    const t = mount();
    await t.pick('F2.e1');
    await t.pick('F2.C1', 'F2.C2');
    expect(livePool).not.toHaveBeenCalled();
    await mount(false).pick('F2.C1');
    expect(livePool).not.toHaveBeenCalled();
  });
  it('puts the arrow on the face selected now, not on the one it started building for', async () => {
    const t = mount();
    await t.pick('F2.C1');
    await t.pick('F2.C2');
    await act(async () => { built!(); await new Promise((r) => setTimeout(r, 0)); });
    expect(hovered.mock.calls.map((c) => c[0])).toEqual(['F2.C2']);
  });
});
