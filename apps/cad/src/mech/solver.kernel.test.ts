// The panel's requests on the real kernel solver, checked against geometry that must hold whatever the solver does: link lengths, the driven wheel
// height, and a load that the spring has to carry.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { sampleDoc, sampleSetup } from './sample';
import { curvesOf, motionRequest, posedCorner, readRun, staticsRequest, type Corner, type Request, type V3 } from './suspension';

const { corner: c, load } = sampleSetup();
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const LINKS: Array<[keyof Corner, keyof Corner]> = [['lowerFront', 'lowerBall'], ['lowerRear', 'lowerBall'], ['upperFront', 'upperBall'], ['upperRear', 'upperBall'], ['lowerBall', 'upperBall'], ['lowerBall', 'tieOuter'], ['upperBall', 'tieOuter'], ['tieInner', 'tieOuter']];

describe.skipIf(!process.env.CK_WASM)('the sample corner on the kernel solver', () => {
  let session: Session;
  beforeAll(async () => { session = await Session.open(sampleDoc()); }, 120000);
  afterAll(async () => { await session?.close().catch(() => {}); });
  const solve = async (q: Request) => { const r = readRun(await session.mbdRun(q as never))!; expect(r.error).toBeNull(); expect(r.frames.length).toBe(q.steps); return r; };

  it('keeps every link its length through travel and steering, with the wheel at the height asked for', async () => {
    for (const [travel, rack] of [[60, 0], [-60, 0], [0, 25], [40, -20]] as const) {
      const run = await solve(motionRequest(c, { travel: [0, travel], rack: [0, rack], steps: 5 }));
      const f = run.frames.at(-1)!, p = posedCorner(c, f, rack);
      for (const [a, b] of LINKS) expect(dist(p[a] as V3, p[b] as V3), `${a}-${b} at ${travel}/${rack}`).toBeCloseTo(dist(c[a] as V3, c[b] as V3), 2);
      expect(p.wheelCentre[2]).toBeCloseTo(c.wheelCentre[2] + travel, 2);
      // the angles the probe reports are those of the posed upright
      expect(Math.abs(f.probes[0]!.camber)).toBeLessThan(10);
      expect(Math.abs(f.probes[0]!.toe)).toBeLessThan(35);
    }
  }, 120000);

  it('starts at the static camber and toe, steers the wheel and draws curves over the whole range', async () => {
    const rest = (await solve(motionRequest(c, { travel: [0, 0], rack: [0, 0], steps: 2 }))).frames.at(-1)!.probes[0]!;
    expect(rest.camber).toBeCloseTo(c.camber, 1);
    expect(rest.toe).toBeCloseTo(c.toe, 1);
    const steered = (await solve(motionRequest(c, { travel: [0, 0], rack: [0, 25], steps: 5 }))).frames.at(-1)!.probes[0]!;
    expect(Math.abs(steered.toe - rest.toe)).toBeGreaterThan(3);
    const over = curvesOf(await solve(motionRequest(c, { travel: [-60, 60], rack: [0, 0], steps: 41 })), -60, 60, 41);
    expect(over.length).toBe(41);
    expect(Math.abs(over[0]!.camber - over[40]!.camber)).toBeGreaterThan(0.2);
  }, 120000);

  it('holds the wheel load on the spring, pushing', async () => {
    const f = (await solve(staticsRequest(c, load))).frames[0]!;
    expect(f.held).toBe(true);
    const spring = (f.joints[5] as { tension: number }).tension;
    expect(spring).toBeLessThan(0);
    expect(Math.abs(spring)).toBeGreaterThan(load * 0.5);
  }, 120000);

  it('gives the same forces wherever the body origins are put', async () => {
    const q = staticsRequest(c, load);
    const far: Request = { ...q, bodies: q.bodies.map((b) => ({ ...b, origin: [b.origin[0] + 5000, b.origin[1] - 3000, b.origin[2] + 8000] })) };
    const tensions = async (r: Request) => (await solve(r)).frames[0]!.joints.map((j) => Math.hypot(...((j as { reaction?: number[] }).reaction ?? [(j as { tension?: number }).tension ?? 0])));
    const near = await tensions(q);
    (await tensions(far)).forEach((v, i) => expect(v).toBeCloseTo(near[i]!, 3));
  }, 120000);
});
