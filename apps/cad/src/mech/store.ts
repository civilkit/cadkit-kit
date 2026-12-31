// The suspension panel's state: the slider values, the pose they give, the wheel angles and forces there, the curves and playback.
// The kernel and the viewer come in through `MechDeps`. Posing is display only: nothing in the part changes.
import { signal } from '@preact/signals-core';
import type { Rigid } from '@kit/motion';
import { sampleSetup } from './sample';
import { JOINT, curvesOf, motionRequest, posedCorner, posesOf, readRun, staticsRequest, type Corner, type CurvePoint, type Frame, type Request, type Role, type Run, type Setup, type V3 } from './suspension';

export interface MechDeps {
  /** A string that changes with the document: the sliders start again in another one. */
  docKey: string;
  /** `doc.mechanism`. */
  setup: unknown;
  /** The kernel's `mbdRun`; null when the running kernel has none. */
  run(q: Request): Promise<unknown>;
  show(pose: ReadonlyMap<string, Rigid> | null): void;
  save(s: Setup): void;
  /** Component id to the name it has in the tree. */
  names?: Record<string, string>;
}
/** What the next click in the view is for. */
export type Picking = { kind: 'point'; name: PointName } | { kind: 'part'; role: Role };
export const ROLES: readonly Role[] = ['upright', 'lowerArm', 'upperArm', 'tieRod', 'rack'];
export type Problem = { kind: 'reach'; travel: number; steer: number } | { kind: 'noKernel' } | { kind: 'failed'; message: string } | { kind: 'loose' };
export interface Forces { tieRod: number; spring: number; lowerPivot: number; upperPivot: number }
export interface Curves { travel: CurvePoint[]; steer: CurvePoint[] }

export const POINTS = ['lowerFront', 'lowerRear', 'lowerBall', 'upperFront', 'upperRear', 'upperBall', 'tieInner', 'tieOuter', 'springLower', 'springUpper', 'wheelCentre'] as const;
export type PointName = (typeof POINTS)[number];

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(num);
/** The setup a file holds, or null when it has none or it is not whole (a hand-edited file may hold anything). */
export function readSetup(raw: unknown): Setup | null {
  const s = raw as Partial<Setup> | null | undefined, c = s?.corner as Partial<Corner> | undefined;
  if (!s || !c || !POINTS.every((p) => Array.isArray(c[p]) && c[p]!.length === 3 && c[p]!.every(num))) return null;
  if (![c.camber, c.toe, c.tyreRadius, s.load].every(num) || !pair(s.travel) || !pair(s.rack) || !s.bind) return null;
  return s as Setup;
}

const STEPS = 5, CURVE_STEPS = 41, PERIOD_MS = 4000;
const free = (f: Frame) => (f.probes[0] as { determined?: boolean }).determined === false;
const balanced = (f: Frame) => f.balanced ?? f.held;

export function createMechStore() {
  const setup = signal<Setup | null>(null);
  const travel = signal(0), steer = signal(0);
  const reading = signal<{ camber: number; toe: number; caster: number } | null>(null);
  const forces = signal<Forces | null>(null);
  const curves = signal<Curves | null>(null);
  const problem = signal<Problem | null>(null);
  const playing = signal(false);
  const picking = signal<Picking | null>(null);
  const names = signal<Record<string, string>>({});
  let deps: MechDeps | null = null;
  let docKey = '', setupText = '', seq = 0, curveSeq = 0, started: number | null = null;
  let opener: (() => void) | null = null;
  let swept: Frame[] = [];

  const solve = async (q: Request): Promise<Run | null> => {
    const run = readRun(await deps!.run(q));
    if (!run) problem.value = { kind: 'noKernel' };
    return run;
  };
  const clear = () => { seq++; curveSeq++; playing.value = false; travel.value = 0; steer.value = 0; reading.value = null; forces.value = null; curves.value = null; problem.value = null; picking.value = null; swept = []; };
  /** A changed setup: kept, saved with the file and solved again. */
  async function change(next: Setup): Promise<void> {
    setup.value = next; setupText = JSON.stringify(next); playing.value = false;
    deps?.save(next);
    await setPose(travel.peek(), steer.peek());
    await refreshCurves();
  }

  async function setPose(t: number, s: number): Promise<void> {
    const su = setup.peek();
    if (!su || !deps) return;
    const mine = ++seq;
    travel.value = t; steer.value = s;
    const run = await solve(motionRequest(su.corner, { travel: [0, t], rack: [0, s], steps: STEPS }));
    if (mine !== seq || !run) return;
    const f = run.frames.at(-1);
    if (!f) { problem.value = { kind: 'failed', message: run.error?.message ?? '' }; return; }
    // a run that stopped early shows as far as it got: that share of the way to the values asked for
    const share = (run.frames.length - 1) / (STEPS - 1);
    problem.value = run.error ? { kind: 'reach', travel: t * share, steer: s * share } : null;
    deps.show(posesOf(su, f, s * share));
    const p = f.probes[0]!;
    if (free(f)) problem.value = { kind: 'loose' };
    reading.value = free(f) ? null : { camber: p.camber, toe: p.toe, caster: p.caster };
    const held = readRun(await deps.run(staticsRequest(posedCorner(su.corner, f, s * share), su.load)));
    if (mine !== seq) return;
    const j = held && !held.error && held.frames[0] && balanced(held.frames[0]) ? held.frames[0].joints : undefined;
    const size = (v?: number[]) => (v ? Math.hypot(...v) : 0);
    forces.value = j?.length ? { tieRod: j[JOINT.tieRod]?.tension ?? 0, spring: j[JOINT.spring]?.tension ?? 0, lowerPivot: size(j[JOINT.lowerPivot]?.reaction), upperPivot: size(j[JOINT.upperPivot]?.reaction) } : null;
  }

  async function refreshCurves(): Promise<void> {
    const su = setup.peek();
    if (!su || !deps) return;
    const mine = ++curveSeq, t = travel.peek(), s = steer.peek();
    const over = await solve(motionRequest(su.corner, { travel: su.travel, rack: [s, s], steps: CURVE_STEPS }));
    const across = over && await solve(motionRequest(su.corner, { travel: [t, t], rack: su.rack, steps: CURVE_STEPS }));
    if (mine !== curveSeq || !over || !across) return;
    swept = over.frames;
    curves.value = { travel: curvesOf(over, su.travel[0], su.travel[1], CURVE_STEPS), steer: curvesOf(across, su.rack[0], su.rack[1], CURVE_STEPS) };
  }

  return {
    setup, travel, steer, reading, forces, curves, problem, playing, picking, names,
    attach(d: MechDeps): void {
      deps = d;
      if (JSON.stringify(names.peek()) !== JSON.stringify(d.names ?? {})) names.value = d.names ?? {};
      const text = JSON.stringify(d.setup ?? null);
      if (d.docKey !== docKey) { docKey = d.docKey; clear(); setupText = ''; }
      if (text !== setupText) { setupText = text; setup.value = readSetup(d.setup); }
    },
    setPose,
    /** Where the bodies are at the slider values and the forces holding them there (the stress check reads these). */
    async statics(): Promise<{ bodies: Frame['bodies']; forces: NonNullable<Frame['forces']> } | null> {
      const su = setup.peek();
      if (!su || !deps) return null;
      const s = steer.peek(), moved = await solve(motionRequest(su.corner, { travel: [0, travel.peek()], rack: [0, s], steps: STEPS }));
      const f = moved && !moved.error ? moved.frames.at(-1) : undefined;
      if (!f) return null;
      const held = readRun(await deps.run(staticsRequest(posedCorner(su.corner, f, s), su.load)))?.frames[0];
      return held && balanced(held) && held.forces ? { bodies: f.bodies, forces: held.forces } : null;
    },
    refreshCurves,
    /** How the sample is opened (the app's own sample loading, handed over once). */
    sampleOpener(f: () => void): void { opener = f; },
    openSample(): void { opener?.(); },
    async setPoint(name: PointName, axis: 0 | 1 | 2, value: number): Promise<void> {
      const su = setup.peek();
      if (!su || !deps || !num(value)) return;
      const point = su.corner[name].slice() as V3;
      point[axis] = value;
      await change({ ...su, corner: { ...su.corner, [name]: point } });
    },
    /** A setup for the assembly that is open: the sample's points to start from and no parts yet, each picked by hand. */
    create(): void {
      if (setup.peek() || !deps) return;
      void change({ ...sampleSetup(), bind: { upright: [], lowerArm: [], upperArm: [], tieRod: [], rack: [] } });
    },
    startPick(target: Picking): void { picking.value = JSON.stringify(picking.peek()) === JSON.stringify(target) ? null : target; },
    /** The clicked part and point, for whatever was being picked. */
    async picked(pick: { comp: string; point: V3 }): Promise<void> {
      const su = setup.peek(), what = picking.peek();
      if (!su || !what) return;
      picking.value = null;
      if (what.kind === 'point') await change({ ...su, corner: { ...su.corner, [what.name]: pick.point.map((v) => Math.round(v * 100) / 100) as V3 } });
      else {
        const had = su.bind[what.role] ?? [];
        await change({ ...su, bind: { ...su.bind, [what.role]: had.includes(pick.comp) ? had.filter((c) => c !== pick.comp) : [...had, pick.comp] } });
      }
    },
    play(): void { if (!setup.peek()) return; started = null; playing.value = true; if (!swept.length) void refreshCurves(); },
    pause(): void { playing.value = false; },
    /** One frame of playback: up and down over the travel range, drawn from the frames the travel curve was solved with. */
    tick(now: number): void {
      const su = setup.peek();
      if (!playing.peek() || !su || !deps || swept.length < 2) return;
      started ??= now;
      const at = (Math.sin((2 * Math.PI * (now - started)) / PERIOD_MS) + 1) / 2;
      const i = Math.round(at * (swept.length - 1)), f = swept[i]!;
      travel.value = su.travel[0] + ((su.travel[1] - su.travel[0]) * i) / (CURVE_STEPS - 1);
      deps.show(posesOf(su, f, steer.peek()));
      const p = f.probes[0]!;
      reading.value = free(f) ? null : { camber: p.camber, toe: p.toe, caster: p.caster };
    },
    reset(): void { clear(); deps?.show(null); },
  };
}
export type MechStore = ReturnType<typeof createMechStore>;
