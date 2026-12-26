// The kernel reports where every joint ended up (`poses[k].values`): a slider nobody set shows that, and it is never sent back.
import { describe, expect, it } from 'vitest';
import type { SolveReply } from '@kit/motion';
import { createMotionStore, type MotionDeps } from './store';
import { fakeDeps, frame } from './testkit';

const end = (component: string, id: string) => ({ kind: 'connector', id, component });
const joint = (id: string, k: string) => ({ id, type: 'mate', kind: 'revolute', a: end('F2', k), b: end('F1', k) });
const FEATURES = [{ id: 'F1', type: 'insertPart' }, { id: 'F2', type: 'insertPart' }, joint('F4', 'L1'), joint('F5', 'L2')];

/** Two hinges on one door: both read the angle of whichever was asked for. Past 100 degrees nothing solves. */
const open = () => {
  const asked: Array<Record<string, number>> = [];
  const solve: MotionDeps['solve'] = async (poses) => {
    asked.push(poses[0]!);
    const reply: SolveReply = {
      drivers: ['F4', 'F5'].map((mate) => ({ mate, kind: 'angle' as const, unit: 'deg', value: 0 })),
      poses: poses.map((p) => {
        const v = p.F4 ?? p.F5 ?? 0;
        return v > 100 ? { ok: false, places: [], error: 'x' } : { ok: true, places: [{ id: 'F1', place: frame(0) }, { id: 'F2', place: frame(0, v) }], values: { F4: v, F5: v } };
      }),
    };
    return reply;
  };
  const { deps } = fakeDeps({ features: FEATURES as never, solve });
  const store = createMotionStore();
  store.attach(deps);
  return { store, asked, settle: () => new Promise((r) => setTimeout(r, 0)) };
};

describe('motion store: values the kernel reports', () => {
  it('shows the other hinge where it really is, without asking for it', async () => {
    const { store, asked, settle } = open();
    store.setValue('F4', 90); await settle();
    expect(store.shown('F5')).toBe(90);
    store.setValue('F4', 45); await settle();
    expect(store.shown('F5')).toBe(45);
    expect(asked.at(-1)).toEqual({ F4: 45 });
    store.setValue('F5', 30); await settle();
    expect(asked.at(-1)).toEqual({ F5: 30 });
    expect(store.shown('F4')).toBe(30);
  });

  it('keeps the last good reading when a value is refused, and forgets it on reset', async () => {
    const { store, settle } = open();
    store.setValue('F4', 60); await settle();
    store.setValue('F4', 120); await settle();
    expect(store.shown('F4')).toBe(60);
    expect(store.shown('F5')).toBe(60);
    store.reset();
    expect(store.shown('F5')).toBe(0);
  });

  it('keys the value on screen', async () => {
    const { store, settle } = open();
    store.newStudy();
    store.setValue('F4', 70); await settle();
    store.addKey('F5');
    expect(store.study()!.tracks.find((k) => k.driver === 'F5')!.keys[0]!.v).toBe(70);
  });

  it('lets the playhead take over from an earlier reading', async () => {
    const { store, settle } = open();
    store.newStudy();
    store.setValue('F4', 20); await settle();
    store.addKey('F4');
    await store.seek(0);
    expect(store.shown('F5')).toBe(0);
  });
});
