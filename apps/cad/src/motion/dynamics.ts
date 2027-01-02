// A motion under gravity, as the kernel's `mbdRun` sees it (the kernel's docs/mbd.md, "Motion over time"): the request from what the mates give, or
// what holds it back. Nothing is left out quietly: a mate or limit the run would ignore stops it. Pure: numbers in, numbers out. mm, s, kg.
import { rigidOf, type V3 } from '../mech/suspension';
import type { Rigid } from '@kit/motion';
import type { Joints } from '../mech/press/model';

/** `mbdFromMates`' reply, with the masses it gives when every part of a body has a density. */
export interface MatesReport {
  ground: string[];
  bodies: Array<Joints['bodies'][number] & { mass?: number; centre?: V3; inertia?: number[] }>;
  joints: Joints['joints'];
  unmapped: Joints['unmapped'];
}
export type BlockerWhy = 'noGround' | 'unmapped' | 'limits' | 'noMass' | 'nothingMoves';
/** `ids` are mates for 'unmapped' and 'limits', parts for 'noMass'. */
export interface Blocker { why: BlockerWhy; ids: string[] }
export interface DynamicsRequest {
  type: 'mbdRun';
  bodies: Array<{ name: string; origin: V3; mass: number; centre: V3; inertia: number[] }>;
  joints: Joints['joints'];
  dynamics: { duration: number; output: number; gravity: V3; start: 'assembled' };
}

// a saved study plays 30 frames a second and holds 600
const GRAVITY = 9806.65, FPS = 30, LONGEST = 20;
/** kg/m^3 for a part with no material (aluminium). The panel marks these as assumed. */
export const ASSUMED_DENSITY = 2700;

export function densitiesFor(parts: readonly string[], of: (id: string) => number | undefined): { densities: Record<string, number>; assumed: string[] } {
  const assumed = parts.filter((id) => !((of(id) ?? 0) > 0));
  return { densities: Object.fromEntries(parts.map((id) => [id, assumed.includes(id) ? ASSUMED_DENSITY : of(id)!])), assumed };
}

export function dynamicsRequest(r: MatesReport, o: { duration: number; up: 'y' | 'z' }): { ok: true; request: DynamicsRequest } | { ok: false; blockers: Blocker[] } {
  const blockers: Blocker[] = [];
  const hold = (why: BlockerWhy, ids: string[], always = false) => { if (always || ids.length) blockers.push({ why, ids }); };
  if (!r.bodies.length) return { ok: false, blockers: [{ why: 'nothingMoves', ids: [] }] };
  if (!r.ground.length) hold('noGround', [], true);
  hold('unmapped', r.unmapped.map((u) => u.mate));
  hold('limits', r.joints.filter((j) => j.min !== undefined || j.max !== undefined).map((j) => j.mate));
  hold('noMass', r.bodies.filter((b) => !((b.mass ?? 0) > 0) || !b.centre || !b.inertia).flatMap((b) => b.components));
  if (blockers.length) return { ok: false, blockers };
  return { ok: true, request: {
    type: 'mbdRun',
    bodies: r.bodies.map((b) => ({ name: b.name, origin: b.origin, mass: b.mass!, centre: b.centre!, inertia: b.inertia! })),
    joints: r.joints,
    dynamics: { duration: Math.min(o.duration, LONGEST), output: 1 / FPS, gravity: o.up === 'y' ? [0, -GRAVITY, 0] : [0, 0, -GRAVITY], start: 'assembled' },
  } };
}

export interface RunReply {
  frames: Array<{ t: number; singular?: boolean; bodies: Array<{ pos: number[]; rot: number[] }> }>;
  /** set when the run ended early; the frames before are kept */
  error?: { code: string; frame: number; message: string } | null;
}
/** What a run reads from the document and the kernel; null from the kernel means it could not answer. */
export interface DynamicsIo {
  parts(): string[];
  /** kg/m^3, undefined when the part has no material */
  densityOf(id: string): number | undefined;
  up(): 'y' | 'z';
  mates(densities: Record<string, number>): Promise<MatesReport | null>;
  run(request: DynamicsRequest, signal?: AbortSignal): Promise<RunReply | null>;
}
export type Outcome =
  | { kind: 'failed'; message?: string; stop?: 'singular' }
  | { kind: 'cancelled' }
  /** the assembly changed while it was solving: nothing saved */
  | { kind: 'stale' }
  | { kind: 'blocked'; blockers: Blocker[] }
  /** `loose`: parts no joint holds, which fall on their own */
  | { kind: 'done'; frames: Array<Map<string, Rigid>>; duration: number; assumed: string[]; loose: string[]; stop: 'singular' | 'unsolved' | null; message?: string };

export async function runDynamics(io: DynamicsIo, duration: number, signal?: AbortSignal): Promise<Outcome> {
  const parts = io.parts();
  if (!parts.length) return { kind: 'blocked', blockers: [{ why: 'nothingMoves', ids: [] }] };
  const { densities, assumed } = densitiesFor(parts, (id) => io.densityOf(id));
  try {
    const mates = await io.mates(densities);
    if (!mates?.bodies) return { kind: 'failed' };
    const q = dynamicsRequest(mates, { duration, up: io.up() });
    if (!q.ok) return { kind: 'blocked', blockers: q.blockers };
    if (signal?.aborted) return { kind: 'cancelled' };
    const run = await io.run(q.request, signal);
    if (signal?.aborted) return { kind: 'cancelled' };
    if (!run?.frames) return { kind: 'failed' };
    const at = run.frames.findIndex((f) => f.singular);
    const kept = at < 0 ? run.frames : run.frames.slice(0, at);
    if (kept.length < 2) return { kind: 'failed', ...(run.error ? { message: run.error.message } : {}), ...(at >= 0 ? { stop: 'singular' as const } : {}) };
    const frames = kept.map((f) => new Map(mates.bodies.flatMap((b, i) => b.components.map((c) => [c, rigidOf(f.bodies[i]!, b.origin)] as const))));
    const held = new Set(mates.joints.flatMap((j) => [j.a, j.b]));
    const loose = mates.bodies.flatMap((b, i) => (held.has(i) ? [] : b.components));
    const stop = at >= 0 ? 'singular' : run.error ? 'unsolved' : null;
    return { kind: 'done', frames, duration: kept.at(-1)!.t, assumed, loose, stop, ...(stop === 'unsolved' ? { message: run.error!.message } : {}) };
  } catch (e) {
    if (signal?.aborted) return { kind: 'cancelled' };
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}
