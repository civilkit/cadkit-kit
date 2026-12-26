// Two joints of one kind between the same two parts (a door on two hinges) move one and the same way: only the slider being moved is asked for.
import { describe, expect, it } from 'vitest';
import { createMotionStore } from './store';
import { fakeDeps } from './testkit';

const end = (component: string, id: string) => ({ kind: 'connector', id, component });
const joint = (id: string, a: string, b: string, k: string) => ({ id, type: 'mate', kind: 'revolute', a: end(a, k), b: end(b, k) });
const FEATURES = [{ id: 'F1', type: 'insertPart' }, { id: 'F2', type: 'insertPart' }, { id: 'F3', type: 'insertPart' },
  joint('F4', 'F2', 'F1', 'L1'), joint('F5', 'F2', 'F1', 'L2'), joint('F6', 'F1', 'F3', 'R1'), joint('F7', 'F3', 'F1', 'R2')];

const open = () => {
  const { deps, calls } = fakeDeps({ features: FEATURES as never });
  const store = createMotionStore();
  store.attach(deps);
  const asked = () => calls.solves.at(-1)!.poses[0];
  return { store, asked, settle: () => new Promise((r) => setTimeout(r, 0)) };
};

describe('motion store: paired joints', () => {
  it('asks only for the slider being moved of two hinges on one door, whichever way round they were picked', async () => {
    const { store, asked, settle } = open();
    store.setValue('F4', 90); await settle();
    store.setValue('F6', 40); await settle();
    expect(asked()).toEqual({ F4: 90, F6: 40 });
    store.setValue('F5', 30); await settle();
    expect(asked()).toEqual({ F5: 30, F6: 40 });
    store.setValue('F7', -10); await settle();
    expect(asked()).toEqual({ F5: 30, F7: -10 });
  });
});
