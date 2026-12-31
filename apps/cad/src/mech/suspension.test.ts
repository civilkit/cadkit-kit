import { describe, expect, it } from 'vitest';
import { axisOf, motionRequest, posedCorner, posesOf, readRun, rigidOf, staticsRequest, curvesOf, type Run } from './suspension';
import { SAMPLE_CORNER, sampleSetup } from './sample';

const c = SAMPLE_CORNER;
const apply = (m: { r: number[]; t: number[] }, p: number[]) => [0, 1, 2].map((i) => m.r[3 * i]! * p[0]! + m.r[3 * i + 1]! * p[1]! + m.r[3 * i + 2]! * p[2]! + m.t[i]!);
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));
const s2 = Math.SQRT1_2;

describe('suspension requests (docs/mbd.md of the kernel)', () => {
  it('drives the wheel by travel about the assembled height and moves the rack end of the tie rod', () => {
    const q = motionRequest(c, { travel: [-20, 30], rack: [5, 5], steps: 11 });
    expect(q.type).toBe('mbdRun');
    expect(q.steps).toBe(11);
    expect(q.bodies.map((b) => b.name)).toEqual(['upright', 'lowerArm', 'upperArm']);
    const drive = q.joints.findIndex((j) => j.type === 'drive'), tie = q.joints.findIndex((j) => j.type === 'link');
    const z = c.wheelCentre[2];
    expect(q.sweep).toEqual([
      { joint: drive, from: z - 20, to: z + 30 },
      { joint: tie, groundFrom: [c.tieInner[0], c.tieInner[1] + 5, c.tieInner[2]], groundTo: [c.tieInner[0], c.tieInner[1] + 5, c.tieInner[2]] },
    ]);
    expect(q.probes[0]).toMatchObject({ type: 'wheel', body: 0, centre: c.wheelCentre, lower: c.lowerBall, upper: c.upperBall });
  });

  it('the wheel axis points outward with the static camber and toe: negative camber leans the top in, positive toe turns the front in', () => {
    const left = axisOf({ ...c, camber: -2, toe: 1 });
    expect(left[1]).toBeGreaterThan(0.99);
    expect(left[0]).toBeGreaterThan(0);
    expect(left[2]).toBeGreaterThan(0);
    const right = axisOf({ ...c, wheelCentre: [0, -700, 300], camber: -2, toe: 1 });
    expect(right[1]).toBeLessThan(-0.99);
    expect(right[2]).toBeGreaterThan(0);
  });

  it('link forces: the posed geometry is held by the spring instead of the drive, loaded at the ground under the wheel', () => {
    const q = staticsRequest(c, 3000);
    expect(q.joints.some((j) => j.type === 'drive')).toBe(false);
    expect(q.joints.filter((j) => j.type === 'link')).toHaveLength(2);
    expect(q.loads).toEqual([{ body: 0, at: [c.wheelCentre[0], c.wheelCentre[1], c.wheelCentre[2] - c.tyreRadius], force: [0, 0, 3000] }]);
    expect(q.sweep).toEqual([]);
  });
});

describe('suspension replies', () => {
  const origin = c.wheelCentre;
  const frame = (over: Partial<Run['frames'][number]> = {}) => ({
    t: 0, held: true,
    bodies: [{ pos: [origin[0], origin[1], origin[2] + 10], rot: [1, 0, 0, 0] }, { pos: c.lowerFront, rot: [1, 0, 0, 0] }, { pos: c.upperFront, rot: [1, 0, 0, 0] }],
    probes: [{ camber: -1, caster: 3, toe: 0.2, centre: [origin[0], origin[1], origin[2] + 10] }],
    joints: [],
    ...over,
  });

  it('a body pose (where its origin went, and a turn about it) becomes a rigid motion of world points', () => {
    const m = rigidOf({ pos: [10, 0, 0], rot: [s2, 0, 0, s2] }, [5, 0, 0]);   // 90 degrees about z
    close(apply(m, [5, 0, 0]), [10, 0, 0]);
    close(apply(m, [6, 0, 0]), [10, 1, 0]);
  });

  it('refuses a reply that is not a run, and keeps the frames solved before an error', () => {
    expect(readRun(null)).toBeNull();
    expect(readRun({ error: 'x' })).toBeNull();
    const r = readRun({ frames: [frame()], error: { code: 'unsolved', frame: 1, message: 'no' } })!;
    expect(r.frames).toHaveLength(1);
    expect(r.error?.frame).toBe(1);
  });

  it('moves the bound components: upright with its pose, the rack by the steer, the tie rod onto its new ends', () => {
    const setup = sampleSetup();
    const poses = posesOf(setup, frame(), 8);
    for (const id of setup.bind.upright!) close(apply(poses.get(id)!, c.wheelCentre), [c.wheelCentre[0], c.wheelCentre[1], c.wheelCentre[2] + 10]);
    close(apply(poses.get(setup.bind.rack![0]!)!, c.tieInner), [c.tieInner[0], c.tieInner[1] + 8, c.tieInner[2]]);
    const tie = poses.get(setup.bind.tieRod![0]!)!;
    close(apply(tie, c.tieInner), [c.tieInner[0], c.tieInner[1] + 8, c.tieInner[2]]);
    // the outer end goes up 10 with the upright; the rod is rigid, so it lies along the new line, one length from the inner end
    const inner = [c.tieInner[0], c.tieInner[1] + 8, c.tieInner[2]], outer = [c.tieOuter[0], c.tieOuter[1], c.tieOuter[2] + 10];
    const d = outer.map((v, i) => v - inner[i]!), len = Math.hypot(...d), was = Math.hypot(...c.tieOuter.map((v, i) => v - c.tieInner[i]!));
    close(apply(tie, c.tieOuter), inner.map((v, i) => v + (d[i]! / len) * was));
  });

  it('the posed corner carries every moving point, for the forces at this position', () => {
    const p = posedCorner(c, frame(), 8);
    close(p.tieOuter, [c.tieOuter[0], c.tieOuter[1], c.tieOuter[2] + 10]);
    close(p.tieInner, [c.tieInner[0], c.tieInner[1] + 8, c.tieInner[2]]);
    close(p.lowerFront, c.lowerFront);
    close(p.springUpper, c.springUpper);
  });

  it('curves: one point per frame against the swept value, only as far as the run got', () => {
    const r = readRun({ frames: [frame(), frame({ t: 1 })], error: null })!;
    expect(curvesOf(r, -10, 10, 3)).toEqual([{ x: -10, camber: -1, caster: 3, toe: 0.2 }, { x: 0, camber: -1, caster: 3, toe: 0.2 }]);
  });
});
