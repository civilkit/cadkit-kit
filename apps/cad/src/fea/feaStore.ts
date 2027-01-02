// Stress analysis state: the set-up, the run and its result. Kept for the session, never saved in the part.
import { signal } from '@preact/signals-core';
import type { FeaRefusal, FeaResult, FeaSurface } from './types';
import { autoSize, buildSetup, checkInput, retryFactor, type ScaleName, type FeaInput, type LoadDir, type LoadItem, type LoadKind, type ResultView } from './feaModel';
import type { FeaRunner } from './feaRunner';
import type { MaterialDef } from '../materials';

export type PickTarget = 'support' | number;
export type FeaPhase =
  | { state: 'idle' }
  | { state: 'running'; size: number | null }
  | { state: 'done'; result: FeaResult; size: number }
  | { state: 'refused'; code: string; message: string; faces: string[] };

/** Limits of the colour scale of one view; null keeps its automatic value (0, the largest). */
export interface FeaLimits { fixed: boolean; lo: number | null; hi: number | null }
/** How a result is drawn: its scale, each view's limits (in that view's units), and what is shown. */
export interface FeaLook { scale: ScaleName; limits: Record<ResultView, FeaLimits>; mesh: boolean; colours: boolean; marks: boolean }

export interface FeaState {
  look: FeaLook;
  open: boolean;
  supports: string[];
  loads: LoadItem[];
  /** material name; null takes the part's */
  material: string | null;
  meshSize: number | null;
  ownWeight: boolean;
  picking: PickTarget | null;
  view: ResultView;
  /** draw the result bent by its (exaggerated) movement */
  deform: boolean;
  phase: FeaPhase;
}

export interface FeaStoreDeps {
  runner: FeaRunner;
  /** the body's tessellation with face names and exact volume; null when there is no solid */
  surface(quality: 'normal' | 'fine'): Promise<FeaSurface | null>;
}

const START: FeaState = { look: { scale: 'rainbow', limits: { stress: { fixed: false, lo: null, hi: null }, displacement: { fixed: false, lo: null, hi: null } }, mesh: false, colours: true, marks: true }, open: false, supports: [], loads: [{ id: 1, kind: 'force', faces: [], value: 100, dir: 'into' }], material: null, meshSize: null, ownWeight: false, picking: null, view: 'stress', deform: false, phase: { state: 'idle' } };

export const loadDefaults = (kind: LoadKind): { value: number; dir: LoadDir } => ({ value: kind === 'force' ? 100 : 1, dir: 'into' });

export function createFeaStore(deps: FeaStoreDeps) {
  const state = signal<FeaState>(START);
  let generation = 0, nextId = 2;
  let seen: { part: string; shape: string } | null = null;
  const set = (patch: Partial<FeaState>) => { state.value = { ...state.value, ...patch }; };
  /** Anything that changes the set-up makes the result (or refusal) out of date and ends a run. */
  const change = (patch: Partial<FeaState>) => { generation++; if (state.value.phase.state === 'running') deps.runner.cancel(); set({ ...patch, phase: { state: 'idle' } }); };
  const facesOf = (t: PickTarget): string[] => (t === 'support' ? state.value.supports : state.value.loads.find((l) => l.id === t)?.faces ?? []);
  const withFaces = (t: PickTarget, faces: string[]): Partial<FeaState> =>
    t === 'support' ? { supports: faces } : { loads: state.value.loads.map((l) => (l.id === t ? { ...l, faces } : l)) };
  const refused = (r: FeaRefusal) => set({ phase: { state: 'refused', ...r.error } });

  return {
    state,
    open() { set({ open: true }); },
    // closing keeps the set-up and its result; a run in progress is ended
    close() { if (state.value.phase.state === 'running') change({ open: false, picking: null }); else set({ open: false, picking: null }); },
    toggle() { if (state.value.open) this.close(); else this.open(); },
    /** What is on screen now. Another part forgets the set-up (its face names mean other faces); an edit of the same part
     *  drops the result, which no longer belongs to it. Kept here so that it is noticed even while the panel was away. */
    sync(part: string, shape: string) {
      const was = seen;
      seen = { part, shape };
      if (!was) return;
      if (was.part !== part) change({ ...START, open: state.value.open, look: state.value.look });
      else if (was.shape !== shape && state.value.phase.state !== 'idle') change({});
    },
    facesOf,
    /** Start or end picking faces for `target`. Faces already selected in the view are taken at once. */
    pickFor(target: PickTarget, selected: string[] = []) {
      if (selected.length) { change({ ...withFaces(target, [...new Set([...facesOf(target), ...selected])]), picking: null }); return; }
      set({ picking: state.value.picking === target ? null : target });
    },
    endPicking() { set({ picking: null }); },
    /** A click on faces while picking: each is added, or taken out if already in. */
    pick(names: string[]) {
      const t = state.value.picking;
      if (t === null || !names.length) return;
      let faces = facesOf(t);
      for (const n of names) faces = faces.includes(n) ? faces.filter((f) => f !== n) : [...faces, n];
      change(withFaces(t, faces));
    },
    removeFace(target: PickTarget, face: string) { change(withFaces(target, facesOf(target).filter((f) => f !== face))); },
    addLoad(kind: LoadKind = 'force') { change({ loads: [...state.value.loads, { id: nextId++, kind, faces: [], ...loadDefaults(kind) }] }); },
    removeLoad(id: number) { change({ loads: state.value.loads.filter((l) => l.id !== id), ...(state.value.picking === id ? { picking: null } : {}) }); },
    setLoad(id: number, patch: Partial<Omit<LoadItem, 'id' | 'faces'>>) {
      // a force and a pressure are in different units: a new kind starts from its own default
      change({ loads: state.value.loads.map((l) => (l.id === id ? { ...l, ...(patch.kind && patch.kind !== l.kind ? loadDefaults(patch.kind) : {}), ...patch } : l)) });
    },
    setMaterial(material: string) { change({ material }); },
    setMeshSize(meshSize: number | null) { change({ meshSize }); },
    setOwnWeight(ownWeight: boolean) { change({ ownWeight }); },
    setView(view: ResultView) { set({ view }); },
    setLook(patch: Partial<FeaLook>) { set({ look: { ...state.value.look, ...patch } }); },
    setLimits(patch: Partial<FeaLimits>) {
      const { look, view } = state.value;
      set({ look: { ...look, limits: { ...look.limits, [view]: { ...look.limits[view], ...patch } } } });
    },
    setDeform(deform: boolean) { set({ deform }); },
    cancel() { change({}); },

    async run(material: MaterialDef, up: 'y' | 'z' = 'z'): Promise<void> {
      const s = state.value;
      const input: FeaInput = { supports: s.supports, loads: s.loads, material, meshSize: s.meshSize, ...(s.ownWeight ? { down: (up === 'y' ? [0, -1, 0] : [0, 0, -1]) as [number, number, number] } : {}) };
      set({ picking: null });
      const early = checkInput(input);
      if (early) { refused(early); return; }
      const mine = ++generation;
      set({ phase: { state: 'running', size: s.meshSize } });
      const stale = () => mine !== generation;
      try {
        let surface = await deps.surface('normal');
        let size = s.meshSize, attempt = 0, fine = false;
        for (;;) {
          if (stale()) return;
          if (!surface) { refused({ ok: false, error: { code: 'no_solid', message: '', faces: [] } }); return; }
          size ??= autoSize(surface);
          const setup = buildSetup(surface, input, size);
          if ('ok' in setup) { refused(setup); return; }
          set({ phase: { state: 'running', size } });
          const r = await deps.runner.run(surface, setup);
          if (stale()) return;
          if (r.ok) { set({ phase: { state: 'done', result: r, size } }); return; }
          if (r.error.code === 'tessellation_mismatch' && !fine) { fine = true; surface = await deps.surface('fine'); continue; }
          const f = s.meshSize === null ? retryFactor(r.error.code, attempt++) : null;
          if (f === null) { refused(r); return; }
          size *= f;
        }
      } catch (e) {
        if (!stale()) refused({ ok: false, error: { code: 'engine_failure', message: (e as Error).message, faces: [] } });
      }
    },
  };
}
export type FeaStore = ReturnType<typeof createFeaStore>;
