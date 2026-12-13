import { describe, expect, it } from 'vitest';
import { createMotionStore } from './store';
import { fakeDeps } from './testkit';
import '../i18n';

const flush = () => new Promise((r) => setTimeout(r, 0));
const solves = (calls: { solves: Array<{ poses: unknown[] }> }) => calls.solves.filter((c) => c.poses.length > 100).length;

/** A study 0 -> 6 mm solved once; returns the document's motion record as saved. */
async function solvedOnce(kernel = 'wasmA') {
  const store = createMotionStore();
  const f = fakeDeps({ kernel });
  store.attach(f.deps);
  store.use();
  await flush();
  store.newStudy();
  store.setAutoKey(false);
  store.addKey('F3');
  store.setValue('F3', 6);
  store.time.value = 4;
  store.addKey('F3');
  await store.build();
  return { store, ...f, motion: store.motion.value };
}

describe('solved pose cache in the store', () => {
  it('solving a study keeps the poses in the document, fresh', async () => {
    const { store, motion } = await solvedOnce();
    const entry = (motion as unknown as { solved?: Record<string, { n: number; key: string; kernel: string }> }).solved?.s1;
    expect(entry?.n).toBe(121);
    expect(entry?.kernel).toBe('wasmA');
    expect(store.cache.value).toBe('fresh');
  });

  it('a reopened document plays from the stored poses without asking the kernel', async () => {
    const first = await solvedOnce();
    const again = createMotionStore();
    const f = fakeDeps({ kernel: 'wasmA', motion: first.motion });
    again.attach(f.deps);
    again.use();
    await flush();
    expect(again.cache.value).toBe('fresh');
    const before = solves(f.calls);
    const sv = await again.build();
    expect(sv!.deltas).toHaveLength(121);
    expect(solves(f.calls)).toBe(before);
    expect(f.calls.solves.filter((c) => c.poses.length > 100)).toHaveLength(0);   // no frame was solved: the player has them from the document
    await again.seek(2);
    expect(again.pose.value).not.toBeNull();
  });

  it('a stale cache is never played: an edited assembly, an edited study or another kernel build, until Solve again', async () => {
    const first = await solvedOnce();
    const open = async (over: Parameters<typeof fakeDeps>[0]) => {
      const s = createMotionStore();
      const f = fakeDeps({ motion: first.motion, ...over });
      s.attach(f.deps);
      s.use();
      await flush();
      return { s, ...f };
    };
    for (const over of [{ kernel: 'wasmA', docKey: 'edited-assembly' }, { kernel: 'wasmB' }]) {
      const { s, calls } = await open(over);
      expect(s.cache.value).toBe('stale');
      expect(await s.build()).toBeNull();
      expect(s.studyProblem.value).toBe('staleSolve');
      await s.seek(2);
      expect(s.pose.value).toBeNull();                       // nothing stale is shown
      expect(calls.solves.filter((c) => c.poses.length > 100)).toHaveLength(0);
      const fresh = await s.resolve();                       // the button
      expect(fresh!.deltas).toHaveLength(121);
      expect(s.cache.value).toBe('fresh');
      expect(calls.solves.filter((c) => c.poses.length > 100)).toHaveLength(1);
    }
    // the study edited after the solve
    const s = createMotionStore();
    const f = fakeDeps({ kernel: 'wasmA', motion: first.motion });
    s.attach(f.deps);
    s.use();
    await flush();
    s.setDuration(2);
    expect(s.cache.value).toBe('stale');
    expect(await s.build()).toBeNull();
    expect(f.calls.solves.filter((c) => c.poses.length > 100)).toHaveLength(0);
  });

  it('a study that was never solved solves as before and nothing says stale', async () => {
    const store = createMotionStore();
    const f = fakeDeps({ kernel: 'wasmA' });
    store.attach(f.deps);
    store.use();
    await flush();
    store.newStudy();
    expect(store.cache.value).toBe('none');
  });

  it('Check collisions: on for a small mechanism, passed to the solve, and a change drops the poses', async () => {
    const store = createMotionStore();
    const f = fakeDeps({ kernel: 'wasmA' });
    store.attach(f.deps);
    store.use();
    await flush();
    store.newStudy();
    store.setAutoKey(false);
    store.addKey('F3'); store.setValue('F3', 6); store.time.value = 4; store.addKey('F3');
    expect(store.collides()).toBe(true);
    await store.build();
    expect(f.calls.solves.filter((c) => c.poses.length > 100).at(-1)!.opts).toMatchObject({ contact: true });
    expect(store.solvedChecked.value).toBe(true);
    store.setCollide(false);
    expect(store.solved.value).toBeNull();
    expect(store.collides()).toBe(false);
    await store.build();
    expect(f.calls.solves.filter((c) => c.poses.length > 100).at(-1)!.opts).toMatchObject({ contact: false });
  });

  it('a mechanism with more than 20 moving parts defaults to no collision check, unless the study says so', async () => {
    const store = createMotionStore();
    const comps = Array.from({ length: 30 }, (_, i) => ({ id: 'P' + i, place: undefined }));
    const f = fakeDeps({ kernel: 'wasmA', components: () => comps as never });
    store.attach(f.deps);
    store.use();
    await flush();
    store.movable.value = new Set(comps.map((c) => c.id));
    store.newStudy();
    expect(store.collides()).toBe(false);
    store.setCollide(true);
    expect(store.collides()).toBe(true);
  });
});
