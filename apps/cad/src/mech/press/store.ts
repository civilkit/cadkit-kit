// The effort panel's state: the joints read from the mates, what is driven and loaded, the solved curve and the pose shown.
// The kernel and viewer come in through `PressDeps`. Posing is display only.
import { signal } from '@preact/signals-core';
import type { Rigid } from '@kit/motion';
import { drivable, pressCurve, pressRequest, type Joints, type Press, type PressPoint, type Why } from './model';
import { readRunOf } from './run';
import { rigidOf, type V3 } from '../suspension';

export interface PressDeps {
  docKey: string;
  /** changes when the model does: the joints are read again */
  shape?: string;
  /** `doc.mechanism` */
  setup: unknown;
  /** the kernel's `mbdFromMates`; null when the running kernel has none */
  joints(): Promise<Joints | null>;
  run(q: { type: 'mbdRun' }): Promise<unknown>;
  show(pose: ReadonlyMap<string, Rigid> | null): void;
  save(s: { press: Press }): void;
  /** put the parts back where they are assembled, whatever posed them */
  assemble?(): void;
  exploded?(): boolean;
  up(): 'y' | 'z';
}
export type PressProblem = Why | 'noKernel' | 'reach' | 'failed' | 'handleOnGround' | 'exploded';
export interface PressState {
  busy: boolean;
  joints: Joints | null;
  joint: string;
  from: number;
  to: number;
  weight: Press['weight'] | null;
  handle: Press['handle'] | null;
  /** the joint value the parts are shown at; null: as modelled */
  at: number | null;
  /** the solved bodies at `at`, for what is drawn on them */
  frame: ReadonlyArray<{ pos: number[]; rot: number[] }> | null;
  /** the panel is on screen, so its marks are too */
  visible: boolean;
  points: PressPoint[];
  picking: 'weight' | 'handle' | null;
  problem: PressProblem | null;
  playing: boolean;
}
const START: PressState = { busy: false, joints: null, joint: '', from: -30, to: 30, weight: null, handle: null, at: null, frame: null, visible: false, points: [], picking: null, problem: null, playing: false };
const DEFAULT_KG = 80, PERIOD_MS = 4000;
const range = (j: Joints, mate: string) => { const x = j.joints.find((y) => y.mate === mate); const from = x?.min ?? -30; return { from, to: x?.max !== undefined && x.max > from ? x.max : from + 60 }; };

export function createPressStore() {
  const state = signal<PressState>(START);
  const set = (patch: Partial<PressState>) => { state.value = { ...state.value, ...patch }; };
  let deps: PressDeps | null = null, docKey = '', shape = '', seq = 0, started: number | null = null;
  /** the setup last seen in or written to the file, as text */
  let saved = 'null';
  const savedIn = (setup: unknown): string => JSON.stringify((setup as { press?: Press } | null)?.press ?? null);
  let poses: ReadonlyArray<{ bodies: Array<{ pos: number[]; rot: number[] }> }> = [];

  const press = (): Press => {
    const s = state.value;
    return { joint: s.joint, from: s.from, to: s.to, ...(s.weight ? { weight: s.weight } : {}), ...(s.handle ? { handle: s.handle } : {}) };
  };

  function moveTo(value: number): void {
    const s = state.value;
    if (!deps || !s.joints || !poses.length) return;
    const i = Math.max(0, Math.min(poses.length - 1, Math.round(((value - s.from) / (s.to - s.from)) * 40)));
    const out = new Map<string, Rigid>();
    s.joints.bodies.forEach((b, k) => { const pose = poses[i]!.bodies[k]; if (pose) for (const c of b.components) out.set(c, rigidOf(pose, b.origin)); });
    deps.show(out);
    set({ at: s.from + ((s.to - s.from) * i) / 40, frame: poses[i]!.bodies });
  }

  // only a pose this panel put up is taken down: another tool's is left alone
  function reset(): void { const posed = state.value.at !== null; set({ playing: false, at: null, frame: null }); if (posed) deps?.show(null); }

  async function solve(): Promise<void> {
    const s = state.value;
    if (!deps || !s.joints) return;
    const mine = ++seq;
    reset();
    poses = [];
    const q = pressRequest(s.joints, press(), deps.up());
    if (!q.ok) { set({ points: [], problem: q.why, busy: false }); return; }
    set({ busy: true });
    const run = readRunOf(await deps.run(q.request as unknown as { type: 'mbdRun' }).catch(() => null));
    if (mine !== seq) return;
    if (!run) { set({ points: [], problem: 'noKernel', busy: false }); return; }
    poses = run.frames;
    const points = pressCurve(state.value.joints!, press(), run);
    const h = state.value.handle, joints = state.value.joints!;
    const onGround = !!h && !joints.bodies.some((b) => b.components.includes(h.component));
    set({ points, busy: false, problem: run.error ? (points.length ? 'reach' : 'failed') : !points.length ? 'failed' : onGround ? 'handleOnGround' : null });
  }

  function keep(): void { saved = JSON.stringify(press()); deps?.save({ press: press() }); }

  async function change(patch: Partial<PressState>): Promise<void> { set(patch); keep(); await solve(); }

  async function read(): Promise<void> {
    if (!deps) return;
    const mine = ++seq;
    set({ busy: true, problem: null });
    const joints = await deps.joints().catch(() => null);
    if (mine !== seq) return;
    if (!joints) { set({ busy: false, problem: 'noKernel' }); return; }
    const can = drivable(joints);
    const filed = (deps.setup as { press?: Press } | null)?.press;
    saved = savedIn(deps.setup);
    const kept = filed && can.some((j) => j.mate === filed.joint) ? filed : null;
    const joint = kept?.joint ?? can[0]?.mate ?? '';
    set({ joints, joint, ...range(joints, joint), weight: kept?.weight ?? null, handle: kept?.handle ?? null, ...(kept ? { from: kept.from, to: kept.to } : {}), points: [], busy: false });
    await solve();
  }

  return {
    state, read, moveTo, reset,
    /** the panel came on or left the screen; leaving puts the parts back */
    show(visible: boolean): void {
      if (!visible) { reset(); set({ visible, picking: null }); return; }
      set({ visible });
      if (deps && !state.value.joints && !state.value.busy && savedIn(deps.setup) !== 'null') void read();   // a file with a curve opens to it
    },
    /** the posed parts were put back by someone else */
    poseCleared(): void { if (state.peek().at !== null) set({ playing: false, at: null, frame: null }); },
    attach(d: PressDeps): void {
      deps = d;
      const was = shape;
      shape = d.shape ?? '';
      if (d.docKey !== docKey) { docKey = d.docKey; seq++; poses = []; saved = savedIn(d.setup); state.value = { ...START, visible: state.peek().visible }; return; }
      // the model changed, or the saved setup did (undo, or another file under the same name)
      const filed = savedIn(d.setup), moved = filed !== saved;
      saved = filed;
      if ((was !== shape || moved) && state.peek().joints) queueMicrotask(() => void read());
    },
    async choose(joint: string): Promise<void> { const j = state.value.joints; if (j) await change({ joint, ...range(j, joint) }); },
    async setRange(from: number, to: number): Promise<void> { if (Number.isFinite(from) && Number.isFinite(to)) await change({ from, to }); },
    async setMass(kg: number): Promise<void> { const w = state.value.weight; if (w && Number.isFinite(kg)) await change({ weight: { ...w, kg } }); },
    async clearHandle(): Promise<void> { await change({ handle: null }); },
    startPick(what: 'weight' | 'handle'): void {
      const picking = state.value.picking === what ? null : what;
      if (picking && deps?.exploded?.()) { set({ picking: null, problem: 'exploded' }); return; }
      if (picking) { reset(); deps?.assemble?.(); }   // points are picked on the parts as assembled
      set({ picking, ...(state.value.problem === 'exploded' ? { problem: null } : {}) });
    },
    async picked(pick: { comp: string; point: V3 }): Promise<void> {
      const what = state.value.picking;
      if (!what) return;
      const at = pick.point.map((v) => Math.round(v * 100) / 100 + 0) as V3;
      set({ picking: null });
      await change(what === 'weight' ? { weight: { component: pick.comp, at, kg: state.value.weight?.kg ?? DEFAULT_KG } } : { handle: { component: pick.comp, at } });
    },
    play(): void { if (poses.length < 2) return; started = null; set({ playing: true }); },
    pause(): void { set({ playing: false }); },
    /** one frame of playback: up and down the range */
    tick(now: number): void {
      const s = state.value;
      if (!s.playing) return;
      started ??= now;
      moveTo(s.from + (s.to - s.from) * ((1 - Math.cos((2 * Math.PI * (now - started)) / PERIOD_MS)) / 2));
    },
  };
}
export type PressStore = ReturnType<typeof createPressStore>;
