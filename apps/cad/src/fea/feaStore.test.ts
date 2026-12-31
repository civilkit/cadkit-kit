import { BUILTIN_MATERIALS } from '../materials';
import { describe, it, expect } from 'vitest';
import { createFeaStore } from './feaStore';
import { workerRunner, type FeaWorkerLike } from './feaRunner';
import { findMaterial } from '../materials';
import { boxSurface, fakeRefusal, fakeResult, fakeRunner } from './fakeFea';

const steel = findMaterial('Mild steel', [])!;
function ready(...answers: Parameters<typeof fakeRunner>) {
  const fake = fakeRunner(...answers);
  const qualities: string[] = [];
  const s = createFeaStore({ runner: fake.runner, surface: async (q) => { qualities.push(q); return boxSurface(); } });
  s.open(); s.pickFor('support', ['left']); s.pickFor(1, ['top']);
  return { s, fake, qualities, phase: () => s.state.value.phase };
}

describe('stress store', () => {
  it('picks faces by clicking: a click adds, a second takes out', () => {
    const { s } = ready();
    s.pickFor('support');
    s.pick(['right']); s.pick(['front']); s.pick(['right']);
    expect(s.state.value.supports).toEqual(['left', 'front']);
    s.pickFor('support');
    expect(s.state.value.picking).toBeNull();
    s.pick(['back']);
    expect(s.state.value.supports).toEqual(['left', 'front']);
  });
  it('runs and keeps the result; a change of the set-up drops it', async () => {
    const { s, fake, phase } = ready(fakeResult());
    await s.run(steel);
    expect(phase()).toMatchObject({ state: 'done' });
    expect(fake.calls).toHaveLength(1);
    s.setLoad(1, { value: 200 });
    expect(phase().state).toBe('idle');
    s.sync('a', 'v1');
    await s.run(steel);
    s.sync('a', 'v1');
    expect(phase().state).toBe('done');
    s.sync('a', 'v2');
    expect(phase().state).toBe('idle');
    s.sync('b', 'v2');
    expect(s.state.value).toMatchObject({ open: true, supports: [] });
  });
  it('coarsens the mesh by itself when the size is automatic, but not a size the user gave', async () => {
    const auto = ready(fakeRefusal('too_large'), fakeResult());
    await auto.s.run(steel);
    expect(auto.phase().state).toBe('done');
    expect(auto.fake.calls[1]!.maxSize!).toBeCloseTo(auto.fake.calls[0]!.maxSize! * 1.6);
    const fixed = ready(fakeRefusal('too_large'), fakeResult());
    fixed.s.setMeshSize(0.5);
    await fixed.s.run(steel);
    expect(fixed.phase()).toMatchObject({ state: 'refused', code: 'too_large' });
    expect(fixed.fake.calls).toHaveLength(1);
  });
  it('gives up after a few coarser meshes', async () => {
    const r = ready(fakeRefusal('too_large_to_solve'));
    await r.s.run(steel);
    expect(r.phase()).toMatchObject({ state: 'refused', code: 'too_large_to_solve' });
    expect(r.fake.calls).toHaveLength(5);
  });
  it('asks for a finer tessellation once when it does not match the body', async () => {
    const r = ready(fakeRefusal('tessellation_mismatch'), fakeResult());
    await r.s.run(steel);
    expect(r.qualities).toEqual(['normal', 'fine']);
    expect(r.phase().state).toBe('done');
  });
  it('refuses without supports before asking the kernel, and says when there is no solid', async () => {
    const r = ready();
    r.s.removeFace('support', 'left');
    await r.s.run(steel);
    expect(r.phase()).toMatchObject({ state: 'refused', code: 'no_supports' });
    expect(r.qualities).toHaveLength(0);
    const none = createFeaStore({ runner: fakeRunner().runner, surface: async () => null });
    none.pickFor('support', ['left']); none.pickFor(1, ['top']);
    await none.run(steel);
    expect(none.state.value.phase).toMatchObject({ state: 'refused', code: 'no_solid' });
  });
  it('a result that arrives after the panel closed is dropped', async () => {
    let answer!: () => void;
    const s = createFeaStore({ surface: async () => boxSurface(), runner: { run: () => new Promise((res) => { answer = () => res(fakeResult()); }), cancel: () => {} } });
    s.open(); s.pickFor('support', ['left']); s.pickFor(1, ['top']);
    const running = s.run(steel);
    await new Promise((r) => setTimeout(r, 0));
    s.close(); answer(); await running;
    expect(s.state.value.phase.state).toBe('idle');
  });
  it('a new load kind starts from its own default value', () => {
    const { s } = ready();
    s.setLoad(1, { kind: 'pressure' });
    expect(s.state.value.loads[0]).toMatchObject({ kind: 'pressure', value: 1, faces: ['top'] });
  });
});

describe('worker runner', () => {
  const worker = () => {
    const w: FeaWorkerLike & { sent: unknown[]; ended: boolean } = { onmessage: null, onerror: null, sent: [], ended: false, postMessage(m) { this.sent.push(m); }, terminate() { this.ended = true; } };
    return w;
  };
  const run = (w: FeaWorkerLike) => { const r = workerRunner(() => 'tetra_fem.wasm', () => w); return { r, p: r.run(boxSurface(), { material: { youngsModulus: 1, poissonsRatio: 0 }, supports: [] }) }; };
  it('ends the worker after the reply, to give the memory back', async () => {
    const w = worker(), { p } = run(w);
    w.onmessage!({ data: { reply: fakeResult() } } as MessageEvent);
    expect((await p).ok).toBe(true);
    expect(w.ended).toBe(true);
  });
  it('says when the module is not there, and when the run is cancelled', async () => {
    const w = worker(), a = run(w);
    w.onmessage!({ data: { missing: '404' } } as MessageEvent);
    expect(await a.p).toMatchObject({ ok: false, error: { code: 'module_missing' } });
    const w2 = worker(), b = run(w2);
    b.r.cancel();
    expect(await b.p).toMatchObject({ ok: false, error: { code: 'cancelled' } });
    expect(w2.ended).toBe(true);
  });
});

describe('automatic element size', () => {
  it('follows the thickness of a thin part, not only its length', async () => {
    const fake = fakeRunner(fakeResult());
    const store = createFeaStore({ runner: fake.runner, surface: async () => boxSurface() });
    store.pickFor('support', ['bottom']); store.pickFor(1, ['top']);
    await store.run(BUILTIN_MATERIALS.find((m) => m.name === 'Mild steel')!);
    // 10 x 10 x 1: half of 2V/A, well under a twentieth of the diagonal
    expect(fake.calls[0]!.maxSize).toBeCloseTo((2 * 100) / 240 / 2, 3);
  });
});
