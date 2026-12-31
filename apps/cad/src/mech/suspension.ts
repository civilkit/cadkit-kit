// A double-wishbone corner as the kernel's `mbdRun` sees it (the kernel's docs/mbd.md): the request for a run, the reply, and what
// moves on screen. Pure: points in, numbers out. World axes x forward, y left, z up; mm, N, degrees.
import type { Rigid } from '@kit/motion';

export type V3 = [number, number, number];
export interface Corner {
  lowerFront: V3; lowerRear: V3; lowerBall: V3;
  upperFront: V3; upperRear: V3; upperBall: V3;
  tieInner: V3; tieOuter: V3;
  /** the spring and damper: on the lower arm, and on the chassis (used for the forces) */
  springLower: V3; springUpper: V3;
  wheelCentre: V3;
  /** static camber and toe, degrees: negative camber leans the top in, positive toe turns the front in */
  camber: number; toe: number;
  tyreRadius: number;
}
export type Role = 'upright' | 'lowerArm' | 'upperArm' | 'tieRod' | 'rack';
export interface Setup { corner: Corner; bind: Partial<Record<Role, string[]>>; travel: [number, number]; rack: [number, number]; load: number }

export type Joint =
  | { type: 'ball'; a: number; b: number | null; at: V3 }
  | { type: 'hinge'; a: number; b: number | null; at: V3; axis: V3 }
  | { type: 'link'; a: number; pa: V3; b: number | null; pb: V3 }
  | { type: 'drive'; body: number; at: V3; dir: V3 };
export interface Request {
  type: 'mbdRun';
  bodies: Array<{ name: string; origin: V3; mass: number }>;
  joints: Joint[];
  loads: Array<{ body: number; at: V3; force: V3 }>;
  probes: Array<{ type: 'wheel'; body: number; centre: V3; axis: V3; lower: V3; upper: V3 }>;
  sweep: Array<{ joint: number; from: number; to: number } | { joint: number; groundFrom: V3; groundTo: V3 }>;
  steps: number;
}
export interface Frame {
  t: number; held: boolean;
  forces?: Array<{ body: number; at: V3; force: V3; moment: V3 }>;
  /** The loads can be carried by the joints, so the forces mean something (absent on the first solver: `held`). */
  balanced?: boolean;
  bodies: Array<{ pos: number[]; rot: number[] }>;
  probes: Array<{ camber: number; toe: number; caster: number; centre: number[] }>;
  joints: Array<{ tension?: number; reaction?: number[]; effort?: number }>;
}
export interface Run { frames: Frame[]; error: { code: string; frame: number; message: string } | null }

/** The joints in the order both requests send them; the forces are read back by these numbers. */
export const JOINT = { lowerPivot: 0, upperPivot: 1, lowerBall: 2, upperBall: 3, tieRod: 4, drive: 5, spring: 5 } as const;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: number[], b: number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const rackAt = (c: Corner, steer: number): V3 => add(c.tieInner, [0, steer, 0]);
const rad = Math.PI / 180;

/** The wheel's axis, pointing out of the car. */
export function axisOf(c: Corner): V3 {
  const side = c.wheelCentre[1] < 0 ? -1 : 1;
  return unit([Math.tan(c.toe * rad), side, -Math.tan(c.camber * rad)]);
}

function mechanism(c: Corner): Pick<Request, 'type' | 'bodies' | 'joints' | 'probes'> {
  return {
    type: 'mbdRun',
    bodies: [{ name: 'upright', origin: c.wheelCentre, mass: 0 }, { name: 'lowerArm', origin: c.lowerFront, mass: 0 }, { name: 'upperArm', origin: c.upperFront, mass: 0 }],
    joints: [
      { type: 'hinge', a: 1, b: null, at: c.lowerFront, axis: unit(sub(c.lowerRear, c.lowerFront)) },
      { type: 'hinge', a: 2, b: null, at: c.upperFront, axis: unit(sub(c.upperRear, c.upperFront)) },
      { type: 'ball', a: 0, b: 1, at: c.lowerBall },
      { type: 'ball', a: 0, b: 2, at: c.upperBall },
      { type: 'link', a: 0, pa: c.tieOuter, b: null, pb: c.tieInner },
    ],
    probes: [{ type: 'wheel', body: 0, centre: c.wheelCentre, axis: axisOf(c), lower: c.lowerBall, upper: c.upperBall }],
  };
}

/** Travel (wheel height about the assembled one) and rack travel move together from the first value to the second over `steps` frames. */
export function motionRequest(c: Corner, run: { travel: [number, number]; rack: [number, number]; steps: number }): Request {
  const m = mechanism(c), z = c.wheelCentre[2];
  return {
    ...m,
    joints: [...m.joints, { type: 'drive', body: 0, at: c.wheelCentre, dir: [0, 0, 1] }],
    loads: [],
    sweep: [{ joint: JOINT.drive, from: z + run.travel[0], to: z + run.travel[1] }, { joint: JOINT.tieRod, groundFrom: rackAt(c, run.rack[0]), groundTo: rackAt(c, run.rack[1]) }],
    steps: run.steps,
  };
}

/** The forces holding `load` N under the wheel, with the corner as `c` has it: the spring holds the height (a drive at the wheel would take the whole load itself). */
export function staticsRequest(c: Corner, load: number): Request {
  const m = mechanism(c);
  return {
    ...m,
    joints: [...m.joints, { type: 'link', a: 1, pa: c.springLower, b: null, pb: c.springUpper }],
    loads: [{ body: 0, at: [c.wheelCentre[0], c.wheelCentre[1], c.wheelCentre[2] - c.tyreRadius], force: [0, 0, load] }],
    sweep: [],
    steps: 1,
  };
}

export function readRun(raw: unknown): Run | null {
  const r = raw as Partial<Run> | null | undefined;
  if (!r || !Array.isArray(r.frames)) return null;
  return { frames: r.frames.filter((f) => f && f.bodies?.length === 3 && f.probes?.length >= 1), error: r.error ?? null };
}

/** A body's pose (where its origin went, turned by the quaternion w x y z about it) as a motion of world points. */
export function rigidOf(pose: { pos: number[]; rot: number[] }, origin: V3): Rigid {
  const [w, x, y, z] = pose.rot as [number, number, number, number];
  const r = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
  return { r, t: [0, 1, 2].map((i) => pose.pos[i]! - (r[3 * i]! * origin[0] + r[3 * i + 1]! * origin[1] + r[3 * i + 2]! * origin[2])) };
}
const move = (m: Rigid, p: V3): V3 => [0, 1, 2].map((i) => m.r[3 * i]! * p[0] + m.r[3 * i + 1]! * p[1] + m.r[3 * i + 2]! * p[2] + m.t[i]!) as V3;
const rigids = (c: Corner, f: Frame) => ({ upright: rigidOf(f.bodies[0]!, c.wheelCentre), lowerArm: rigidOf(f.bodies[1]!, c.lowerFront), upperArm: rigidOf(f.bodies[2]!, c.upperFront) });

/** The corner with every point where this frame and this steer put it. */
export function posedCorner(c: Corner, f: Frame, steer: number): Corner {
  const m = rigids(c, f);
  return {
    ...c,
    lowerBall: move(m.lowerArm, c.lowerBall), springLower: move(m.lowerArm, c.springLower), upperBall: move(m.upperArm, c.upperBall),
    tieOuter: move(m.upright, c.tieOuter), tieInner: rackAt(c, steer), wheelCentre: move(m.upright, c.wheelCentre),
  };
}

/** The rotation (row-major) that turns the direction `a` onto `b` by the shortest way. */
function turnOnto(a: V3, b: V3): number[] {
  const u = unit(a), v = unit(b);
  const k: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const cos = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], f = 1 / (1 + cos);
  return [cos + k[0] * k[0] * f, k[0] * k[1] * f - k[2], k[0] * k[2] * f + k[1], k[1] * k[0] * f + k[2], cos + k[1] * k[1] * f, k[1] * k[2] * f - k[0], k[2] * k[0] * f - k[1], k[2] * k[1] * f + k[0], cos + k[2] * k[2] * f];
}

/** The motion of every component the setup binds, keyed by component id (what the view's matrix-only drawing takes). */
export function posesOf(s: Setup, f: Frame, steer: number): Map<string, Rigid> {
  const c = s.corner, m = rigids(c, f), now = posedCorner(c, f, steer);
  const r = turnOnto(sub(c.tieOuter, c.tieInner), sub(now.tieOuter, now.tieInner));
  const turned = move({ r, t: [0, 0, 0] }, c.tieInner);
  const by: Record<Role, Rigid> = {
    ...m,
    tieRod: { r, t: [now.tieInner[0] - turned[0], now.tieInner[1] - turned[1], now.tieInner[2] - turned[2]] },
    rack: { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, steer, 0] },
  };
  const out = new Map<string, Rigid>();
  for (const role of Object.keys(by) as Role[]) for (const id of s.bind[role] ?? []) out.set(id, by[role]);
  return out;
}

export interface CurvePoint { x: number; camber: number; caster: number; toe: number }
/** The wheel angles of a run against the value swept from `from` to `to` in `steps` frames. */
export function curvesOf(r: Run, from: number, to: number, steps: number): CurvePoint[] {
  return r.frames.flatMap((f, i) => { const p = f.probes[0]!; return (p as { determined?: boolean }).determined === false ? [] : [{ x: from + ((to - from) * i) / Math.max(1, steps - 1), camber: p.camber, caster: p.caster, toe: p.toe }]; });
}
