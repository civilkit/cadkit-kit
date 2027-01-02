// A press on any assembly: one joint read from the mates is driven over a range with a weight on a moving part, and the
// solved frames give the force needed at the joint and at a handle. Pure: numbers in, numbers out. mm, N, N mm, degrees.
import { rigidOf, type Run, type V3 } from '../suspension';

/** The part of `mbdFromMates`'s reply used here. */
export interface Joints {
  bodies: Array<{ name: string; components: string[]; origin: V3 }>;
  joints: Array<{ type: string; a?: number | null; b?: number | null; at: V3; axis?: V3; mate: string; min?: number; max?: number }>;
  unmapped: Array<{ mate: string; reason: string }>;
}
export interface OnPart { component: string; at: V3 }
export interface Press {
  /** the driven joint, by the mate it stands for */
  joint: string;
  from: number;
  to: number;
  weight?: OnPart & { kg: number };
  handle?: OnPart;
}
export type Why = 'noJoint' | 'noWeight' | 'noMass' | 'weightOnGround' | 'noRange';
export interface PressRequest {
  type: 'mbdRun';
  bodies: Array<{ name: string; origin: V3; mass: number }>;
  joints: unknown[];
  loads: Array<{ body: number; at: V3; force: V3 }>;
  sweep: Array<{ joint: number; from: number; to: number }>;
  steps: number;
}
export interface PressPoint {
  x: number; effort: number;
  /** force at the handle, signed, and the direction it acts in (along the handle's path) */
  handle?: number; dir?: V3;
  /** the handle stops and turns back here: no force there is enough or too little, so there is no number */
  dead?: boolean;
}
/** The point a pick stands for: the corner picked, or where on the face it was clicked (its centre if that is not known). */
export const pickedPoint = (name: string, centre: number[], clicked: number[] | null): number[] => (name.startsWith('v:') || !clicked ? centre : clicked);

export const G = 9.80665;
const STEPS = 41;
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const bodyOf = (j: Joints, component: string) => j.bodies.findIndex((b) => b.components.includes(component));
/** The driven joints a press can use: those with one number to sweep. */
export const drivable = (j: Joints) => j.joints.filter((x) => x.type === 'hinge' || x.type === 'slider');

export function pressRequest(j: Joints, p: Press, up: 'y' | 'z'): { ok: true; request: PressRequest } | { ok: false; why: Why } {
  const at = j.joints.findIndex((x) => x.mate === p.joint && (x.type === 'hinge' || x.type === 'slider'));
  const joint = j.joints[at];
  if (!joint) return { ok: false, why: 'noJoint' };
  if (!p.weight) return { ok: false, why: 'noWeight' };
  if (!(p.weight.kg > 0)) return { ok: false, why: 'noMass' };
  const body = bodyOf(j, p.weight.component);
  if (body < 0) return { ok: false, why: 'weightOnGround' };
  if (!(p.to - p.from > 0)) return { ok: false, why: 'noRange' };
  const dir = unit(joint.axis!), zero = joint.type === 'slider' ? dot(joint.at, dir) : 0;
  const drive = joint.type === 'hinge' ? { type: 'drive', joint: at } : { type: 'drive', body: joint.a!, at: joint.at, dir };
  const w = p.weight.kg * G;
  return { ok: true, request: {
    type: 'mbdRun',
    bodies: j.bodies.map((b) => ({ name: b.name, origin: b.origin, mass: 0 })),
    joints: [...j.joints, drive],
    loads: [{ body, at: p.weight.at, force: up === 'y' ? [0, -w, 0] : [0, 0, -w] }],
    sweep: [{ joint: j.joints.length, from: zero + p.from, to: zero + p.to }],
    steps: STEPS,
  } };
}

/** Each solved frame as (joint value, effort at the joint, force at the handle). The handle force is by virtual work:
 *  effort times how far the joint moves per millimetre the handle travels, so it holds for any linkage. */
export function pressCurve(j: Joints, p: Press, run: Run): PressPoint[] {
  const joint = j.joints.find((x) => x.mate === p.joint)!;
  const body = p.handle ? bodyOf(j, p.handle.component) : -1;
  const frames = run.frames;
  const value = (i: number) => p.from + ((p.to - p.from) * i) / (STEPS - 1);
  const handle = (i: number): V3 => {
    const m = rigidOf(frames[i]!.bodies[body]!, j.bodies[body]!.origin), q = p.handle!.at;
    return [0, 1, 2].map((k) => m.r[3 * k]! * q[0] + m.r[3 * k + 1]! * q[1] + m.r[3 * k + 2]! * q[2] + m.t[k]!) as V3;
  };
  // the joints may leave some other body free (a rod that spins); what matters is the bodies the numbers are read from
  const read = [joint.a ?? -1, joint.b ?? -1, bodyOf(j, p.weight?.component ?? ''), body].filter((k) => k >= 0);
  const chord = (a: number, b: number): V3 => { const from = handle(a), to = handle(b); return [to[0] - from[0], to[1] - from[1], to[2] - from[2]]; };
  return frames.flatMap((f, i) => {
    const effort = (f.joints[j.joints.length] as { effort?: number } | undefined)?.effort;
    if (effort === undefined || f.balanced === false || read.some((k) => (f.bodies[k] as { determined?: boolean } | undefined)?.determined === false)) return [];
    const point: PressPoint = { x: value(i), effort };
    if (body >= 0 && frames.length > 1) {
      // the chord between the frames either side (one side at the ends), and the joint's change over it
      const a = Math.max(0, i - 1), b = Math.min(frames.length - 1, i + 1);
      let along = chord(a, b), ds = Math.hypot(...along);
      const turn = value(b) - value(a);
      // at an end there is no frame beyond: a second-order difference finds a handle standing still there, however finely the range is cut
      let still = false;
      if ((i === 0 || i === frames.length - 1) && frames.length > 2) {
        const s = i === 0 ? 1 : -1, p0 = handle(i), p1 = handle(i + s), p2 = handle(i + 2 * s);
        const v = [0, 1, 2].map((k) => (s * (-3 * p0[k]! + 4 * p1[k]! - p2[k]!)) / 2) as V3;
        // standing still at the end, or turned back inside the last step (it leaves the end the other way than the step goes)
        still = Math.hypot(...v) < 0.15 * ds || dot(v, along) < 0;
        // the difference spans one step, the chord it replaces too
        if (!still) { along = v; ds = Math.hypot(...v); }
      }
      // the handle coming back the way it went is a dead centre between these frames: nothing read there would mean anything
      if (still || (a < i && i < b && dot(chord(a, i), chord(i, b)) < 0)) point.dead = true;
      else if (ds > 1e-9) {
        point.handle = (effort * (joint.type === 'hinge' ? (turn * Math.PI) / 180 : turn)) / ds;
        point.dir = unit(effort < 0 ? [-along[0], -along[1], -along[2]] : along).map((v) => v + 0) as V3;
      }
    }
    return [point];
  });
}

/** The largest force either way: at the handle when there is one, else at the joint (a torque in N m for a hinge). */
export function pressPeak(points: PressPoint[], p: Press, slider = false): { value: number; at: number; unit: 'N' | 'Nm'; share: number | null } | null {
  if (!points.length) return null;
  const dead = points.find((x) => x.dead);
  if (dead) return { value: Infinity, at: dead.x, unit: 'N', share: null };
  const byHandle = points.some((x) => x.handle !== undefined);
  const of = (x: PressPoint) => Math.abs(byHandle ? x.handle ?? 0 : slider ? x.effort : x.effort / 1000);
  const top = points.reduce((a, b) => (of(b) > of(a) ? b : a));
  const force = byHandle || slider;
  return { value: of(top), at: top.x, unit: force ? 'N' : 'Nm', share: force && p.weight ? of(top) / (p.weight.kg * G) : null };
}
