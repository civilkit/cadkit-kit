import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/preact';
import type { MotionDoc } from '@kit/motion';
import { createMotionStore, type MotionDeps } from './store';
import { PhysicsSection } from './PhysicsSection';
import type { MatesReport, RunReply } from './dynamics';

afterEach(cleanup);

const mates = (o: Partial<MatesReport> = {}): MatesReport => ({
  ground: ['base'], unmapped: [], joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F3' }],
  bodies: [{ name: 'arm', components: ['arm'], origin: [100, 0, 0], mass: 1, centre: [100, 0, 0], inertia: [1, 1, 1, 0, 0, 0] }], ...o,
});
const frames: RunReply = { frames: [0, 1, 2].map((i) => ({ t: i / 30, bodies: [{ pos: [100, 0, -i], rot: [1, 0, 0, 0] }] })) };

function setup(reply: MatesReport) {
  const store = createMotionStore();
  const attach = (motion: unknown) => store.attach({
    docKey: 'd', features: [], motion, components: () => [{ id: 'base' }, { id: 'arm' }], nameOf: (id: string) => (id === 'F3' ? 'Hinge 1' : id),
    solve: async () => ({ drivers: [], poses: [] }), sweep: async () => ({}) as never, show: () => {}, copyToLimits: async () => null,
    save: (m: MotionDoc) => attach(m),
    dynamics: { mates: async () => reply, run: async () => frames },
  } as MotionDeps);
  attach(undefined);
  const view = render(<PhysicsSection store={store} />);
  fireEvent.click(view.getByRole('radio', { name: 'Accurate, no contact' }));
  return { store, view };
}

describe('the accurate mode of Physics', () => {
  it('runs the motion into a study that a second run replaces', async () => {
    const { store, view } = setup(mates());
    expect(view.queryByRole('button', { name: 'Play' })).toBeNull();
    for (const _ of [0, 1]) {
      fireEvent.click(view.getByRole('button', { name: 'Run' }));
      await waitFor(() => expect(view.getByText(/Saved as the study/)).toBeTruthy());
    }
    expect(store.studies().map((s) => s.name)).toEqual(['Motion under gravity']);
    expect(view.getByText(/2700 kg\/m³ assumed for: base, arm/)).toBeTruthy();
  });
  it('says what holds it back, by name, and saves nothing', async () => {
    const { store, view } = setup(mates({ joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F3', min: 0, max: 90 }] }));
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(view.getByRole('alert').textContent).toMatch(/limits.*Hinge 1/i));
    expect(store.studies()).toEqual([]);
  });
  it('does not claim a study was saved when the assembly changed during the run', async () => {
    const store = createMotionStore();
    const attach = (docKey: string) => store.attach({
      docKey, features: [], motion: undefined, components: () => [{ id: 'arm' }], nameOf: (id: string) => id,
      solve: async () => ({ drivers: [], poses: [] }), sweep: async () => ({}) as never, show: () => {}, copyToLimits: async () => null, save: () => {},
      dynamics: { mates: async () => mates(), run: async () => { attach('changed'); return frames; } },
    } as MotionDeps);
    attach('d');
    expect((await store.runDynamics(1)).kind).toBe('stale');
    expect(store.studies()).toEqual([]);
  });
  it('a second run of the same length has its own study key, so undo brings back the first run', async () => {
    const { store, view } = setup(mates());
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(store.studies()).toHaveLength(1));
    const first = store.studies()[0]!.run;
    expect(first).toBeTruthy();
    await new Promise((r) => setTimeout(r, 5));
    await store.runDynamics(3);
    expect(store.studies()[0]!.run).not.toBe(first);
  });
  it('lists a material it does not know as assumed, and says runs start as assembled', async () => {
    const store = createMotionStore();
    let asked: Record<string, number> = {};
    store.attach({
      docKey: 'd', features: [], motion: undefined, components: () => [{ id: 'arm' }], nameOf: (id: string) => id, materialOf: () => 'unobtainium',
      solve: async () => ({ drivers: [], poses: [] }), sweep: async () => ({}) as never, show: () => {}, copyToLimits: async () => null, save: () => {},
      dynamics: { mates: async (d: Record<string, number>) => { asked = d; return mates(); }, run: async () => frames },
    } as MotionDeps);
    const out = await store.runDynamics(1);
    expect([asked, out.kind === 'done' && out.assumed]).toEqual([{ arm: 2700 }, ['arm']]);
    const view = render(<PhysicsSection store={store} />);
    fireEvent.click(view.getByRole('radio', { name: 'Accurate, no contact' }));
    expect(view.getByText(/as they are assembled/)).toBeTruthy();
  });
});

describe('Cancel', () => {
  it('stops the run and saves nothing', async () => {
    const store = createMotionStore();
    let ran = false;
    const attach = (motion: unknown) => store.attach({
      docKey: 'd', features: [], motion, components: () => [{ id: 'arm' }], nameOf: (id: string) => id,
      solve: async () => ({ drivers: [], poses: [] }), sweep: async () => ({}) as never, show: () => {}, copyToLimits: async () => null, save: (m: MotionDoc) => attach(m),
      dynamics: { mates: async () => mates(), run: (_q: unknown, signal?: AbortSignal) => new Promise((_ok, fail) => { ran = true; signal!.addEventListener('abort', () => fail(new Error('aborted'))); }) },
    } as MotionDeps);
    attach(undefined);
    const view = render(<PhysicsSection store={store} />);
    fireEvent.click(view.getByRole('radio', { name: 'Accurate, no contact' }));
    expect(view.queryByRole('button', { name: 'Cancel' })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(ran).toBe(true));
    fireEvent.click(view.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(view.getByRole('button', { name: 'Run' })).toBeTruthy());
    expect(view.queryByRole('alert')).toBeNull();
    expect(store.studies()).toEqual([]);
  });
});

describe('another document', () => {
  it('a switch to a copy of the same assembly stops the run: nothing is saved there', async () => {
    const store = createMotionStore();
    let aborted = false, saves = 0;
    const attach = (documentId: string) => store.attach({
      documentId, docKey: 'same', features: [], motion: undefined, components: () => [{ id: 'arm' }], nameOf: (id: string) => id,
      solve: async () => ({ drivers: [], poses: [] }), sweep: async () => ({}) as never, show: () => {}, copyToLimits: async () => null, save: () => { saves++; },
      dynamics: { mates: async () => mates(), run: (_q: unknown, signal?: AbortSignal) => new Promise((_ok, fail) => { signal!.addEventListener('abort', () => { aborted = true; fail(new Error('aborted')); }); attach('d2'); }) },
    } as MotionDeps);
    attach('d1');
    expect((await store.runDynamics(1)).kind).toBe('stale');
    expect([aborted, saves]).toEqual([true, 0]);
  });
});
