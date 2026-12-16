// Selection summary and face history: the body-name and hover-label helpers, the selection summary and quick
// measure texts, the open document, the face-history dots data and its open / close helpers.
// Extracted from main.tsx.
import { useMemo } from 'preact/hooks';
import type { InspectProps, SectionState } from './inspect/InspectPanel';
import { summarize } from './select/actions';
import { summaryText } from './select/summary';
import { chipsOf } from './select/SelectionList';
import { isBodyName } from './select/model';
import { useQuickMeasure } from './inspect/QuickMeasure';
import { useContinuity } from './useContinuity';
import { useNetEdit } from './useNetEdit';
import { anchorsOf, buildFaceHistory, dotsFor } from './faceHistory';
import { rowOfName, BodyRow } from './bodies';
import { analysisStore, app, bodyRowsFor, continuityStore, controller, faceHistoryStore, netStore, store } from './appContext';

export interface SelectionSummaryDeps {
  inspect: { props: InspectProps; toggleMeasure: (on?: boolean) => void; measuring: boolean; runMass: () => Promise<void>; runInterference: () => Promise<void>; runIntersection: () => Promise<void>; toggleSection: () => void; cutPlane: (plane: SectionState["plane"], faceId?: string) => void; sectionOff: () => void; section: SectionState; sectionRange: [number, number] | null; setSection: (patch: Partial<SectionState>) => void; sectionOn: boolean; copy: (text: string) => void; copyMeasure: () => void | null; };
  selectedFace: () => string | null;
  sketching: { id: string; name: string; plane?: string; } | null;
}

export function useSelectionSummary(deps: SelectionSummaryDeps) {
  const { inspect, selectedFace, sketching } = deps;

  // a body is called by its name from the Bodies list (a script / user name or its feature's), 'Body n' only when it has none
  let bodyRowsCache: BodyRow[] | null = null;
  const bodyNameOf = (n: string): string | null => { const r = rowOfName(bodyRowsCache ??= bodyRowsFor(false), n); return r?.named ? r.name : null; };
  const hoverLabel = (n: string | null) => (n && isBodyName(n) ? chipsOf([n], controller.selModel(), bodyNameOf)[0].label : n);
  const selModelNow = store.selection.value.length ? controller.selModel() : null;
  const selText = selModelNow ? summaryText(summarize(selModelNow, store.selection.value)) : '';
  useContinuity(controller, continuityStore, store.selection.value, (l) => app.viewport?.setContinuity(l), !!sketching);
  useNetEdit(controller, netStore, selectedFace(), () => app.viewport, analysisStore.opts.value.mode === 'gaussian' ? 'gaussian' : 'mean', !!sketching);
  const quickText = useQuickMeasure(controller, store.selection.value, selText, inspect.measuring || !!sketching);
  const doc = controller.document();
  // per-surface history: which features made or used each face (read only), the dots on the busy ones and the list behind a dot
  const fhOn = faceHistoryStore.on.value, fhOpen = faceHistoryStore.open.value;
  const fhData = useMemo(() => {
    const m = controller.bodyFaces();
    if ((!fhOn && !fhOpen) || !m || !doc) return null;
    const hist = buildFaceHistory(doc.features as never, m.faceIds);
    const anchors = anchorsOf(m, m.faceIds);
    return { hist, anchors, dots: dotsFor(hist, anchors) };
  }, [fhOn, !!fhOpen, controller.revision]);
  function singleSelectedFace(): string | null { const s = store.selection.value; const m = controller.bodyFaces(); return s.length === 1 && !s[0].includes('|') && !!m && m.faceIds.includes(s[0]) ? s[0] : null; }
  function openFaceHistory(face: string | null): void {
    if (!face) return;
    const a = controller.bodyFaces() ? anchorsOf(controller.bodyFaces()!, [face]).get(face) : undefined;
    const p = a ? app.viewport?.projectToClient(a.at) : null;
    faceHistoryStore.show(face, p?.x ?? innerWidth / 2, p?.y ?? innerHeight / 2);
  }

  return {
    bodyNameOf,
    doc,
    fhData,
    fhOn,
    fhOpen,
    hoverLabel,
    openFaceHistory,
    quickText,
    selText,
    singleSelectedFace,
  };
}
