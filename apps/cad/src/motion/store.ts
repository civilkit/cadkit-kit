// The motion store: everything the Motion tab, the left panel and the bottom timeline share, as signals plus the actions on them (drive a slider, find
// limits, make and key a study, play it, export a clip). The components are thin views of it; the ribbon commands call the same actions. All kernel and
// viewer access comes in through `MotionDeps`, handed over by the app on every redraw (`attach`), so the store is tested with a fake.
import { computed, signal } from '@preact/signals-core';
import {
  readNamedPoses, withNamedPose, withoutNamedPose, newPoseId, uniquePoseName, poseTargets, type NamedPose,
  clampTransformToContactSets, rigidOnly, createPlayer, resolveKeys, withKeyValue, describeStop, detectContactSetCollisions, FPS, firstIssue, frameTime, isSweep, latestOnly, lerpPose, newContactSetId, newStudyId, poseDeltas, poseRequestAt, rangeOf, readContactSets, readMotion, readStopOnContact, readStudies, solvedFrom, studyFrames, toggleContactSetMember as toggleMember, withContactSet, withKey, withoutContactSet, withoutKey, withoutStudy, withStudy,
  simplifyTrail, trailOf, cacheKey, cacheState, cachedOf, decodeSolved, encodeSolved, withCached, type CacheState, type TrailTarget, type V3 as V3m, NO_MOTION, followerOf, readCouples, readDriverCouples, readFollowers, type BodyMeshMap, type ContactReply, type ContactSet, type DriverSetting, type Ease, type Frame, type KernelDriver, type MotionDoc, type Player, type Rigid, type Solved, type SolveReply, type Study, type StudyIssue, type SweepReply, type LoopMode,
} from '@kit/motion';
import { t } from '../i18n';
import { dragStep, localOf, worldOf, type Projector, type V2, type V3 } from './dragSolve';
import { exportClip, ClipError, browserBytes, browserDecode, browserSleep, type ClipFormat, type Recorder } from './exportClip';
import { fixedComponentIds, type MateComponentFrame, type MateFaceGeo, type MateFeatureLike } from './physicsMates';
import { readPhysicsSettings, withPhysicsSettings, type PhysicsDocSettings } from './physicsSettings';
import { findMaterial } from '../materials';
import { runDynamics, type DynamicsIo, type Outcome } from './dynamics';

type Fail = { error: string; mate?: string } | null;
export interface ActiveContactBadge { setId?: string; bodyA: string; bodyB: string; penetrationMm?: number }
export interface MotionDeps {
  /** Which document this is (its name): the panel's own settings start again in another one. */
  doc?: string;
  /** This open document, not its contents: a copy of the same assembly in another tab has another. */
  documentId?: string;
  /** A string that changes when the document changes in a way that can change the drivers (mates, parts). */
  docKey: string;
  /** The kernel build the poses are solved by (a hash of its wasm); '' when it is not known: a stored solve then never matches another build. */
  kernel?: string;
  /** The ids and kinds of the document's features (labels of mates). */
  features: Array<{ id: string; type: string; kind?: string }>;
  /** `doc.motion` as the document has it now. */
  motion: unknown;
  solve(poses: Array<Record<string, number>>, opts?: { clearance?: number; contact?: boolean }): Promise<SolveReply | Fail>;
  sweep(req: { driver: string; from?: number; to: number; clearance?: number; hold?: Record<string, number> }): Promise<SweepReply | Fail>;
  components(): Array<{ id: string; place?: Frame; connectors?: ReadonlyArray<readonly [string, { name?: string } & Frame]> }>;
  /** Optional triangle meshes per body/component for continuous BVH contact set resolution. */
  bodyMeshes?(): BodyMeshMap;
  /** Which way is up in this document (physics gravity and ground follow it). Z when not said. */
  upAxis?(): 'y' | 'z';
  /** Optional world-space analytic face geometry for mate faces (used by Rapier physics joints). */
  measureFaces?(names: string[]): Promise<Record<string, MateFaceGeo>>;
  nameOf(id: string): string;
  /** Material name assigned to a part/component (or the document's material), used by Rapier3D physics. */
  materialOf?(id: string): string | null;
  /** Document-level default material name. */
  docMaterial?: string | null;
  /** The kernel's `mbdFromMates` and `mbdRun`, for Physics' accurate mode. */
  dynamics?: Pick<DynamicsIo, 'mates' | 'run'>;
  /** Select and frame these components (a contact, a stop). */
  show(ids: string[]): void;
  /** Add a limits mate for a driver; null when added, else why not. */
  copyToLimits(mate: string, min: number, max: number): Promise<string | null>;
  /** The value of a document variable expression (`=stroke/2`), for keys that hold one; null when it does not resolve. Without it keys keep their last number. */
  resolve?(expr: string): number | null;
  /** How long a probe of the movable-parts search may take before it is given up (ms, default 15000). */
  probeMs?: number;
  /** Keep the motion settings in the document; `step` makes it one undo step (a solve's stored poses are not one). */
  save(m: MotionDoc, step?: boolean): void;
  clip?: {
    show(pose: ReadonlyMap<string, Rigid> | null): void;
    capture(): Promise<Blob | null>;
    recorder(mime: string): Recorder | null;
    supports(mime: string): boolean;
    save(name: string, data: Uint8Array, mime: string): Promise<void>;
  };
}

export interface Found { min: SweepReply | null; max: SweepReply | null }

const frameMoved = (a: Frame, b: Frame): boolean => [a.o, a.x, a.y, a.z].some((v, k) => v.some((x, i) => Math.abs(x - [b.o, b.x, b.y, b.z][k]![i]!) > 1e-7));

/** The other joints of `mate`'s kind between the same two parts, whichever way round they were picked. */
function pairedWith(mate: string, features: readonly unknown[]): string[] {
  type Joint = { id: string; type?: string; kind?: string; a?: { component?: string }; b?: { component?: string } };
  const pair = (m: Joint) => (m.type === 'mate' && (m.kind === 'revolute' || m.kind === 'slider') && m.a?.component && m.b?.component ? [m.kind, ...[m.a.component, m.b.component].sort()].join(' ') : null);
  const joints = features as Joint[];
  const me = joints.find((m) => m.id === mate);
  const key = me ? pair(me) : null;
  return key ? joints.filter((m) => m.id !== mate && pair(m) === key).map((m) => m.id) : [];
}

export function createMotionStore() {
  let deps: MotionDeps | null = null;
  let docKey = '';
  let motionKey = '';
  let motionObj: unknown = undefined;
  /** Studies solved in this session: editing one solves it again when played (as before the poses were kept); a stored solve from a file that no longer fits waits for the Solve again button. */
  const solvedHere = new Set<string>();
  // ---- the pose on screen
  const pose = signal<ReadonlyMap<string, Rigid> | null>(null);
  const values = signal<Record<string, number>>({});
  const sliders = values;   // the slider values on screen (what Save pose keeps)
  /** Where the kernel says each joint ended up: what an unset slider shows. Never sent back (a second hinge's value beside the first is refused). */
  const reported = signal<Record<string, number>>({});
  const problem = signal<string | null>(null);
  const contact = signal<ContactReply | null>(null);
  const stopOnContact = signal(false);
  const activeContact = signal<ActiveContactBadge | null>(null);
  const bodyMeshes = signal<BodyMeshMap | null>(null);
  // ---- drivers
  const drivers = signal<KernelDriver[] | null>(null);
  const clearance = signal(0);
  const finding = signal<string | null>(null);
  const found = signal<Record<string, Found>>({});
  const motion = signal<MotionDoc>(NO_MOTION);
  // ---- studies
  const studyId = signal<string | null>(null);
  const time = signal(0);
  const playing = signal(false);
  const speed = signal(1);
  const ease = signal<Ease>('inOut');
  const solved = signal<Solved | null>(null);
  /** The state of the study's stored solve: none, fresh (played from the document) or stale (the assembly, the mates, the study or the kernel changed since: never played, the user re-solves). */
  const cache = signal<CacheState>('none');
  /** Whether the poses on hand were solved with the collision check (false: nothing was looked for; null: not known). */
  const solvedChecked = signal<boolean | null>(null);
  const computing = signal(false);
  const studyProblem = signal<string | null>(null);
  const exporting = signal<{ done: number; of: number } | null>(null);
  const exported = signal<string | null>(null);
  /** The key picked in the timeline (a tap on its mark): what Delete, the arrow keys and the Delete key button act on. */
  const selectedKey = signal<{ mate: string; index: number } | null>(null);
  /** Auto key (as in SolidWorks' Motion Study): with a study open, a slider moved at the scrub time sets the key there (and a start key at 0 the first time a slider is keyed after 0). Playing, seeking and Find limits never key. */
  const autoKey = signal(true);
  // ---- dragging a part in the view to move the mechanism (see dragSolve.ts)
  const dragging = signal<string | null>(null);
  const movable = signal<Set<string> | null>(null);   // the components some driver moves (null until known)
  let grab: { comp: string; local: V3; locked: string | null; pointer: V2 | null; project: Projector | null; running: boolean; ending: boolean } | null = null;
  const NUDGE = 0.5;   // degrees or mm: the small step the kernel is asked about to learn how the grabbed point moves
  const MAX_STEP = { angle: 45, distance: 100 };   // never move a driver further than this in one pointer move
  let player: Player | null = null;
  let token = 0;
  let stopExport = false;
  let active = 0;

  const need = (): MotionDeps => { if (!deps) throw new Error('motion store: not attached'); return deps; };
  const studies = (): Study[] => readStudies(motion.value);
  const study = (): Study | null => { const all = studies(); return all.find((s) => s.id === studyId.value) ?? all[0] ?? null; };
  const contactSets = (): ContactSet[] => readContactSets(motion.value);
  const namedPoses = (): NamedPose[] => readNamedPoses(motion.value);
  const parts = (): string[] => {
    if (!deps) return [];
    const ids = new Set<string>();
    for (const c of deps.components()) if (c.id) ids.add(c.id);
    for (const f of deps.features) if (f.type === 'insertPart' && f.id) ids.add(f.id);
    return [...ids];
  };
  const matchesContactSet = (a: string, b: string): ContactSet | null => {
    const sets = contactSets();
    const enabled = sets.filter((s) => s.enabled && s.memberIds.length >= 2);
    if (enabled.length > 0) {
      return enabled.find((s) => s.memberIds.includes(a) && s.memberIds.includes(b)) ?? null;
    }
    if (sets.length > 0) return null;
    return { id: 'default', name: 'Default', enabled: true, memberIds: [a, b] };
  };
  const studyKey = (): string => { const s = study(); return s ? JSON.stringify([s.duration, s.loop, s.clearance, s.collide ?? null, resolveKeys(s, deps?.resolve).tracks, ...(s.run ? [s.run] : [])]) : ''; };   // resolved: a changed variable solves the study again
  /** Whether a study's solve checks collisions: the study's own setting, else on for a small mechanism and off for one with more than 20 moving components or whose last solve took over 30 s (the check is the slow part). */
  const COLLIDE_MAX_MOVING = 20, COLLIDE_MAX_MS = 30000;
  const lastSolveMs = new Map<string, number>();
  const collideOf = (s: Study): boolean => {
    if (typeof s.collide === 'boolean') return s.collide;
    const moving = movable.value?.size ?? (deps && deps.components().length > 40 ? Infinity : 0);   // (not known yet: judged by the size of the assembly)
    return moving <= COLLIDE_MAX_MOVING && (lastSolveMs.get(s.id) ?? cachedOf(motion.value, s.id)?.ms ?? 0) <= COLLIDE_MAX_MS;
  };
  const showPose = (p: ReadonlyMap<string, Rigid> | null) => { pose.value = p && p.size ? p : null; };

  // ---- the trail of a picked point while the study plays (worked out from the solved frames' rig transforms; no kernel call)
  const trailTarget = signal<TrailTarget | null>(null);
  const trailPicking = signal(false);
  const trailShown = signal(true);
  const trailPath = computed<V3m[]>(() => { const sv = solved.value, tg = trailTarget.value; return sv && tg && trailShown.value ? simplifyTrail(trailOf(sv.deltas, tg)) : []; });
  const currentKey = (): string => cacheKey(docKey, studyKey(), '');
  /** A stored solve made by another kernel build than the one running is stale too (while the running build is not yet known, only the key is compared). */
  const otherKernel = (stored: { kernel: string } | null): boolean => !!stored && !!stored.kernel && !!deps?.kernel && stored.kernel !== deps.kernel;
  const refreshCache = () => {
    const sd = study();
    if (!sd) { cache.value = 'none'; return; }
    const st = cacheState(motion.value, sd.id, currentKey());
    const sx = st === 'fresh' && otherKernel(cachedOf(motion.value, sd.id)) ? 'stale' : st;
    cache.value = sx === 'stale' && solvedHere.has(sd.id) ? 'none' : sx;   // an edit made in this session solves again when played: nothing to warn about
  };
  const dropSolved = (keepTrail = false) => { if (!keepTrail) trailTarget.value = null; trailPicking.value = false; player?.pause(); player = null; token++; solved.value = null; playing.value = false; studyProblem.value = null; computing.value = false; refreshCache(); };
  /** The nudge (degrees or mm) each driver is tried with to see which parts it moves: small, since a big one asks more of a mechanism that cannot move. */
  const PROBE_STEP = 0.5, PROBE_MS = 15000;
  const TIMED_OUT = Symbol('timed out');
  const withLimit = <T,>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> => new Promise((resolve) => { const id = setTimeout(() => resolve(TIMED_OUT), ms); p.then((v) => { clearTimeout(id); resolve(v); }, () => { clearTimeout(id); resolve(TIMED_OUT); }); });
  let probeRun = 0;
  /** The driver whose probe the kernel did not answer (the search for movable parts stopped there); null when all were answered. */
  const probeStuck = signal<string | null>(null);
  const refreshDrivers = async () => {
    const d = need();
    const r = await d.solve([], { contact: false });
    drivers.value = r && 'drivers' in r ? r.drivers : [];
    await findMovable();
  };
  /** Which components some driver moves: one solve with each driver nudged, and every component whose frame differs from the base pose. A drag only takes hold of these, so a left-drag on a fixed part still orbits. */
  const findMovable = async () => {
    const ds = drivers.value ?? [];
    if (!ds.length) { movable.value = new Set(); return; }
    // only the driver being tried is specified; the others stay free for the mechanism to settle (as the sliders do), else coupled drivers (a gear mate with its two hinges) conflict.
    // One pose per request: the kernel works on one thing at a time, so a slider moved meanwhile waits for one pose, not for all of them.
    const d = need();
    const r0 = await d.solve([{}], { contact: false });
    const p0 = r0 && 'poses' in r0 ? r0.poses[0] : null;
    if (!p0?.ok) { movable.value = null; return; }
    const at0 = new Map(p0.places.map((x) => [x.id, x.place]));
    const out = new Set<string>();
    const run = ++probeRun;
    probeStuck.value = null;
    for (const dr of ds) {
      if (run !== probeRun) return;   // a study is being solved (or the document changed): the rest of the probes are not asked, the study does not wait behind them
      // a probe the kernel never answers (a solver that does not stop) must not hold the search for ever: it is given up, and the reason is shown
      const r = await withLimit(d.solve([{ [dr.mate]: dr.value + PROBE_STEP }], { contact: false }), d.probeMs ?? PROBE_MS);
      if (r === TIMED_OUT) { probeStuck.value = dr.mate; break; }
      const pz = r && 'poses' in r ? r.poses[0] : null;
      if (!pz?.ok) continue;
      for (const x of pz.places) { const f0 = at0.get(x.id); if (f0 && frameMoved(f0, x.place)) out.add(x.id); }
    }
    movable.value = out;
  };
  /** Where a driver stands when nobody has set it: the mate's own value (0 for a hinge or a slot, the mated distance for a distance mate). */
  const home = (mate: string): number => drivers.value?.find((d) => d.mate === mate)?.value ?? 0;
  /** The last slider values that solved, and why a later one was refused. */
  let solvedValues: Record<string, number> = {};
  const stuck = signal<{ by: string | null; mate: string; value: number } | null>(null);
  const reset = () => { solvedValues = {}; stuck.value = null; pose.value = null; values.value = {}; reported.value = {}; problem.value = null; contact.value = null; activeContact.value = null; };

  /** While a gesture (a key drag, a slider drag, typing in a box) is under way its edits are kept without a step; `endEdit` makes them one. */
  let gesture: { before: MotionDoc } | null = null;
  // (the document now differs from what `attach` last read, so it is read again: an undo that brings that very value back must be seen)
  const save = (m: MotionDoc, step = true) => { motion.value = m; motionKey = ''; motionObj = undefined; need().save(m, step && !gesture); };
  let stopDynamics: (() => void) | null = null;
  const saveStudy = (s: Study) => { save({ ...motion.value, studies: withStudy(motion.value, s) } as MotionDoc); };

  const store = {
    beginEdit() { gesture ??= { before: motion.value }; },
    endEdit() {
      const g = gesture;
      gesture = null;
      const after = motion.value;
      if (!g || after === g.before) return;
      save(g.before, false);   // the step's "before" is what the document held before the gesture
      save(after);
    },
    // state
    autoKey, dragging, movable, probeStuck, pose, values, reported, problem, stuck, contact, stopOnContact, activeContact, bodyMeshes, drivers, clearance, finding, found, motion, studyId, time, playing, speed, ease, solved, cache, solvedChecked, computing, studyProblem, exporting, exported, selectedKey,
    /** The saved motion record is the app's copy plus what was saved here since. */
    studies, study, contactSets, namedPoses, parts,
    trailTarget, trailPicking, trailShown, trailPath,
    /** Trail: the next vertex or face picked in the view is the point whose path is drawn. */
    startTrail() { trailPicking.value = !trailPicking.value; },
    /** The point (a place on component `comp` before any motion) whose path over the study is drawn; the study is solved when it is not yet. */
    setTrail(comp: string, point: number[]) { trailPicking.value = false; trailTarget.value = { comp, point: [...point] }; trailShown.value = true; void store.build(); },
    clearTrail() { trailTarget.value = null; trailPicking.value = false; },

    /** Called on every redraw of the app: hands over the document and the services. Refreshes what depends on the document when it changed. */
    attach(d: MotionDeps) {
      if (deps && d.documentId !== deps.documentId) stopDynamics?.();
      if (deps && d.doc !== deps.doc) clearance.value = 0;
      deps = d;
      const mk = d.motion === motionObj ? motionKey : JSON.stringify(d.motion ?? null);   // (the stored solves are large: a motion object that is the same one is not looked at again)
      motionObj = d.motion;
      if (mk !== motionKey) {
        motionKey = mk;
        const before = studyKey();
        motion.value = readMotion(d.motion);
        stopOnContact.value = readStopOnContact(d.motion);
        // changed from outside the panel (undo, redo): what was solved for the study as it was is dropped, and the view follows it
        if (before && studyKey() !== before && d.docKey === docKey) {
          clearance.value = study()?.clearance ?? 0;
          selectedKey.value = null;
          dropSolved();
          if (pose.value && study()?.tracks.length) void store.seek(time.value);
        }
      }
      if (d.docKey !== docKey) {
        const first = docKey === '';
        docKey = d.docKey;
        found.value = {};
        dropSolved();
        if (!first) reset();
        drivers.value = null;
        if (active > 0) void refreshDrivers();
      }
      refreshCache();
    },
    /** A view that shows the motion calls this when it appears (and the returned function when it goes): the drivers are only asked for while one is on screen. */
    use(): () => void {
      active++;
      if (drivers.value === null && deps) void refreshDrivers();
      return () => { active = Math.max(0, active - 1); };
    },
    refreshDrivers,
    set: showPose,
    reset,
    setBodyMeshes(m: BodyMeshMap | null) { bodyMeshes.value = m; },
    upAxis(): 'y' | 'z' { return deps?.upAxis?.() ?? 'z'; },
    bodyMeshesNow(): BodyMeshMap | null { return bodyMeshes.value ?? deps?.bodyMeshes?.() ?? null; },
    features(): readonly MateFeatureLike[] { return deps ? (deps.features as readonly MateFeatureLike[]) : []; },
    components(): readonly MateComponentFrame[] { return deps ? (deps.components() as readonly MateComponentFrame[]) : []; },
    fixedParts(): string[] { return deps ? fixedComponentIds(deps.features as readonly MateFeatureLike[]) : []; },
    materialOf(id: string): string | null { return deps?.materialOf?.(id) ?? deps?.docMaterial ?? null; },
    docMaterial(): string | null { return deps?.docMaterial ?? null; },
    physicsSettings(): PhysicsDocSettings { return readPhysicsSettings(motion.value); },
    savePhysicsSettings(next: PhysicsDocSettings, step = true): void {
      save(withPhysicsSettings(motion.value, next), step);
    },
    /** Bake a recorded physics run (array of per-frame pose maps) into a saved Motion Study so the timeline, scrubbing, and clip export can play it directly. */
    bakePhysicsStudy(name: string, duration: number, deltas: ReadonlyArray<ReadonlyMap<string, Rigid>>, replace = false): Study | null {
      if (deltas.length < 2) return null;
      const dur = Number.isFinite(duration) && duration > 0 ? +duration.toFixed(3) : +((deltas.length - 1) / FPS).toFixed(3);
      const list = studies();
      const id = (replace ? list.find((x) => x.source === 'physics' && x.name === name)?.id : undefined) ?? newStudyId(list);
      const s: Study = { id, name: name.trim() || t('motion.physics.bakedName', { n: list.length + 1 }), duration: dur, loop: 'once', clearance: 0, tracks: [], source: 'physics', ...(replace ? { run: Date.now() } : {}) };
      const out: Solved = {
        deltas: deltas.map((m) => new Map(m)),
        contacts: deltas.map(() => null),
        failed: deltas.map(() => null),
      };
      // Update studies + studyId first so currentKey() hashes the exact new study
      const withNewStudy = { ...motion.value, studies: withStudy(motion.value, s) } as MotionDoc;
      motion.value = withNewStudy;
      studyId.value = id;
      const key = currentKey();
      const entry = { ...encodeSolved(out, key, deps?.kernel ?? ''), ms: 0, collide: false };
      const solvedMap = withCached(withNewStudy, id, entry);
      dropSolved();
      solved.value = out;
      solvedChecked.value = false;
      solvedHere.add(id);
      studyProblem.value = null;
      time.value = 0;
      save({ ...withNewStudy, solved: solvedMap } as MotionDoc, true);
      refreshCache();
      showPose(out.deltas[0] ?? null);
      return s;
    },
    hasDynamics(): boolean { return !!deps?.dynamics; },
    async runDynamics(duration: number, signal?: AbortSignal): Promise<Outcome> {
      const d = deps;
      if (!d?.dynamics) return { kind: 'failed' };
      const saved = readPhysicsSettings(motion.value);
      const own = new AbortController();
      const cancel = () => own.abort();
      signal?.addEventListener('abort', cancel);
      stopDynamics = cancel;
      const out = await runDynamics({
        ...d.dynamics,
        parts: () => d.components().map((c) => c.id),
        up: () => d.upAxis?.() ?? 'z',
        densityOf: (id) => {
          const material = d.materialOf?.(id) ?? d.docMaterial;
          return saved.parts?.[id]?.density ?? (material ? findMaterial(material)?.density : undefined);
        },
      }, duration, own.signal);
      if (signal?.aborted) return { kind: 'cancelled' };
      if (deps?.documentId !== d.documentId || deps?.docKey !== d.docKey) return { kind: 'stale' };
      if (out.kind === 'done') this.bakePhysicsStudy(t('motion.dynamics.runName'), out.duration, out.frames, true);
      return out;
    },
    measureFaces(names: string[]): Promise<Record<string, MateFaceGeo>> {
      return deps?.measureFaces ? deps.measureFaces(names).catch(() => ({})) : Promise.resolve({});
    },

    // ---- named poses (the slider values saved under a name; display only)
    /** Save the slider values now as a pose; null (nothing saved) when no slider has been set. The name is made different from the others. */
    savePose(name?: string): NamedPose | null {
      const values: Record<string, number> = {};
      for (const [k, x] of Object.entries(sliders.value)) if (Number.isFinite(x)) values[k] = x;
      if (!Object.keys(values).length) return null;
      const all = namedPoses();
      const id = newPoseId(all);
      const pose: NamedPose = { id, name: uniquePoseName(all, name ?? t('motion.poses.name', { n: id.replace(/^pose/, '') })), values };
      save({ ...motion.value, poses: withNamedPose(motion.value, pose) } as MotionDoc);
      return pose;
    },
    /** Move the sliders and the mechanism to a saved pose. Returns the mates the pose names that are no longer drivers (skipped), or null when there is no such pose. */
    async goToPose(id: string): Promise<string[] | null> {
      const p = namedPoses().find((x) => x.id === id);
      if (!p) return null;
      const ds = drivers.value ?? [];
      const t_ = poseTargets(p, ds, (mate) => { const dr = ds.find((d) => d.mate === mate); return dr ? rangeOf(dr, motion.value.drivers) : null; });
      values.value = t_.values;
      await store.drive(t_.values);
      return t_.missing;
    },
    renamePose(id: string, name: string) {
      const p = namedPoses().find((x) => x.id === id);
      if (!p || !name.trim()) return;
      save({ ...motion.value, poses: withNamedPose(motion.value, { ...p, name: uniquePoseName(namedPoses(), name, p.name) }) } as MotionDoc);
    },
    removePose(id: string) { save({ ...motion.value, poses: withoutNamedPose(motion.value, id) } as MotionDoc); },

    // ---- contact sets
    addContactSet(init?: Partial<ContactSet>): ContactSet {
      const all = contactSets();
      const id = init?.id ?? newContactSetId(all);
      const next: ContactSet = {
        id,
        name: init?.name ?? t('motion.contactSets.setName', { n: id.replace(/^cs/, '') }),
        enabled: init?.enabled ?? true,
        memberIds: init?.memberIds ? [...init.memberIds] : [],
        ...(init?.clearanceMm !== undefined ? { clearanceMm: init.clearanceMm } : {}),
      };
      save({ ...motion.value, contactSets: withContactSet(motion.value, next) } as MotionDoc);
      return next;
    },
    removeContactSet(id: string) {
      save({ ...motion.value, contactSets: withoutContactSet(motion.value, id) } as MotionDoc);
      if (activeContact.value?.setId === id) activeContact.value = null;
    },
    setContactSetEnabled(id: string, enabled: boolean) {
      const s = contactSets().find((x) => x.id === id);
      if (!s) return;
      save({ ...motion.value, contactSets: withContactSet(motion.value, { ...s, enabled }) } as MotionDoc);
      if (!enabled && activeContact.value?.setId === id) activeContact.value = null;
    },
    toggleContactSetMember(id: string, memberId: string) {
      const s = contactSets().find((x) => x.id === id);
      if (!s) return;
      save({ ...motion.value, contactSets: withContactSet(motion.value, toggleMember(s, memberId)) } as MotionDoc);
    },
    setStopOnContact(on: boolean) {
      stopOnContact.value = on;
      save({ ...motion.value, stopOnContact: on } as MotionDoc);
    },

    // ---- sliders
    /** The value on a driver's slider: what was set, else where the kernel says the joint is, else the mate's own value. */
    shown(mate: string): number { return values.value[mate] ?? reported.value[mate] ?? home(mate); },
    drive: latestOnly(async (v: Record<string, number>) => {
      const d = need();
      const r = await d.solve([v], { clearance: clearance.value });
      if (!r || !('poses' in r)) { problem.value = 'noKernel'; return; }
      const p = r.poses[0];
      if (!p) return;
      if (!p.ok) {
        problem.value = p.error ?? 'error'; contact.value = null; activeContact.value = null;
        // the view still shows the last pose that solved, so the sliders go back to it too (unless they have moved on already)
        const moved = Object.keys(v).find((k) => v[k] !== (solvedValues[k] ?? home(k)));
        if (values.value === v && moved) { values.value = { ...solvedValues }; stuck.value = { by: p.mate ?? null, mate: moved, value: solvedValues[moved] ?? home(moved) }; }
        return;
      }
      problem.value = null; stuck.value = null; solvedValues = v;

      reported.value = p.values ?? {};
      let nextDeltas = poseDeltas(d.components(), p);
      const meshes = bodyMeshes.value ?? d.bodyMeshes?.() ?? null;
      const enabledSets = contactSets().filter((s) => s.enabled && s.memberIds.length >= 2);

      if (meshes && enabledSets.length > 0) {
        const prevMap = pose.value ?? new Map<string, Rigid>();
        const prevXfs: Record<string, Rigid> = {};
        const nextXfs: Record<string, Rigid> = {};
        for (const id of parts()) {
          prevXfs[id] = rigidOnly(prevMap.get(id) ?? { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
          nextXfs[id] = rigidOnly(nextDeltas.get(id) ?? { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
        }
        if (stopOnContact.value) {
          let clampedAny = false;
          const clampedDeltas = new Map(nextDeltas);
          for (const [id, target] of nextDeltas) {
            const targetRig = rigidOnly(target);   // a stretched spring is checked as the rigid part
            const startRig = prevXfs[id] ?? { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
            const res = clampTransformToContactSets(id, startRig, targetRig, enabledSets, meshes, prevXfs);
            if (res.clamped && res.contact) {
              clampedDeltas.set(id, res.clampedTransform);
              activeContact.value = { setId: res.contact.setId, bodyA: res.contact.bodyA, bodyB: res.contact.bodyB, penetrationMm: res.contact.penetrationMm };
              contact.value = { a: res.contact.bodyA, b: res.contact.bodyB, kind: 'contact', distance: 0, at: res.contact.contactPoint };
              clampedAny = true;
            }
          }
          if (clampedAny) {
            showPose(clampedDeltas);
            return;
          }
          activeContact.value = null;
        } else {
          const hits = detectContactSetCollisions(enabledSets, meshes, nextXfs);
          if (hits.length > 0) {
            activeContact.value = { setId: hits[0].setId, bodyA: hits[0].bodyA, bodyB: hits[0].bodyB, penetrationMm: hits[0].penetrationMm };
            contact.value = { a: hits[0].bodyA, b: hits[0].bodyB, kind: 'contact', distance: 0, at: hits[0].contactPoint };
            showPose(nextDeltas);
            return;
          }
          activeContact.value = null;
        }
      }

      if (p.contact) {
        const matched = matchesContactSet(p.contact.a, p.contact.b);
        if (matched) {
          contact.value = p.contact;
          activeContact.value = { setId: matched.id, bodyA: p.contact.a, bodyB: p.contact.b };
          if (stopOnContact.value) {
            const mates = Object.keys(v);
            if (mates.length === 1) {
              const mate = mates[0];
              const sw = await d.sweep({ driver: mate, from: home(mate), to: v[mate], clearance: clearance.value });
              if (isSweep(sw) && sw.stop.reason === 'contact') {
                values.value = { ...values.value, [mate]: sw.reached };
                const clampedSolve = await d.solve([{ [mate]: sw.reached }], { clearance: clearance.value });
                if (clampedSolve && 'poses' in clampedSolve && clampedSolve.poses[0]?.ok) {
                  reported.value = clampedSolve.poses[0].values ?? {};
                  nextDeltas = poseDeltas(d.components(), clampedSolve.poses[0]);
                }
              }
            }
          }
        } else {
          contact.value = null;
          activeContact.value = null;
        }
      } else {
        contact.value = null;
        activeContact.value = null;
      }
      showPose(nextDeltas);
    }),
    setValue(mate: string, x0: number) {
      if (!Number.isFinite(x0)) return;
      // a typed value outside the driver's Min and Max is held at the end of the range (the box shows where it stopped); a mate with no known range takes it as given
      const dr = drivers.value?.find((d) => d.mate === mate);
      const rg = dr ? rangeOf(dr, motion.value.drivers) : null;
      const x = rg ? Math.min(rg.max, Math.max(rg.min, x0)) : x0;
      const before = store.shown(mate);
      const next = { ...values.value, [mate]: x };
      // the other joint between the same two parts (a second hinge) is the same motion: asking for both values at once is refused
      for (const other of pairedWith(mate, deps?.features ?? [])) delete next[other];
      values.value = next;
      void store.drive(next);
      if (autoKey.value) store.keyFromSlider(mate, x, before);
    },
    setAutoKey(on: boolean) { autoKey.value = on; },
    /** True when a drag may take hold of this component: some driver moves it (or it is not known yet). */
    isMovable(comp: string): boolean { return movable.value ? movable.value.has(comp) : true; },
    /** The component's frame now and with each driver nudged, from one solve: what a drag needs to know about how the grabbed part moves. */
    async probeDrag(comp: string, only?: string): Promise<{ frames: Array<Frame | null>; drivers: Array<{ mate: string; step: number }> } | null> {
      const d = need();
      const ds = (drivers.value ?? []).filter((x) => !only || x.mate === only);   // once a driver is chosen only it is tried: fewer poses per step
      if (!ds.length) return null;
      const set = { ...values.value };   // what has been set (the pose on screen); the rest is free, exactly as drive() solves it
      const poses = [set, ...ds.map((dr) => ({ ...set, [dr.mate]: (set[dr.mate] ?? dr.value) + NUDGE }))];
      const r = await d.solve(poses, { clearance: clearance.value });
      if (!r || !('poses' in r) || r.poses.length !== poses.length) return null;
      return { frames: r.poses.map((p) => (p.ok ? p.places.find((x) => x.id === comp)?.place ?? null : null)), drivers: ds.map((dr) => ({ mate: dr.mate, step: NUDGE })) };
    },
    /** How far (pixels) the grabbed point would be from `pointer` with driver `mate` at `value`; null when that pose does not solve. Used to check a step really helps before taking it. */
    async dragErrorAt(mate: string, value: number, pointer: V2, project: Projector): Promise<number | null> {
      const g = grab;
      if (!g) return null;
      const d = need();
      const r = await d.solve([{ ...values.value, [mate]: value }], { clearance: clearance.value });
      const p = r && 'poses' in r ? r.poses[0] : null;
      const f = p?.ok ? p.places.find((x) => x.id === g.comp)?.place : null;
      const s = f ? project(worldOf(f, g.local)) : null;
      return s ? Math.hypot(pointer[0] - s[0], pointer[1] - s[1]) : null;
    },
    /** Take hold of component `comp` at world point `hit` (where the pointer met it at the pose on screen). False when there is nothing to drive it. */
    async beginDrag(comp: string, hit: V3): Promise<boolean> {
      if (dragging.value) store.endDrag();
      const probe = await store.probeDrag(comp);
      const f0 = probe?.frames[0];
      if (!probe || !f0) return false;
      grab = { comp, local: localOf(f0, hit), locked: null, pointer: null, project: null, running: false, ending: false };
      dragging.value = comp;
      return true;
    },
    /** The pointer is now at `pointer` (pixels); `project` maps a world point to pixels. Moves are queued and only the latest is acted on; resolves when the part has caught up. */
    async dragMove(pointer: V2, project: Projector): Promise<void> {
      const g = grab;
      if (!g) return;
      g.pointer = pointer; g.project = project;
      if (g.running) return;
      g.running = true;
      try {
        // each pass: ask where the part is and how it would move, step towards the latest pointer; repeat until the part is at the cursor (or a pass cap)
        for (let pass = 0; pass < 8 && grab === g && g.pointer; pass++) {
          const at: V2 = g.pointer;
          const probe = await store.probeDrag(g.comp, g.locked ?? undefined);
          if (!probe || grab !== g) break;
          const st = dragStep({ ...probe, local: g.local, pointer: at, project: g.project!, locked: g.locked });
          if (!st) { if (g.pointer === at) break; continue; }
          if (!g.locked && st.errorPx > 4) g.locked = st.mate;
          const dr = drivers.value?.find((x) => x.mate === st.mate);
          if (!dr) break;
          const cap = MAX_STEP[dr.kind];
          const r = rangeOf(dr, motion.value.drivers);
          const from = store.shown(st.mate);
          const step = Math.max(-cap, Math.min(cap, st.delta));
          // The step comes from a straight-line guess of how the point moves, which is wrong for a big turn: only take it if it really brings the point closer to the cursor, else try half of it (up to four times)
          let taken = false;
          for (let k = 0; k < 5 && grab === g; k++) {
            const to = Math.max(r.min, Math.min(r.max, from + step / 2 ** k));
            if (to === from) break;   // at its limit: no point asking again
            const err = await store.dragErrorAt(st.mate, to, at, g.project!);
            if (grab !== g) break;
            if (err !== null && err < st.errorPx - 1e-6) { store.setValue(st.mate, to); taken = true; break; }
          }
          if (!taken) break;
        }
      } finally {
        g.running = false;
        if (g.ending && grab === g) { grab = null; dragging.value = null; }   // the drag ended while this move was being worked out: it has now caught up
      }
    },
    /** Let go. A move still being worked out (a quick flick that ends at once) is finished first, so the part does not stay where it was. */
    endDrag() {
      if (grab?.running) { grab.ending = true; return; }
      grab = null; dragging.value = null;
    },
    /** The auto key rule: a key at the scrub time for this slider; the first key of a slider after time 0 also gets a start key at 0 (the value it had before), so the motion begins where the mechanism was. */
    keyFromSlider(mate: string, x: number, before: number) {
      const s = study();
      if (!s || s.source === 'physics' || playing.value) return;
      const t = Math.max(0, Math.min(s.duration, time.value));
      let next = s;
      const hasTrack = s.tracks.some((tr) => tr.driver === mate);
      if (!hasTrack && t > 0.5 / FPS) next = withKey(next, mate, 0, before, ease.value);
      store.editStudy(withKey(next, mate, t, x, ease.value));
    },
    /** The clearance of the panel is the open study's too: what Find limits stops at, a study reports. */
    setClearance(c: number) { clearance.value = Number.isFinite(c) && c >= 0 ? c : 0; if (study()) store.editStudy({ clearance: clearance.value }); },
    /** Set the range; false when it is refused (Min must be below Max), so the box can say so and show the range as it is. */
    setRange(mate: string, patch: Partial<DriverSetting>): boolean {
      const d = drivers.value?.find((x) => x.mate === mate);
      if (!d) return false;
      const cur = rangeOf(d, motion.value.drivers);
      const next: DriverSetting = { mate, min: cur.min, max: cur.max, value: values.value[mate] ?? home(mate), ...patch };
      if (!(next.min < next.max)) return false;
      save({ ...motion.value, drivers: [...motion.value.drivers.filter((x) => x.mate !== mate), next] });
      // narrowing the range takes the slider's current value in with it, so the box never shows a value the range no longer allows
      const now = values.value[mate];
      if (now !== undefined && (now < next.min || now > next.max)) store.setValue(mate, Math.min(next.max, Math.max(next.min, now)));
      return true;
    },
    async findLimits(mate: string) {
      const d = drivers.value?.find((x) => x.mate === mate);
      if (!d) return;
      finding.value = mate;
      try {
        const r = rangeOf(d, motion.value.drivers);
        const ask = (to: number) => need().sweep({ driver: mate, from: d.value, to, clearance: clearance.value });
        // past the range as saved: "Use as range" ends it just short of the stop, which a sweep to there never meets
        const all = rangeOf(d, []);
        const lo = await ask(Math.min(r.min, all.min, -1));
        const hi = await ask(Math.max(r.max, all.max, 1));
        found.value = { ...found.value, [mate]: { min: isSweep(lo) ? lo : null, max: isSweep(hi) ? hi : null } };
      } finally { finding.value = null; }
    },
    useAsRange(mate: string) {
      const f = found.value[mate];
      if (!f?.min || !f.max || !(f.min.reached < f.max.reached)) return;
      save({
        ...motion.value,
        drivers: [...motion.value.drivers.filter((x) => x.mate !== mate), { mate, min: f.min.reached, max: f.max.reached, value: values.value[mate] ?? home(mate) }],
        limitsFound: [...((motion.value.limitsFound as unknown[] | undefined) ?? []).filter((x) => (x as { driver?: string }).driver !== mate), { driver: mate, min: f.min.stop, max: f.max.stop }],
      } as MotionDoc);
    },
    async copyToLimits(mate: string): Promise<string | null> {
      const d = drivers.value?.find((x) => x.mate === mate);
      if (!d) return null;
      const r = rangeOf(d, motion.value.drivers);
      return need().copyToLimits(mate, r.min, r.max);
    },
    /** "Hinge Door on pin": the kind of mate and the name the user gave it. */
    label(mate: string): string {
      const d = need();
      const f = d.features.find((x) => x.id === mate);
      const kind = f?.kind ? t('asm.mate.kind.' + f.kind) : t('motion.mate'), name = d.nameOf(mate);
      return name.toLowerCase().startsWith(kind.toLowerCase() + ' ') ? name : `${kind} ${name}`;
    },
    nameOf(id: string): string { return need().nameOf(id); },
    /** The mate with this name (a coupling names its leader by the joint's name), or undefined. */
    mateNamed(name: string): string | undefined { const d = need(); return d.features.find((x) => x.type === 'mate' && d.nameOf(x.id) === name)?.id; },
    /** A joint that a gear, rack and pinion or screw mate moves from another: who leads and the value it has now (the leader's times the ratio); null for a driver of its own. */
    followerOf(mate: string): { leader: string; leaderMate: string; ratio: number; offset: number; value: number } | null {
      return followerOf([...readCouples((deps?.features ?? []) as never), ...readFollowers(motion.value), ...readDriverCouples(drivers.value)], mate, (n) => store.mateNamed(n), values.value, (m) => store.nameOf(m));
    },
    stopWords(s: SweepReply, unit: string): { key: string; params: Record<string, string | number> } { return describeStop(s.stop, need().nameOf, unit, s.bisectCapped === true); },
    show(ids: string[]) { need().show(ids); },

    // ---- studies
    newStudy() {
      const all = studies();
      const id = newStudyId(all);
      saveStudy({ id, name: t('motion.study.name', { n: id.slice(1) }), duration: 4, loop: 'once', clearance: clearance.value, tracks: [] });
      studyId.value = id;
      time.value = 0;
      dropSolved();
    },
    selectStudy(id: string) { studyId.value = id; time.value = 0; selectedKey.value = null; clearance.value = study()?.clearance ?? 0; dropSolved(); },
    /** Solve the study again and keep the result: the button of a stale (or any) stored solve. */
    async resolve(): Promise<Solved | null> { dropSolved(); return store.build(true); },
    deleteStudy() {
      const s = study();
      if (!s) return;
      const next = { ...motion.value, studies: withoutStudy(motion.value, s.id) } as MotionDoc;
      studyId.value = null;
      save(next);
      dropSolved();
    },
    editStudy(patch: Partial<Study>) {
      const s = study();
      if (!s) return;
      const before = studyKey();
      saveStudy({ ...s, ...patch });
      if (JSON.stringify([patch.duration ?? s.duration, patch.loop ?? s.loop, patch.clearance ?? s.clearance, patch.tracks ?? s.tracks]) === before) return;
      // keys set (a slider moved with Auto key on) keep the trail, drawn again over the study as it is now; anything else drops it
      const keys = Object.keys(patch).every((k) => k === 'tracks' || k === 'id' || (patch as Record<string, unknown>)[k] === (s as unknown as Record<string, unknown>)[k]);
      dropSolved(keys);
      if (trailTarget.value) void store.build();
    },
    /** Whether solving this study checks for collisions (see `collideOf`); the solved poses are dropped, as they were made with the other setting. */
    collides(): boolean { const s = study(); return s ? collideOf(s) : false; },
    setCollide(on: boolean) { const s = study(); if (!s) return; saveStudy({ ...s, collide: on }); dropSolved(); },
    setEase(e: Ease) { ease.value = e; },
    setLoop(l: LoopMode) { store.editStudy({ loop: l }); },
    setDuration(x: number) { if (Number.isFinite(x) && x > 0) store.editStudy({ duration: x }); },
    /** A key for `mate` at the scrub time, at the value its slider holds now. Blocked on baked physics studies so the baked motion is not overwritten. */
    addKey(mate: string) {
      const s = study();
      if (s && s.source !== 'physics') store.editStudy(withKey(s, mate, time.value, store.shown(mate), ease.value));
    },
    /** A key at time `t` (a click on the timeline), at the slider's value. Blocked on baked physics studies so the baked motion is not overwritten. */
    addKeyAt(mate: string, t: number) {
      const s = study();
      if (!s || s.source === 'physics') return;
      const at = Math.max(0, Math.min(s.duration, t));
      // on a track with keys the new one takes the motion's value there, so adding it does not change the motion
      store.editStudy(withKey(s, mate, at, poseRequestAt(resolveKeys(s, deps?.resolve), at)[mate] ?? store.shown(mate), ease.value));
    },
    removeKey(mate: string, index: number) {
      const s = study();
      if (s) store.editStudy(withoutKey(s, mate, index));
      selectedKey.value = null;
      // the view shows what is left of the study, not the pose the deleted key held
      if (pose.value && study()?.tracks.some((tr) => tr.keys.length)) void store.seek(time.value);
    },
    /** Pick a key (and go to its time). */
    selectKey(mate: string, index: number) {
      selectedKey.value = { mate, index };
      const k = study()?.tracks.find((x) => x.driver === mate)?.keys[index];
      if (k) void store.seek(k.t);
    },
    /** Set key `index` of a track from typed text: a number, or `=expression` of the document's variables (the key then follows them). False when the text is neither. */
    setKeyValue(mate: string, index: number, text: string): boolean {
      const s = study();
      const next = s && withKeyValue(s, mate, index, text, (e) => need().resolve?.(e) ?? null);
      if (!next) return false;
      store.editStudy({ tracks: next.tracks });
      return true;
    },
    deleteSelectedKey() { const k = selectedKey.value; if (k) store.removeKey(k.mate, k.index); },
    /** Move a key to time `t` (snapped to a frame, kept inside the study). */
    moveKey(mate: string, index: number, t: number): number {
      const s = study();
      const tr = s?.tracks.find((x) => x.driver === mate);
      const k = tr?.keys[index];
      if (!s || !tr || !k) return index;
      const nt = +Math.max(0, Math.min(s.duration, Math.round(t * FPS) / FPS)).toFixed(3);
      if (nt === k.t) return index;
      const keys = tr.keys.map((x, i) => (i === index ? { ...x, t: nt } : x)).sort((a, b) => a.t - b.t);
      store.editStudy({ tracks: s.tracks.map((x) => (x === tr ? { ...x, keys } : x)) });
      const ni = keys.findIndex((x) => x.t === nt && x.v === k.v);
      selectedKey.value = { mate, index: ni >= 0 ? ni : index };
      time.value = nt; // the playhead goes with the key (the frames are solved again when it is played or scrubbed)
      return ni >= 0 ? ni : index;
    },

    // ---- playback
    async build(force = false): Promise<Solved | null> {
      const s = study();
      if (!s) return null;
      if (solved.value) return solved.value;
      // the stored solve: played as it is when it is the one for this assembly, mates, study and kernel; a stored solve that is not is never played
      const stored = cachedOf(motion.value, s.id);
      if (stored && !force && !(solvedHere.has(s.id) && !(stored.key === currentKey() && !otherKernel(stored)))) {
        const sv = stored.key === currentKey() && !otherKernel(stored) ? decodeSolved(stored) : null;
        if (sv) { solved.value = sv; solvedChecked.value = typeof stored.collide === 'boolean' ? stored.collide : null; refreshCache(); return sv; }
        studyProblem.value = 'staleSolve';
        refreshCache();
        return null;
      }
      probeRun++;   // the movable-parts probes still to be asked are dropped: the study goes first
      const mine = ++token;
      computing.value = true;
      studyProblem.value = null;
      const collide = collideOf(s);
      const began = Date.now();
      const r = await need().solve(studyFrames(resolveKeys(s, need().resolve)), { clearance: s.clearance, contact: collide });
      if (mine !== token) return null;
      lastSolveMs.set(s.id, Date.now() - began);
      computing.value = false;
      if (!r || !('poses' in r)) { studyProblem.value = 'noKernel'; return null; }
      const out = solvedFrom(need().components(), r.poses);
      solved.value = out;
      solvedChecked.value = collide;
      solvedHere.add(s.id);
      // keep it with the document (not an undo step) so the next session plays it without the kernel
      const entry = { ...encodeSolved(out, currentKey(), deps?.kernel ?? ''), ms: Date.now() - began, collide };
      const rest = withCached(motion.value, s.id, entry);
      save({ ...motion.value, solved: rest } as MotionDoc, false);
      refreshCache();
      return out;
    },
    cancel() { token++; computing.value = false; stopExport = true; },
    async ensurePlayer(): Promise<Player | null> {
      const s = study();
      if (!s) return null;
      const sv = await store.build();
      if (!sv) return null;
      if (!player) {
        player = createPlayer({
          frames: sv.deltas.length, duration: s.duration, loop: s.loop,
          // between two solved frames the pose is blended, so the motion is smooth at the display's rate, not stepped at the frame rate of the solve
          show: (_i, tm, pos) => {
            let effPos = pos;
            let effTm = tm;
            if (stopOnContact.value) {
              let hitFrame = -1;
              let hitInfo: { setId?: string; bodyA: string; bodyB: string; distance: number } | null = null;
              for (let k = 0; k <= Math.min(sv.contacts.length - 1, Math.ceil(pos)); k++) {
                const c = sv.contacts[k];
                if (c) {
                  const matched = matchesContactSet(c.a, c.b);
                  if (matched) {
                    hitFrame = k;
                    hitInfo = { setId: matched.id, bodyA: c.a, bodyB: c.b, distance: c.distance };
                    break;
                  }
                }
              }
              if (hitFrame >= 0 && hitInfo) {
                const safeFrame = Math.max(0, hitFrame - 1);
                effPos = Math.min(pos, safeFrame);
                effTm = frameTime(safeFrame, sv.deltas.length, s.duration);
                activeContact.value = { setId: hitInfo.setId, bodyA: hitInfo.bodyA, bodyB: hitInfo.bodyB };
                contact.value = { a: hitInfo.bodyA, b: hitInfo.bodyB, kind: 'contact', distance: hitInfo.distance, at: [0, 0, 0] };
                if (player?.playing) {
                  player.pause();
                  playing.value = false;
                }
              } else {
                activeContact.value = null;
                contact.value = null;
              }
            }
            const lo = Math.floor(effPos);
            showPose(lerpPose(sv.deltas[lo], sv.deltas[Math.min(lo + 1, sv.deltas.length - 1)], effPos - lo));
            time.value = +effTm.toFixed(3);
            // the sliders (and so the next Key) follow the playhead: what is shown is what gets keyed
            reported.value = {};   // an earlier reading belongs to another pose
            values.value = { ...values.value, ...poseRequestAt(resolveKeys(s, deps?.resolve), effTm) };
          },
          onEnd: () => { playing.value = false; },
          schedule: (cb) => { const id = requestAnimationFrame(cb); return () => cancelAnimationFrame(id); },
          now: () => performance.now(),
        });
        player.setSpeed(speed.value);
      }
      return player;
    },
    async play() { const p = await store.ensurePlayer(); if (!p) return; p.play(); playing.value = p.playing; },
    pause() { player?.pause(); playing.value = false; },
    async seek(t: number) { const p = await store.ensurePlayer(); if (!p) return; p.pause(); playing.value = false; p.seek(t); },
    setSpeed(v: number) { speed.value = v; player?.setSpeed(v); },
    issue(): StudyIssue | null { const s = study(); const sv = solved.value; return s && sv ? firstIssue(sv, s.duration) : null; },

    // ---- export
    hasStudy: (): boolean => study() !== null,
    /** The study's solved poses, for the path-traced video; null with no study or when it cannot be solved. */
    async studyFrames(): Promise<{ name: string; duration: number; poses: ReadonlyArray<ReadonlyMap<string, Rigid> | null> } | null> {
      const s = study();
      const sv = s ? await store.build() : null;
      if (!s || !sv) return null;
      player?.pause(); playing.value = false;
      return { name: s.name, duration: s.duration, poses: sv.deltas };
    },
    async exportClip(format: ClipFormat): Promise<void> {
      const d = need();
      const c = d.clip;
      const s = study();
      if (!c || !s) return;
      const sv = await store.build();
      if (!sv) return;
      player?.pause(); playing.value = false;
      stopExport = false; exported.value = null; studyProblem.value = null;
      exporting.value = { done: 0, of: sv.deltas.length };
      try {
        exported.value = await exportClip(format, s.name, {
          frames: sv.deltas.length, duration: s.duration,
          show: (i) => c.show(sv.deltas[i] ?? null),
          capture: () => c.capture(), recorder: (m) => c.recorder(m), supports: (m) => c.supports(m),
          decode: browserDecode, bytes: browserBytes, sleep: browserSleep, save: (n, data, m) => c.save(n, data, m),
          progress: (done, of) => { exporting.value = { done, of }; }, cancelled: () => stopExport,
        });
      } catch (e) {
        studyProblem.value = e instanceof ClipError ? e.code : 'failed';
      } finally { exporting.value = null; c.show(null); showPose(null); }
    },
  };
  return store;
}
export type MotionStore = ReturnType<typeof createMotionStore>;
