import { describe, expect, it, vi } from 'vitest';
import type { Rigid } from '@kit/motion';
import { createMechStore, readSetup, type MechDeps } from './store';
import { sampleSetup } from './sample';
import type { Request } from './suspension';

/** A stand-in for the kernel: the upright goes where the drive says, camber is travel/10, toe is the rack travel/10; travel past `limit` stops the run. */
function fake(limit = 1000) {
  const sent: Request[] = [];
  const run = vi.fn(async (q: Request) => {
    sent.push(q);
    const drive = q.sweep.find((s) => 'from' in s) as { from: number; to: number } | undefined;
    const rack = q.sweep.find((s) => 'groundFrom' in s) as { groundFrom: number[]; groundTo: number[] } | undefined;
    const c = sampleSetup().corner, frames = [];
    let error = null;
    if (!drive) return { frames: [{ t: 0, held: true, bodies: q.bodies.map((b) => ({ pos: b.origin, rot: [1, 0, 0, 0] })), probes: [{ camber: 0, toe: 0, caster: 0, centre: [0, 0, 0] }], joints: [{ reaction: [0, 3, 4] }, { reaction: [6, 0, 8] }, { reaction: [0, 0, 0] }, { reaction: [0, 0, 0] }, { tension: 500 }, { tension: -2000 }] }], error: null };
    for (let i = 0; i < q.steps; i++) {
      const k = q.steps === 1 ? 0 : i / (q.steps - 1);
      const travel = drive.from + (drive.to - drive.from) * k - c.wheelCentre[2];
      const steer = rack!.groundFrom[1]! + (rack!.groundTo[1]! - rack!.groundFrom[1]!) * k - c.tieInner[1];
      if (Math.abs(travel) > limit) { error = { code: 'unsolved', frame: i, message: 'out of reach' }; break; }
      frames.push({ t: k, held: true, bodies: [{ pos: [c.wheelCentre[0], c.wheelCentre[1], c.wheelCentre[2] + travel], rot: [1, 0, 0, 0] }, { pos: c.lowerFront, rot: [1, 0, 0, 0] }, { pos: c.upperFront, rot: [1, 0, 0, 0] }], probes: [{ camber: travel / 10, toe: steer / 10, caster: 4, centre: [0, 0, 0] }], joints: [] });
    }
    return { frames, error };
  });
  return { run, sent };
}
const make = (limit?: number) => {
  const k = fake(limit), shown: Array<ReadonlyMap<string, Rigid> | null> = [];
  const deps: MechDeps = { docKey: 'a', setup: sampleSetup(), run: k.run, show: (p) => shown.push(p), save: vi.fn() };
  const store = createMechStore();
  store.attach(deps);
  return { store, shown, deps, ...k };
};
const wheelZ = (p: ReadonlyMap<string, Rigid> | null | undefined) => p!.get('F3')!.t[2];

describe('the suspension store', () => {
  it('a slider moves the bound components and reads the wheel angles and the forces there', async () => {
    const { store, shown } = make();
    await store.setPose(20, 5);
    expect(wheelZ(shown.at(-1))).toBeCloseTo(20);
    expect(store.reading.value).toMatchObject({ camber: 2, toe: 0.5, caster: 4 });
    expect(store.forces.value).toEqual({ tieRod: 500, spring: -2000, lowerPivot: 5, upperPivot: 10 });
    expect(store.problem.value).toBeNull();
  });

  it('out of reach: shows the last position solved and says how far it got', async () => {
    const { store, shown } = make(30);
    await store.setPose(60, 0);
    expect(store.problem.value).toMatchObject({ kind: 'reach' });
    expect(wheelZ(shown.at(-1))).toBeLessThanOrEqual(30);
  });

  it('a position the joints do not hold under load shows no forces, not zeros', async () => {
    const { store, run } = make();
    const real = run.getMockImplementation()!;
    run.mockImplementation(async (q) => { const r = await real(q); if (!q.sweep.length) r!.frames[0]!.held = false; return r; });
    await store.setPose(10, 0);
    expect(store.forces.value).toBeNull();
    expect(store.reading.value).not.toBeNull();
  });

  it('curves: toe and camber over the travel range at this steer, and over the rack range at this travel', async () => {
    const { store } = make();
    await store.setPose(0, 10);
    await store.refreshCurves();
    const { travel, steer } = store.curves.value!;
    expect([travel[0]!.x, travel.at(-1)!.x]).toEqual([-60, 60]);
    expect(travel.every((p) => p.toe === 1)).toBe(true);
    expect([steer[0]!.x, steer.at(-1)!.x]).toEqual([-25, 25]);
    expect(steer[0]!.toe).toBeCloseTo(-2.5);
  });

  it('a later slider value wins over an earlier solve that answers late', async () => {
    const { store, shown, run } = make();
    let release!: () => void;
    const real = run.getMockImplementation()!;
    run.mockImplementationOnce(async (q) => { await new Promise<void>((r) => { release = r; }); return real(q); });
    const first = store.setPose(10, 0), second = store.setPose(25, 0);
    release();
    await Promise.all([first, second]);
    expect(wheelZ(shown.at(-1))).toBeCloseTo(25);
    expect(store.travel.value).toBe(25);
  });

  it('play steps through the travel range and reset puts everything back', async () => {
    const { store, shown } = make();
    await store.refreshCurves();
    store.tick(0); store.play(); store.tick(0); store.tick(1000);
    expect(shown.at(-1)).not.toBeNull();
    expect(store.travel.value).not.toBe(0);
    store.reset();
    expect(shown.at(-1)).toBeNull();
    expect(store.playing.value).toBe(false);
    expect(store.travel.value).toBe(0);
  });

  it('a changed hardpoint is saved in the file and solved again', async () => {
    const { store, deps } = make();
    await store.setPoint('upperBall', 2, 455);
    expect(deps.save).toHaveBeenCalledWith(expect.objectContaining({ corner: expect.objectContaining({ upperBall: [-15, 610, 455] }) }));
  });

  it('the kernel without the simulation call is named, not shown as a broken mechanism', async () => {
    const { store, run } = make();
    run.mockResolvedValueOnce(null as never);
    await store.setPose(5, 0);
    expect(store.problem.value).toMatchObject({ kind: 'noKernel' });
  });

  it('reads a setup from a file, refusing one with a missing or broken point', () => {
    expect(readSetup(sampleSetup())).toEqual(sampleSetup());
    expect(readSetup(undefined)).toBeNull();
    expect(readSetup({ corner: { ...sampleSetup().corner, lowerBall: [1, 2] } })).toBeNull();
  });
});
