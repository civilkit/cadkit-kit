import { describe, expect, it, vi } from 'vitest';
import { createMechStore, readSetup, type MechDeps } from './store';
import { sampleSetup } from './sample';

const make = (setup: unknown) => {
  const store = createMechStore();
  const deps: MechDeps = { docKey: 'a', setup, names: { F1: 'Frame', F2: 'Knuckle' }, run: vi.fn(async () => null), show: vi.fn(), save: vi.fn() };
  store.attach(deps);
  return { store, deps };
};

describe('setting up a suspension on your own assembly', () => {
  it('starts from a template with every hardpoint and nothing bound, and saves it', () => {
    const { store, deps } = make(undefined);
    store.create();
    const s = store.setup.value!;
    expect(readSetup(s)).not.toBeNull();
    expect(s.bind).toEqual({ upright: [], lowerArm: [], upperArm: [], tieRod: [], rack: [] });
    expect(deps.save).toHaveBeenCalledWith(s);
  });

  it('a click while picking a hardpoint sets that point, once', async () => {
    const { store, deps } = make(sampleSetup());
    store.startPick({ kind: 'point', name: 'upperBall' });
    await store.picked({ comp: 'F2', point: [1.00000001, 2.004999, 3] });
    expect(store.setup.value!.corner.upperBall).toEqual([1, 2, 3]);
    expect(store.picking.value).toBeNull();
    expect(deps.save).toHaveBeenCalledTimes(1);
  });

  it('a click while picking parts adds the clicked part to the role, and a second takes it off', async () => {
    const { store } = make(undefined);
    store.create();
    store.startPick({ kind: 'part', role: 'upright' });
    await store.picked({ comp: 'F2', point: [0, 0, 0] });
    expect(store.setup.value!.bind.upright).toEqual(['F2']);
    store.startPick({ kind: 'part', role: 'upright' });
    await store.picked({ comp: 'F2', point: [0, 0, 0] });
    expect(store.setup.value!.bind.upright).toEqual([]);
  });

  it('pressing the same pick button again stops picking', () => {
    const { store } = make(sampleSetup());
    store.startPick({ kind: 'point', name: 'upperBall' });
    store.startPick({ kind: 'point', name: 'upperBall' });
    expect(store.picking.value).toBeNull();
  });
});
