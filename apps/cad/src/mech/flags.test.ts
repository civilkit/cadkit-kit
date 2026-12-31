// The solver marks what it could not determine and what the loads could not balance: neither may be shown as a number.
import { describe, expect, it, vi } from 'vitest';
import { createMechStore, type MechDeps } from './store';
import { sampleSetup } from './sample';
import type { Request } from './suspension';

const c = sampleSetup().corner;
const attach = (probe: object, frame: object) => {
  const run = vi.fn(async (q: Request) => ({ error: null, frames: Array.from({ length: q.steps }, (_, i) => ({ t: i, ...frame, bodies: q.bodies.map((b) => ({ pos: b.origin, rot: [1, 0, 0, 0] })), probes: [{ camber: -1, toe: 0.5, caster: 4, centre: c.wheelCentre, ...probe }], joints: [{ reaction: [0, 3, 4] }, { reaction: [6, 0, 8] }, {}, {}, { tension: 5 }, { tension: -9 }] })) }));
  const store = createMechStore();
  const deps: MechDeps = { docKey: 'a', setup: sampleSetup(), run, show: vi.fn(), save: vi.fn() };
  store.attach(deps);
  return store;
};

describe('what the solver could not determine or balance', () => {
  it('shows no angles or curves for a pose the joints leave free, and says so', async () => {
    const store = attach({ determined: false }, { balanced: true, determined: false, held: false });
    await store.setPose(0, 0);
    await store.refreshCurves();
    expect(store.reading.value).toBeNull();
    expect(store.problem.value).toEqual({ kind: 'loose' });
    expect(store.curves.value).toEqual({ travel: [], steer: [] });
  });
  it('still shows the forces when the loads balance but something is free', async () => {
    const store = attach({ determined: true }, { balanced: true, determined: false, held: false });
    await store.setPose(0, 0);
    expect(store.forces.value).toMatchObject({ spring: -9, tieRod: 5 });
  });
  it('shows no forces when the loads do not balance', async () => {
    const store = attach({ determined: true }, { balanced: false, determined: true, held: false });
    await store.setPose(0, 0);
    expect(store.forces.value).toBeNull();
    expect(store.reading.value).not.toBeNull();
  });
});
