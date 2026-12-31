// Saved views and the view rail: capture / apply / remember named views, the previous-view stack,
// arrow-key view turns and the ViewRail element. Extracted from main.tsx.
import { useState, useEffect, useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { Command } from '@kit/ui';
import type { InspectProps, SectionState } from './inspect/InspectPanel';
import type { Look } from './look';
import type { NavPrefs } from './navPrefs';
import { ViewRail, type LayerSet, type RailLayer, RAIL_LAYERS } from './ViewRail';
import type { StdViewId } from './ViewMenu';
import { addView, LAYER_KEYS, mergeViewField, readSavedViews, removeView, renameView, sameCamera, updateView, type SavedView, type ViewLayers, type ViewSnapshot } from './savedViews';
import { loadViewState, saveViewState } from './viewPersist';
import { displayPanel, toggleDisplayPanel } from './displayPanelState';
import { t } from './i18n';
import { analysisStore, app, base, controller, lookStore, shaderStore, store } from './appContext';
export interface ViewsLate {
  lookNormal: () => void;
  setBodyField: (key: 'appearance' | 'bodyNames' | 'view', value: unknown | null) => void;
  setHiddenBodies: (keys: string[]) => void;
}

export interface SavedViewsDeps {
  commands: Command[];
  inspect: { props: InspectProps; toggleMeasure: (on?: boolean) => void; measuring: boolean; runMass: () => Promise<void>; runInterference: () => Promise<void>; runIntersection: () => Promise<void>; toggleSection: () => void; cutPlane: (plane: SectionState["plane"], faceId?: string) => void; sectionOff: () => void; section: SectionState; sectionRange: [number, number] | null; setSection: (patch: Partial<SectionState>) => void; sectionOn: boolean; copy: (text: string) => void; copyMeasure: () => void | null; };
  lk: Look;
  navPrefs: NavPrefs;
  ortho: boolean;
  partName: string;
  setNavPrefs: Dispatch<StateUpdater<NavPrefs>>;
  setSettings: Dispatch<StateUpdater<boolean>>;
  sketching: { id: string; name: string; plane?: string; } | null;
  toggleProjection: () => void;
  /** Wizard controls the shell assigns right after its wizard hook is created (`Object.assign`); no call runs before then. */
  late: Partial<ViewsLate>;
}

/** The saved views stored on the open document. Module-level so the command table can count them while it is built, before the hook has run. */
export function savedViewsNow(): SavedView[] { return readSavedViews((controller.document() as unknown as { view?: unknown } | null)?.view); }

export function useSavedViews(deps: SavedViewsDeps) {
  const { commands, inspect, lk, navPrefs, ortho, partName, setNavPrefs, setSettings, sketching, toggleProjection, late } = deps;
  // Actions defined later in the shell (lookNormal comes from the sketch hook); only handlers and the view rail call them.
  const setHiddenBodies = late.setHiddenBodies as ViewsLate['setHiddenBodies'];
  const setBodyField = late.setBodyField as ViewsLate['setBodyField'];
  const lookNormal = late.lookNormal as ViewsLate['lookNormal'];

  // ---- saved views and the remembered current view ----
  const [activeView, setActiveView] = useState<string | null>(null);
  const [editViewId, setEditViewId] = useState<string | null>(null);
  /** The view as it is now: camera, up axis, style, edges layer, scene, shader, sky and hidden bodies. The style and lighting are the user's own while a body shader is on (the shader's are not kept). */
  /** Every layer the Layers tab toggles, as it is now. */
  function layersNow(): ViewLayers { const d = store.display.value; return Object.fromEntries(LAYER_KEYS.map((k) => [k, !!d[k]])) as ViewLayers; }
  /** Turn layers to what a view says; a layer it does not mention stays. The store is the one source the rail badge, the flyout and the Layers tab read. */
  function applyLayers(l: ViewLayers): void { for (const k of LAYER_KEYS) { const v = l[k]; if (v !== undefined && v !== store.display.value[k]) store.setDisplay(k, v); } }
  function captureView(): ViewSnapshot | null {
    const cam = app.viewport?.cameraState();
    if (!cam) return null;
    const lk = lookStore.look.value, base = shaderStore.baseLook();
    const hidden = (controller.document() as unknown as { view?: { hiddenBodies?: string[] } } | null)?.view?.hiddenBodies ?? [];
    return {
      camera: cam, up: app.viewport?.getUpAxis(),
      look: { style: base?.style ?? lk.style, light: base?.light ?? lk.light, intensity: lk.intensity, background: lk.background },
      edges: store.display.value.edges, layers: layersNow(), shader: { body: shaderStore.body.value, sky: shaderStore.sky.value }, hiddenBodies: [...hidden],
    };
  }
  /** Put a view back. Colours and finishes are not touched: a view has none. */
  function applyViewSnap(s: ViewSnapshot, animate: boolean): void {
    shaderStore.apply('standard', lookStore, analysisStore, partName);   // the user's own style and lighting come back first, then the view's
    if (s.look) lookStore.set(s.look);
    if (s.edges !== undefined && s.edges !== store.display.value.edges) store.setDisplay('edges', s.edges);
    if (s.layers) applyLayers(s.layers);
    if (s.shader) { if (s.shader.body !== 'standard') shaderStore.apply(s.shader.body, lookStore, analysisStore, partName); shaderStore.sky.value = s.shader.sky; }
    if (s.hiddenBodies) { const cur = (controller.document() as unknown as { view?: { hiddenBodies?: string[] } } | null)?.view?.hiddenBodies ?? []; if (JSON.stringify([...cur].sort()) !== JSON.stringify([...s.hiddenBodies].sort())) setHiddenBodies(s.hiddenBodies); }
    if (s.up && s.up !== app.viewport?.getUpAxis()) { const next = { ...navPrefs, upAxis: s.up }; setNavPrefs(next); app.viewport?.setNavigation(next); }
    if (animate) app.viewport?.flyToCamera(s.camera); else app.viewport?.setCameraState(s.camera);
  }
  /** The view this part was left in (kept in this browser): put back, and the first fit skipped. false when there is none, so the caller frames the part as before. */
  function restoreRememberedView(name: string | null | undefined): boolean {
    const s = loadViewState(name);
    if (!s) return false;
    applyViewSnap(s, false); app.viewport?.holdFit();
    return true;
  }
  function writeSavedViews(list: SavedView[]): void { setBodyField('view', mergeViewField((controller.document() as unknown as { view?: unknown } | null)?.view, { saved: list })); }
  function applyView(id: string): void { const v = savedViewsNow().find((x) => x.id === id); if (!v) return; const here = app.viewport?.cameraState(); if (here && v.layers) { prevViews.current.push({ ...here, layers: layersNow() }); if (prevViews.current.length > 20) prevViews.current.shift(); bumpPrev((n) => n + 1); } app.viewFlyUntil = performance.now() + 500; applyViewSnap(v, true); setActiveView(id); }
  function addCurrentView(): void {
    const snap = captureView(), list = savedViewsNow();
    if (!snap) return;
    if (list.length >= 24) { store.notify(t('views.full'), 'warn'); return; }
    const next = addView(list, snap);
    writeSavedViews(next);
    const added = next[next.length - 1];
    setActiveView(added.id); setEditViewId(added.id);
  }
  // ---- the view rail: current view name, previous view, the named views in the view menu ----
  const [stdNow, setStdNow] = useState<StdViewId | null>(null);
  const prevViews = useRef<Array<ViewSnapshot['camera'] & { layers?: ViewLayers }>>([]);
  const settledView = useRef<ViewSnapshot['camera'] | null>(null);
  const [, bumpPrev] = useState(0);
  function goPreviousView(): void {
    const back = prevViews.current.pop();
    if (!back || !app.viewport) return;
    settledView.current = back; app.viewFlyUntil = performance.now() + 500;
    if (back.layers) applyLayers(back.layers);   // a saved view that was applied from here also changed the layers: Previous view puts them back
    app.viewport.flyToCamera(back); setActiveView(null); bumpPrev((n) => n + 1);
  }
  // the camera counts as having moved on when it settles somewhere new: the place it left goes on the stack of earlier views (20 at most)
  useEffect(() => {
    const vp = app.viewport;
    if (!vp) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = vp.onFrame(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const cam = vp.cameraState();
        if (!cam) return;
        setStdNow(vp.standardViewNow() as StdViewId | null);
        const last = settledView.current;
        if (last && !sameCamera(cam, last, 0.01) && performance.now() >= app.viewFlyUntil) {
          prevViews.current.push(last); if (prevViews.current.length > 20) prevViews.current.shift(); bumpPrev((n) => n + 1);
        }
        if (!last || !sameCamera(cam, last, 0.01)) settledView.current = cam;
      }, 350);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [app.viewport]);
  const layerSet = (): LayerSet => Object.fromEntries(RAIL_LAYERS.map((l) => [l, store.display.value[l]])) as LayerSet;
  const viewRail = () => (
    <ViewRail
      viewLabel={stdNow ? t('cmd.view-' + stdNow) : (savedViewsNow().find((v) => v.id === activeView)?.name ?? t('rail.custom'))}
      layers={layerSet()} onLayers={(patch) => { for (const k of Object.keys(patch) as RailLayer[]) store.setDisplay(k, !!patch[k]); }}
      layerKey={(id) => commands.find((c) => c.id === 'layer-' + id)?.keys}
      onHome={() => app.viewport?.homeView()} onFit={() => app.viewport?.fit()} displayOpen={displayPanel.value} onDisplay={toggleDisplayPanel}
      menu={{
        stdNow, onStd: (id) => app.viewport?.setView(id, true), canPrev: prevViews.current.length > 0, onPrev: goPreviousView,
        named: savedViewsNow(), activeId: activeView, editId: editViewId, onEdit: setEditViewId, onEditDone: () => setEditViewId(null), showNamed: !sketching,
        onApply: applyView, onAdd: addCurrentView,
        onRename: (id, name) => writeSavedViews(renameView(savedViewsNow(), id, name)),
        onUpdate: (id) => { const sn = captureView(); if (sn) { writeSavedViews(updateView(savedViewsNow(), id, sn)); setActiveView(id); } },
        onDelete: (id) => { writeSavedViews(removeView(savedViewsNow(), id)); if (activeView === id) setActiveView(null); },
        onRestore: (v, i) => { const list = savedViewsNow(); writeSavedViews([...list.slice(0, i), v, ...list.slice(i)]); },
        ortho, onProjection: toggleProjection, style: lk.style, onStyle: (st) => lookStore.set({ style: st }),
        sectionOn: inspect.sectionOn, canSection: !sketching && !!controller.bodyBox(), onSection: inspect.toggleSection,
        onDisplayOptions: () => { displayPanel.value = true; }, onSettings: () => setSettings(true),
        ...(sketching ? { onLookNormal: lookNormal } : {}),
      }} />
  );
  // the chip stays lit only while the camera is still where the view put it
  useEffect(() => {
    if (!app.viewport || !activeView) return;
    return app.viewport.onFrame(() => { const v = savedViewsNow().find((x) => x.id === activeView); const c = app.viewport?.cameraState(); if (performance.now() < app.viewFlyUntil) return; if (!v || !c || !sameCamera(c, v.camera, 0.01)) setActiveView(null); });
  }, [app.viewport, activeView]);
  // the current view is remembered in this browser (debounced), never written into the document: an orbit must not mark the part modified
  const viewSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rememberCurrentView = (): void => { const s = captureView(); const nm = controller.document()?.name; if (s && nm && !sketching && !app.viewport?.awaitingFit) saveViewState(nm, s); };
  useEffect(() => {
    if (!app.viewport) return;
    const off = app.viewport.onFrame(() => { if (viewSaveTimer.current) clearTimeout(viewSaveTimer.current); viewSaveTimer.current = setTimeout(rememberCurrentView, 600); });
    const flush = () => { if (viewSaveTimer.current) { clearTimeout(viewSaveTimer.current); viewSaveTimer.current = null; rememberCurrentView(); } };
    addEventListener('pagehide', flush); addEventListener('visibilitychange', flush);
    return () => { off(); removeEventListener('pagehide', flush); removeEventListener('visibilitychange', flush); };
  }, [app.viewport]);

  return {
    addCurrentView,
    applyView,
    goPreviousView,
    prevViews,
    rememberCurrentView,
    restoreRememberedView,
    savedViewsNow,
    viewRail,
    viewSaveTimer,
  };
}
