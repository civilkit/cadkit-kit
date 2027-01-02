import { describe, expect, it } from 'vitest';
import { densitiesFor, dynamicsRequest, runDynamics, type DynamicsIo, type MatesReport } from './dynamics';

const body = (name: string, o: Partial<MatesReport['bodies'][number]> = {}): MatesReport['bodies'][number] => ({ name, components: [name], origin: [0, 0, 0], mass: 2, centre: [100, 0, 0], inertia: [1, 2, 3, 0, 0, 0], ...o });
const report = (o: Partial<MatesReport> = {}): MatesReport => ({ ground: ['F1'], bodies: [body('F2')], joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F3' }], unmapped: [], ...o });
const opts = { duration: 3, up: 'z' as const };

describe('the request for a motion under gravity', () => {
  it('passes the bodies with their mass, centre and inertia, and asks for 30 frames a second with gravity down', () => {
    const q = dynamicsRequest(report(), opts);
    expect(q.ok && q.request).toMatchObject({ type: 'mbdRun', bodies: [{ name: 'F2', mass: 2, centre: [100, 0, 0], inertia: [1, 2, 3, 0, 0, 0] }], dynamics: { duration: 3, gravity: [0, 0, -9806.65] } });
    expect(q.ok && q.request.dynamics.output).toBeCloseTo(1 / 30);
    const y = dynamicsRequest(report(), { ...opts, up: 'y' });
    expect(y.ok && y.request.dynamics.gravity).toEqual([0, -9806.65, 0]);
  });
  it('runs at most 20 s: a study holds 600 frames', () => {
    const q = dynamicsRequest(report(), { ...opts, duration: 60 });
    expect(q.ok && q.request.dynamics).toMatchObject({ duration: 20 });
    expect(q.ok && q.request.dynamics.output).toBeCloseTo(1 / 30);
  });
  it.each([
    ['nothing is fixed', report({ ground: [] }), 'noGround', []],
    ['a mate the joints leave out', report({ unmapped: [{ mate: 'F9', reason: 'cylindrical' }] }), 'unmapped', ['F9']],
    ['a limit, which would be ignored', report({ joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F3', min: 0, max: 90 }] }), 'limits', ['F3']],
    ['a part with no mass', report({ bodies: [body('F2', { mass: undefined, components: ['F2', 'F4'] })] }), 'noMass', ['F2', 'F4']],
    ['nothing that can move', report({ bodies: [], joints: [] }), 'nothingMoves', []],
  ] as const)('is held back, naming the parts: %s', (_n, r, why, names) => {
    const q = dynamicsRequest(r, opts);
    expect(q).toEqual({ ok: false, blockers: [{ why, ids: [...names] }] });
  });
  it('takes each part\'s density from its material, and says which were assumed (aluminium, 2700)', () => {
    expect(densitiesFor(['F1', 'F2'], (id) => (id === 'F1' ? 7850 : undefined))).toEqual({ densities: { F1: 7850, F2: 2700 }, assumed: ['F2'] });
  });
});

describe('running it', () => {
  const frame = (t: number, z: number, singular = false) => ({ t, singular, bodies: [{ pos: [0, 0, z], rot: [1, 0, 0, 0] }] });
  const io = (o: Partial<DynamicsIo> = {}): DynamicsIo => ({
    parts: () => ['F1', 'F2'], densityOf: () => undefined, up: () => 'z',
    mates: async () => report({ bodies: [body('F2', { origin: [0, 0, 10] })] }),
    run: async () => ({ frames: [frame(0, 10), frame(0.5, 4), frame(1, 2)] }),
    ...o,
  });
  it('gives each part of a body how far it has moved in every frame', async () => {
    const out = await runDynamics(io(), 1);
    if (out.kind !== 'done') throw new Error(out.kind);
    expect(out.frames.map((f) => f.get('F2')!.t)).toEqual([[0, 0, 0], [0, 0, -6], [0, 0, -8]]);
    expect([out.duration, out.stop, out.assumed]).toEqual([1, null, ['F1', 'F2']]);
  });
  it('stops before a frame at a singular position, and at one it could not solve', async () => {
    const singular = await runDynamics(io({ run: async () => ({ frames: [frame(0, 10), frame(0.5, 4), frame(1, 2, true), frame(1.5, 1)] }) }), 2);
    expect(singular.kind === 'done' && [singular.frames.length, singular.duration, singular.stop]).toEqual([2, 0.5, 'singular']);
    const unsolved = await runDynamics(io({ run: async () => ({ frames: [frame(0, 10), frame(0.5, 4)], error: { code: 'unsolved', frame: 2, message: 'out of reach' } }) }), 2);
    expect(unsolved.kind === 'done' && [unsolved.stop, unsolved.message]).toEqual(['unsolved', 'out of reach']);
  });
  it('says what holds it back without running, and fails plainly when the kernel gives nothing', async () => {
    let ran = false;
    const held = await runDynamics(io({ mates: async () => report({ ground: [] }), run: async () => { ran = true; return null; } }), 1);
    expect([held.kind, ran]).toEqual(['blocked', false]);
    expect((await runDynamics(io({ mates: async () => null }), 1)).kind).toBe('failed');
    const refused = await runDynamics(io({ run: async () => ({ frames: [], error: { code: 'badInput', frame: 0, message: 'joint 2 is wrong' } }) }), 1);
    expect(refused).toEqual({ kind: 'failed', message: 'joint 2 is wrong' });
    expect(await runDynamics(io({ mates: async () => { throw new Error('bad densities'); } }), 1)).toEqual({ kind: 'failed', message: 'bad densities' });
  });
  it('says nothing can move when there is no assembly, without asking the kernel', async () => {
    let asked = false;
    const out = await runDynamics(io({ parts: () => [], mates: async () => { asked = true; return null; } }), 1);
    expect([out, asked]).toEqual([{ kind: 'blocked', blockers: [{ why: 'nothingMoves', ids: [] }] }, false]);
  });
  it('names the parts no joint holds: they fall on their own', async () => {
    const out = await runDynamics(io({ mates: async () => report({ bodies: [body('F2'), body('F4')] }), run: async () => ({ frames: [0, 1].map((t) => ({ t, bodies: [{ pos: [0, 0, 0], rot: [1, 0, 0, 0] }, { pos: [0, 0, 0], rot: [1, 0, 0, 0] }] })) }) }), 1);
    expect(out.kind === 'done' && out.loose).toEqual(['F4']);
  });
  it('a linkage at a dead point from the start says so', async () => {
    const out = await runDynamics(io({ run: async () => ({ frames: [frame(0, 10, true), frame(0.5, 4, true)] }) }), 1);
    expect(out).toEqual({ kind: 'failed', stop: 'singular' });
  });
});
