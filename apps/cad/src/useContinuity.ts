import { useEffect, useRef } from 'preact/hooks';
import { DEFAULT_TOL, pickEdges, planFor, polylineOf, type ContReport, type Level, type Polyline } from './continuity';
import { EMPTY_VIEW, type ContinuityStore } from './continuityState';

export interface ContinuityHost {
  revision: number;
  continuity(faces: string[], q: { required: Level; whole: boolean }): Promise<ContReport | null>;
}

/** Keeps the store's view and the viewport's edge colouring in step with the selection, the required level, the whole-body switch and the model. Nothing is asked while it is off. */
export function useContinuity(host: ContinuityHost, store: ContinuityStore, selection: readonly string[], setLines: (l: Polyline[] | null) => void, blocked: boolean): void {
  const seq = useRef(0);
  const on = store.on.value, required = store.required.value, whole = store.whole.value;
  const key = selection.join('\u0001');
  useEffect(() => {
    const mine = ++seq.current;
    const stale = (): boolean => mine !== seq.current;
    if (!on || blocked) { setLines(null); if (store.view.value !== EMPTY_VIEW) store.view.value = EMPTY_VIEW; return; }
    const plan = planFor(selection, whole);
    if (!plan) { setLines(null); store.view.value = { ...EMPTY_VIEW, required }; return; }
    store.view.value = { ...store.view.value, state: 'busy', required, kind: plan.kind };
    host.continuity(plan.faces, { required, whole: plan.whole }).then((report) => {
      if (stale()) return;
      if (!report) { setLines(null); store.view.value = { state: 'error', edges: [], tol: null, required }; return; }
      const edges = pickEdges(report, plan);
      const lines = edges.map((e) => polylineOf(e, report.tol ?? DEFAULT_TOL, required)).filter((p): p is Polyline => !!p);
      setLines(lines.length ? lines : null);
      store.view.value = { state: edges.length ? 'ok' : 'none', kind: plan.kind, edges, tol: report.tol, required };
    }).catch(() => { if (!stale()) { setLines(null); store.view.value = { state: 'error', edges: [], tol: null, required }; } });
  }, [on, required, whole, key, host.revision, blocked]);
  useEffect(() => () => setLines(null), []);
}
