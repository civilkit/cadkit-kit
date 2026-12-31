import { describe, expect, it, vi } from 'vitest';
import { createStressStore, type StressDeps } from './store';
import { sampleSetup } from '../sample';
import type { StressRequest } from './request';

// a tetrahedron as the part F4
const P = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]];
const mesh = { positions: [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].flatMap((t) => t.flatMap((i) => P[i]!)), triFace: [0, 1, 2, 3], faceIds: ['F4:a', 'F4:b', 'F4:c', 'F4:d'] };
const frame = { t: 0, held: true, probes: [{}], joints: [], bodies: [0, 1, 2].map(() => ({ pos: [0, 0, 0], rot: [1, 0, 0, 0] })), forces: [{ body: 1, at: [0, 0, 0], force: [0, 0, 5], moment: [0, 0, 0] }, { body: 0, at: [0, 0, 0], force: [0, 0, 9], moment: [0, 0, 0] }] };
const answer = { ok: true, nodes: P, boundaryFaces: [], vonMises: [1, 2, 3, 4], maxVonMises: { value: 141.7 }, maxDisplacement: { value: 0.25 }, yieldSafetyFactor: 1.76, warnings: [] };

const make = (over: Partial<StressDeps> = {}) => {
  const store = createStressStore();
  const deps: StressDeps = {
    mesh: vi.fn(async () => mesh), componentOf: (f) => f.split(':')[0], solveStatics: vi.fn(async () => frame as never),
    analyse: vi.fn(async (_r: StressRequest) => answer as never), show: vi.fn(), ...over,
  };
  store.attach(deps);
  return { store, deps };
};

describe('the stress check', () => {
  it('sends only the chosen part and the forces on its body, then shows the result', async () => {
    const { store, deps } = make();
    await store.run(sampleSetup(), 'F4');
    const sent = vi.mocked(deps.analyse).mock.calls[0]![0];
    expect(sent.mesh.triangles.length).toBe(4);
    expect(sent.loads.map((l) => l.force)).toEqual([[0, 0, 5]]);
    expect(sent.balanced).toBe(true);
    expect(store.result.value).toMatchObject({ peak: 141.7, deflection: 0.25, safety: 1.76 });
    expect(deps.show).toHaveBeenLastCalledWith(expect.objectContaining({ colors: expect.anything() }));
  });
  it('says why when the solver refuses the part', async () => {
    const { store } = make({ analyse: async () => ({ ok: false, error: { code: 'self_intersection', message: 'x' } }) as never });
    await store.run(sampleSetup(), 'F4');
    expect(store.problem.value).toBe('notSolid');
    expect(store.result.value).toBeNull();
  });
  it('clearing takes the colours off', async () => {
    const { store, deps } = make();
    await store.run(sampleSetup(), 'F4');
    store.clear();
    expect(deps.show).toHaveBeenLastCalledWith(null);
    expect(store.result.value).toBeNull();
  });
});
