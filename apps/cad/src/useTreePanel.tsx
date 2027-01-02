// The tree, assembly and sketch chrome: the sketch controls and sketch bar, the tree and outliner elements,
// the Assembly panel host, the ordered motion attachment and the face-selection helpers for the tree.
// Extracted from main.tsx.
import { analyseInWorker } from './mech/stress/analyse';
import { readSetup } from './mech/store';
import { useRef, useMemo } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { WarningEntry } from './featureWarnings';
import type { Appearance } from '@kit/viewport';
import type { EditOp } from '@ck/session';
import { limitOps } from './motion/limits';
import type { FieldSpec, FreeItem, Suggestion, SketchDraft } from '@kit/sketch';
import type { Hidden } from './look';
import type { InspectProps, SectionState } from './inspect/InspectPanel';
import type { RevealRequest } from './useRevealInTree';
import type { FeatureRow, TreeDrop } from '@kit/ui';
import type { SketchPrefs } from './sketchPrefs';
import type { SketchSolverStatus } from '@ck/part-model';
import type { PlaneId } from './planeNames';
import type { TreeActions } from './treeCommands';
import type { MenuItem } from './menuModel';
import type { Workspace } from '@kit/store';
import { isPlaneId } from './planeNames';
import { PartDoc } from '@ck/part-model';
import { PanelBoundary, FeatureTree } from '@kit/ui';
import { navHidden, railMode, restoreHandles, undoRedoVisible } from './chromeModel';
import { warningTips } from './featureWarnings';
import { bodiesOfFeature } from './folderExport';
import { scopeOf } from './variables';
import { valueOf } from '@kit/ui';
import { treeMeshRows } from './meshes/meshTree';
import { UNDERLAY_ROW, treeUnderlayRows } from './underlayTree';
import { underlayById, underlaysOf, type StdUnderlayPlane } from './underlay';
import type { UnderlayActions } from './useUnderlay';
import { faceExtent } from './threadData';
import { SketchFreedomList } from './SketchFreedom';
import { constraintsStartFolded } from './dofPopover';
import { readPluginJoints } from './pluginMotion';
import { sketchChrome } from './toolbarModel';
import { escapeCancelsSketch } from './sketchPrefs';
import { SketchBar, SketchControls } from './SketchBar';
import { SketchConstraintList } from './SketchConstraintList';
import { t } from './i18n';
import { refRows, treeKnurlRows } from './treeModel';
import { motionDocKey } from './motion/docKey';
import { AssemblyPanel, type AsmHost, type Section as AsmSection } from './assembly/AssemblyPanel';
import { layout, narrowTablet } from './layoutMode';
import { mbdInWorker } from './motion/mbdRunner';
import { componentOfName, insertIds, isExploded } from './assembly/model';
import { faceOwner } from './treeActions';
import { HoverScope } from './appChrome';
import { liveNote } from './livePull/PullUi';
import { app, askMotionKernel, asmState, bodyRowsFor, controller, hlNames, stressState, base, mechState, pressState, motionState, platform, pluginJointValues, shownBody, store, timed } from './appContext';
import type { useWizards } from './useWizards';

export type TreePanelLate = Pick<ReturnType<typeof useWizards>, 'openPlugins' | 'toggleMeshShown' | 'openMesh' | 'openKnurlEdit'>;

export interface TreePanelDeps {
  allWarnEntries: WarningEntry[];
  appearance: Appearance;
  asmSection: AsmSection;
  cancelAskedRef: { current: number };
  cancelSketch: (fromKey?: boolean) => Promise<void>;
  conRows: ({ blame?: "conflict" | "redundant" | undefined; expr?: string | undefined; value?: number | undefined; id: string; type: string; refs: string[]; } | { id: string; type: string; refs: string[]; driven: boolean; })[];
  confirmSketch: () => Promise<string | null>;
  constructionMode: boolean;
  defining: boolean;
  deleteConstraint: (id: string) => void;
  doc: PartDoc | null;
  edit: (ops: EditOp[]) => Promise<void>;
  editComponent: (id: string) => void;
  entityOut: { fields: FieldSpec[]; x: number; y: number; } | null;
  finishAnd: (kind: "extrude" | "revolve") => Promise<void>;
  freeState: { items: FreeItem[]; suggestions: Suggestion[]; } | null;
  fullyDefineNow: () => Promise<void>;
  hid: Hidden;
  holeSketchRef: { current: boolean };
  holeWalls: string[];
  hotConstraint: string | null;
  hoverConstraint: (id: string | null) => void;
  hoverRowOf: (faceHover: string | null) => string | null;
  importDxf: () => Promise<void>;
  importSvg: () => Promise<void>;
  inspect: { props: InspectProps; toggleMeasure: (on?: boolean) => void; measuring: boolean; runMass: () => Promise<void>; runInterference: () => Promise<void>; runIntersection: () => Promise<void>; toggleSection: () => void; cutPlane: (plane: SectionState["plane"], faceId?: string) => void; sectionOff: () => void; section: SectionState; sectionRange: [number, number] | null; setSection: (patch: Partial<SectionState>) => void; sectionOn: boolean; copy: (text: string) => void; copyMeasure: () => void | null; };
  lookChip: boolean;
  lookNormal: () => void;
  markMode: "always" | "hover" | "off";
  multiSelRef: { current: string[] };
  openMaterial: () => void;
  redraw: Dispatch<StateUpdater<number>>;
  refMenuRef: { current: (id: string) => { items: { id: string; label: string; enabled: boolean; }[]; run(id: string): void; } | null };
  refSel: string | null;
  reportOpen: boolean;
  resetActiveTool: () => void;
  rev: { reveal: RevealRequest | null; show: (name?: string) => void; canShow: (name?: string) => boolean; };
  revealLeft: () => void;
  rows: FeatureRow[];
  runSuggestion: (sg: Suggestion) => void;
  selConstraint: string | null;
  selEntityRef: { current: { kind: "entity" | "point"; id: string; x: number; y: number; } | null };
  selectBodiesRef: { current: (id: string) => void };
  selectEntity: (id: string | null, x: number, y: number, focus?: boolean) => void;
  selectGroupFacesRef: { current: (ids: string[]) => void };
  selectedEntityIds: () => string[];
  selectedId: string | null;
  setAsmSection: Dispatch<StateUpdater<AsmSection>>;
  setConstructionMode: Dispatch<StateUpdater<boolean>>;
  setFolderHover: Dispatch<StateUpdater<string[] | null>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  setMultiSelection: (ids: string[]) => void;
  setRefHover: Dispatch<StateUpdater<string | null>>;
  setRefSel: Dispatch<StateUpdater<string | null>>;
  setReportOpen: Dispatch<StateUpdater<boolean>>;
  setSelConstraint: Dispatch<StateUpdater<string | null>>;
  setSelectedId: Dispatch<StateUpdater<string | null>>;
  setTab: Dispatch<StateUpdater<string>>;
  setTreeHover: Dispatch<StateUpdater<string | null>>;
  showFree: boolean;
  showWarning: (id: string) => void;
  sketchDraftNow: SketchDraft | null;
  sketchHint: string | null;
  sketchPlaneLabel: string;
  sketchPrefs: SketchPrefs;
  sketchToolId: string | null;
  sketching: { id: string; name: string; plane?: string; } | null;
  stNow: SketchSolverStatus | null;
  startDimEdit: (constraintId: string) => void;
  startEditing: (id: string) => void;
  startNewSketch: (plane: PlaneId | { kind: "face" | "feature"; id: string; }, after?: () => Promise<void>, planar?: boolean) => void;
  ti: { actions: TreeActions; selected: string[]; treeProps: { selectedIds: string[]; dependents: string[]; onSelect: (id: string, mods?: { ctrl: boolean; shift: boolean; }) => void; renaming: string | null; onRenamingChange: Dispatch<StateUpdater<string | null>>; onRename: (id: string, name: string) => undefined; onRenameFolder: (name: string, to: string) => undefined; onDropOn: (drag: TreeDrop, target: TreeDrop) => undefined; onContextMenu: (target: TreeDrop, x: number, y: number, acts?: { rollbackHere?(): void; collapseAllFolders(): void; }) => void; onRefContextMenu: (id: string, x: number, y: number) => void; onRenamePart: (name: string) => void; rollback: number | null; onRollback: (count: number | null) => Promise<void>; onRemove: (id: string) => undefined; onToggleSuppress: (id: string) => undefined; onToggleFolder: (ids: string[], name: string) => undefined; }; menu: { x: number; y: number; items: MenuItem[]; } | null; runMenu: (id: string) => void; closeMenu: () => void; topRename: { active: boolean; begin: () => void; end: () => void; commit: (name: string) => void; }; onBodyDouble: (face: string) => void; };
  toggleDriven: (id: string, driven: boolean) => void;
  toggleFree: () => void;
  toggleHideFeature: (id: string) => void;
  toggleSelectedConstruction: () => void;
  toggleShowConstraints: () => void;
  toolEntitiesRef: { current: string[] };
  underlayActions: UnderlayActions;
  underlayTile: () => void;
  updatePrefs: (patch: Partial<SketchPrefs>) => void;
  ws: Workspace;
  late: Partial<TreePanelLate>;
}

export function useTreePanel(deps: TreePanelDeps) {
  const { allWarnEntries, appearance, asmSection, cancelAskedRef, cancelSketch, conRows, confirmSketch, constructionMode, defining, deleteConstraint, doc, edit, editComponent, entityOut, finishAnd, freeState, fullyDefineNow, hid, holeSketchRef, holeWalls, hotConstraint, hoverConstraint, hoverRowOf, importDxf, importSvg, inspect, lookChip, lookNormal, markMode, multiSelRef, openMaterial, redraw, refMenuRef, refSel, reportOpen, resetActiveTool, rev, revealLeft, rows, runSuggestion, selConstraint, selEntityRef, selectBodiesRef, selectEntity, selectGroupFacesRef, selectedEntityIds, selectedId, setAsmSection, setConstructionMode, setFolderHover, setLeftTab, setMultiSelection, setRefHover, setRefSel, setReportOpen, setSelConstraint, setSelectedId, setTab, setTreeHover, showFree, showWarning, sketchDraftNow, sketchHint, sketchPlaneLabel, sketchPrefs, sketchToolId, sketching, stNow, startDimEdit, startEditing, startNewSketch, ti, toggleDriven, toggleFree, toggleHideFeature, toggleSelectedConstruction, toggleShowConstraints, toolEntitiesRef, underlayActions, underlayTile, updatePrefs, ws, late } = deps;
  const pressShape = useMemo(() => JSON.stringify(doc?.features ?? []), [doc]);   // not every render: an assembly's features are large
  // Wizard actions the shell wires once the wizard hook has run (it is called after this hook); read late so every render sees them.
  const openPlugins = (...args: Parameters<TreePanelLate['openPlugins']>): ReturnType<TreePanelLate['openPlugins']> => late.openPlugins!(...args);
  const toggleMeshShown = (...args: Parameters<TreePanelLate['toggleMeshShown']>): ReturnType<TreePanelLate['toggleMeshShown']> => late.toggleMeshShown!(...args);
  const openMesh = (...args: Parameters<TreePanelLate['openMesh']>): ReturnType<TreePanelLate['openMesh']> => late.openMesh!(...args);
  const openKnurlEdit = (...args: Parameters<TreePanelLate['openKnurlEdit']>): ReturnType<TreePanelLate['openKnurlEdit']> => late.openKnurlEdit!(...args);

  const sketchControls: SketchControls | null = sketching ? {
    name: sketching.name, plane: sketching.plane ?? sketchPlaneLabel,
    onOk: () => void confirmSketch(),
    ...(holeSketchRef.current ? {} : { onExtrude: () => void finishAnd('extrude'), onRevolve: () => void finishAnd('revolve') }),
    onCancel: () => {
      // the red X throws the whole sketch away and Ctrl+Z cannot bring it back: with shapes in it, the first click asks and a second one within 5 s discards
      const now = Date.now();
      if (!escapeCancelsSketch(controller.sketchDraft()) && now - cancelAskedRef.current > 5000) { cancelAskedRef.current = now; store.notify(t('app.sketch.cancelAsk'), 'warn', undefined, { ttl: 5000 }); return; }
      cancelAskedRef.current = 0; for (const n of store.notices.value) if (n.text === t('app.sketch.cancelAsk')) store.alerts.dismiss(n.id);   // the question is answered: its warning goes
      void cancelSketch();
    },
    onImportDxf: () => void importDxf(), onImportSvg: () => void importSvg(), onUnderlay: underlayTile,
    onPlugins: () => openPlugins(),
    construction: constructionMode, onConstruction: () => setConstructionMode(!constructionMode),
    ...((entityOut && selEntityRef.current?.kind === 'entity' || multiSelRef.current.length > 1) && !sketchToolId ? { onToggleSelected: toggleSelectedConstruction } : {}),
    tool: sketchToolId, onLookNormal: lookNormal, lookChip, hint: sketchHint,
    status: stNow, empty: (sketchDraftNow?.entities.length ?? 0) === 0, busy: defining, prefs: sketchPrefs,
    onPrefs: updatePrefs,
    onFullyDefine: () => void fullyDefineNow(),
    showFree, onShowFree: toggleFree, showConstraints: markMode === 'always', onShowConstraints: toggleShowConstraints,
    onReport: () => setReportOpen((v) => !v), reportOpen,
    // the count stays up while a tool (Mirror, the patterns) holds the shapes it took from the selection; Clear then starts the tool over
    selected: selectedEntityIds().length > 1 ? selectedEntityIds().length : sketchToolId && toolEntitiesRef.current.length > 1 ? toolEntitiesRef.current.length : 0,
    onClearSelection: () => { if (sketchToolId && toolEntitiesRef.current.length && !selectedEntityIds().length) { toolEntitiesRef.current = []; resetActiveTool(); } else setMultiSelection([]); },
    list: <><SketchFreedomList items={showFree ? freeState?.items ?? null : null} suggestions={freeState?.suggestions ?? []} busy={defining} onRun={runSuggestion} onAnalyse={toggleFree} onSelectAll={setMultiSelection} /><SketchConstraintList collapsed={constraintsStartFolded(showFree ? freeState?.items?.length ?? 0 : 0)} rows={conRows} status={stNow} hot={hotConstraint} selected={selConstraint} onSelect={(id) => { selectEntity(null, 0, 0); setSelConstraint(id); }} onHover={hoverConstraint} onDelete={deleteConstraint} onEdit={startDimEdit} onToggleDriven={toggleDriven} /></>,
  } : null;
  const chrome = sketchChrome(ws, !!sketching);
  // the side panel and the tool column are drawn from rules over the workspace on every render (chromeModel.ts); nothing here is stored
  const sideHidden = navHidden(ws);
  const railKind = chrome.leftColumn === 'none' ? 'none' : railMode(ws, layout.value);
  // the editor card sits 12 px from the side panel (the same gap as everywhere else); a tool column or undo card between them is measured by its width
  const colEmpty = (railKind === 'none' || railKind === 'hidden') && !undoRedoVisible(layout.value);
  const editorCardLeft = ws.leftPanel === 'floating' && !ws.leftCollapsed ? ws.floatWidth + (colEmpty ? 24 : 82) : ws.leftCollapsed ? (colEmpty ? 12 : 60) : 12;
  const selIcons = ws.toolLabels === 'icons' || narrowTablet.value;
  const showToolsHandle = restoreHandles(ws, layout.value).includes('show-tools');
  // the floating pill is the fallback for ribbon off; with the ribbon on the Sketch tab carries every control and nothing covers the canvas
  const sketchBar = sketchControls && chrome.bar ? <SketchBar {...sketchControls} /> : null;
  /** A folder's button: pick every face the folder's features made. */
  const selectGroupFaces = (ids: string[]) => {
    const set = new Set(ids);
    const names = controller.pickableNames('face').filter((n) => { const o = faceOwner(n); return !!o && set.has(o); });
    if (!names.length) {
      // a surface feature (sweep, blend, extrude ...) makes sheets, which are not in the solid's face list: pick its surface bodies instead of saying there is nothing
      const keys = ids.flatMap((id) => bodiesOfFeature(id, bodyRowsFor(false)).map((r) => r.key));
      if (keys.length) { store.select(keys); return; }
      store.notify(t('select.group.none'), 'warn'); return;
    }
    store.mode.value = 'face'; app.viewport?.setPickMode('face');
    store.select(names);
  };
  selectGroupFacesRef.current = selectGroupFaces;
  /** A feature's menu item: pick the bodies it made or changed (the ones still in the result; a body it removed is not reported). */
  selectBodiesRef.current = (id) => {
    const keys = bodiesOfFeature(id, bodyRowsFor(false)).map((r) => r.key);
    if (!keys.length) { store.notify(t('select.bodies.none'), 'warn'); return; }
    store.select(keys);
  };
  // the right-click menu of a fixed row: a plane starts a sketch or adds an image on it, an underlay can be edited/hidden/replaced/deleted, the material row opens the material list
  refMenuRef.current = (id) => {
    if (isPlaneId(id)) return {
      items: [
        { id: 'sketch', label: t('app.tree.menu.sketchOnPlane'), enabled: true },
        { id: 'add-image', label: t('ul.addOnPlane'), enabled: true },
      ],
      run: (act) => {
        if (act === 'add-image') void underlayActions.addOnPlane(id as StdUnderlayPlane);   // the plane as the tree has it (xz, yz upright in a Z-up part): the image stands as a sketch there would
        else startNewSketch(id);
      },
    };
    if (id.startsWith(UNDERLAY_ROW)) {
      const uid = id.slice(UNDERLAY_ROW.length);
      const u = underlayById(underlaysOf(controller.document()), uid);
      if (!u) return null;
      return {
        items: [
          { id: 'edit', label: t('ul.menu.edit'), enabled: true },
          { id: 'toggle', label: t(u.visible ? 'ul.menu.hide' : 'ul.menu.show'), enabled: true },
          { id: 'replace', label: t('ul.menu.replace'), enabled: true },
          { id: 'remove', label: t('ul.menu.remove'), enabled: true },
        ],
        run: (act) => {
          if (act === 'edit') underlayActions.open(uid);
          else if (act === 'toggle') underlayActions.toggleShown(uid);
          else if (act === 'replace') void underlayActions.replace(uid);
          else if (act === 'remove') underlayActions.remove(uid);
        },
      };
    }
    if (id === 'material') return { items: [{ id: 'material', label: t('app.tree.menu.editMaterial'), enabled: true }], run: () => openMaterial() };
    return null;
  };
  const tree = (
    <PanelBoundary name="tree" resetKey={doc}>
    <HoverScope>{(hv) => (
    <FeatureTree rows={rows} partName={doc?.name}
      refs={doc ? [...refRows(doc as never, appearance.color), ...treeKnurlRows(doc as never), ...treeMeshRows(doc), ...treeUnderlayRows(doc)] : []}
      selectedRef={refSel} onSelectRef={(id) => { setRefSel(id); if (id) { setSelectedId(null); store.select([]); } }} onHoverRef={setRefHover}
      onToggleRef={(id) => { if (id.startsWith('mesh:')) toggleMeshShown(id.slice(5)); else if (id.startsWith(UNDERLAY_ROW)) underlayActions.toggleShown(id.slice(UNDERLAY_ROW.length)); }}
      onOpenRef={(id) => { if (id === 'material') openMaterial(); else if (id.startsWith('mesh:')) openMesh(id.slice(5)); else if (id.startsWith(UNDERLAY_ROW)) underlayActions.open(id.slice(UNDERLAY_ROW.length)); else if (id.startsWith('knurl:')) openKnurlEdit({ cosmeticIndex: Number(id.slice(6)) }); else if (id === 'front' || id === 'top' || id === 'right') startNewSketch(id); }}
      status={store.featureStatus.value} warnings={warningTips(allWarnEntries)} selectedId={selectedId} onWarning={showWarning}
      hiddenIds={hid.ids} onToggleHide={toggleHideFeature} onHoverFeature={setTreeHover} onHoverFolder={setFolderHover} hoverId={hoverRowOf(hv)} liveNote={liveNote}
      {...ti.treeProps}
      reveal={rev.reveal} onSelectGroup={selectGroupFaces} onSelectFaces={(id) => selectGroupFaces([id])}
      onEdit={startEditing}
      onMove={(id, to) => edit([{ op: 'move', id, to }])} />
    )}</HoverScope>
    </PanelBoundary>
  );
  const showAssembly = (section: AsmSection) => {
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setAsmSection(section); setLeftTab('Outliner'); setTab('Assembly');
  };
  const asmErrors = new Map(store.featureStatus.value.filter((s) => !s.ok).map((s) => [s.id, s.code ?? 'error'] as const));
  const asmDof = new Map(controller.components().map((c) => [c.id, c.dof] as const));
  const asmHost: AsmHost = {
    doc: doc as never, dof: asmDof, components: controller.components(), errors: asmErrors, report: controller.assemblyExtra().report, featureErrors: controller.assemblyExtra().errors, hidden: asmState.hidden.value, explode: asmState.explode.value, selection: store.selection.value,
    hover: setTreeHover,
    faceNames: () => controller.bodyFaces()?.faceIds ?? [],
    edges: () => controller.bodyEdges(),
    bodyFaces: (n) => controller.selModel()?.bodyOfFace(n)?.faces ?? [n],
    select: (names) => { store.mode.value = 'face'; app.viewport?.setPickMode('face'); store.select(names); },
    frame: (names) => app.viewport?.frameNames(names),
    edit: async (ops) => { const r = await timed(() => controller.edit(ops)); redraw((n) => n + 1); return r.ok; },
    preview: async (ops) => { const r = await controller.preview(ops, 0); return { ok: r.ok, hint: r.hint }; },
    cancelPreview: async () => { await controller.cancelPreview(); redraw((n) => n + 1); },
    samples: () => platform.listSamples(),
    readUrl: async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status}`); return r.text(); },
    openFile: (opts) => platform.openFile(opts),
    saveFile: (name, data, mime) => platform.saveFile(name, data, mime),
    partVolume: async (part) => (await controller.partMass(part)).volume,
    notify: (text, level) => store.notify(text, level ?? 'info'),
    toggleHidden: (id) => asmState.toggleHidden(id),
    editPart: editComponent,
    setExplode: (patch) => asmState.setExplode(patch),
    motion: motionState, mech: mechState, stress: stressState,
    // any assembly with mates can be driven; a suspension has its own panel
    press: doc?.features.some((f) => (f as { type: string }).type === 'mate') && !readSetup(controller.docExtraValue('mechanism'))
      ? { store: pressState, names: Object.fromEntries((doc?.features ?? []).map((f) => [f.id, String((f as { name?: string }).name ?? f.id)])) } : undefined,
    pluginJoints: (() => {
      const entries = readPluginJoints((doc as unknown as { pluginRuns?: Record<string, { meta?: Record<string, unknown> }> } | null)?.pluginRuns);
      return entries.length ? {
        entries,
        values: pluginJointValues.value,
        onChange: (id: string, value: number) => { pluginJointValues.value = { ...pluginJointValues.value, [id]: Number.isFinite(value) ? value : 0 }; },
        onReset: () => { pluginJointValues.value = {}; },
      } : undefined;
    })(),
    interference: { data: inspect.props.interference, stale: inspect.props.interferenceStale, busy: inspect.props.interferenceBusy, run: inspect.props.onInterference, setIntended: inspect.props.onIntended },
  };
  mechState.attach({
    docKey: `${(doc as { name?: string } | null)?.name ?? ''}|${doc ? [...insertIds(doc as never)].join() : ''}`, setup: controller.docExtraValue('mechanism'),
    names: Object.fromEntries((doc?.features ?? []).filter((f) => f.type === 'insertPart').map((f) => [f.id, String((f as { name?: string }).name ?? f.id)])),
    run: (q) => controller.mbdRun(q), show: (p) => motionState.set(p),
    save: (m) => { controller.setUndoableExtra('mechanism', m); controller.onExtraChange?.('mechanism'); },
  });
  pressState.attach({
    docKey: `${(doc as { name?: string } | null)?.name ?? ''}|${doc ? [...insertIds(doc as never)].join() : ''}`, shape: pressShape, setup: controller.docExtraValue('mechanism'),
    joints: () => controller.mbdFromMates() as never, run: (q) => controller.mbdRun(q), show: (p) => motionState.set(p), assemble: () => motionState.reset(), exploded: () => isExploded(asmState.explode.value), up: () => app.viewport?.getUpAxis() ?? 'z',
    save: (m) => { controller.setUndoableExtra('mechanism', m); controller.onExtraChange?.('mechanism'); },
  });
  stressState.attach({
    mesh: async () => controller.bodyFaces() as never, componentOf: (f) => componentOfName(f, insertIds(doc as never)) ?? undefined, solveStatics: () => mechState.statics(),
    analyse: (r) => analyseInWorker(r, `${base}fea/tetra_fem.wasm`), show: (m) => app.viewport?.setCagePreview(m),
  });
  motionState.attach({
    documentId: controller.documentId,
    doc: (doc as { name?: string } | null)?.name, docKey: motionDocKey((doc?.features ?? []) as never), kernel: askMotionKernel(), features: (doc?.features ?? []) as never, motion: (doc as { motion?: unknown } | null)?.motion,
    solve: (poses, o) => controller.solvePoses(poses, o), sweep: (req) => controller.sweepDriver(req), components: () => controller.components(),
    upAxis: () => app.viewport?.getUpAxis() ?? 'z',
    dynamics: { mates: (densities) => controller.mbdFromMates(densities) as never, run: (q, signal) => mbdInWorker(q, platform.wasmUrl(), signal) },
    bodyMeshes: () => {
      const m = app.lastBody?.mesh;
      if (!m || !m.positions.length || !m.triFace.length) return {};
      const ins = insertIds(doc as never);
      const faceComp = m.faceIds.map((f) => componentOfName(f, ins));
      const buckets = new Map<string, number[]>();
      for (let t = 0; t < m.triFace.length; t++) {
        const cid = faceComp[m.triFace[t]!] ?? null;
        if (!cid) continue;
        let arr = buckets.get(cid);
        if (!arr) { arr = []; buckets.set(cid, arr); }
        const b = t * 9;
        for (let k = 0; k < 9; k++) arr.push(m.positions[b + k]!);
      }
      const out: Record<string, { positions: Float32Array; indices: Uint32Array }> = {};
      for (const [cid, arr] of buckets) {
        const positions = new Float32Array(arr);
        const n = positions.length / 3;
        const indices = new Uint32Array(n);
        for (let i = 0; i < n; i++) indices[i] = i;
        out[cid] = { positions, indices };
      }
      return out;
    },
    measureFaces: async (names) => {
      if (!names.length) return {};
      try {
        const m = await controller.measure(names.map((id) => ({ kind: 'face', id })));
        const items = m?.items ?? [];
        const out: Record<string, { surface?: string; center?: number[]; axis?: number[]; normal?: number[]; radius?: number }> = {};
        for (let i = 0; i < names.length; i++) {
          const it = items[i];
          if (it) out[names[i]!] = it;
        }
        return out;
      } catch {
        return {};
      }
    },
    nameOf: (id) => String((doc?.features.find((f) => f.id === id) as { name?: string } | undefined)?.name ?? id),
    materialOf: (id) => {
      const f = doc?.features.find((x) => x.id === id) as { part?: { material?: string }; material?: string } | undefined;
      return f?.part?.material ?? f?.material ?? (doc as { material?: string } | null)?.material ?? null;
    },
    docMaterial: (doc as { material?: string } | null)?.material ?? null,
    show: (ids) => { const ins = insertIds(doc as never); const names = (controller.bodyFaces()?.faceIds ?? []).filter((n) => ids.includes(componentOfName(n, ins) ?? '')); store.mode.value = 'face'; app.viewport?.setPickMode('face'); store.select(names); app.viewport?.frameNames(names); },
    clip: {
      // show a pose and draw it now (the clip export reads the canvas right after)
      show: (pose) => { motionState.set(pose); if (app.viewport && app.lastBody) { app.viewport.setHoldView(true); try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); } } },
      capture: () => (app.viewport ? app.viewport.captureFrame() : Promise.resolve(null)),
      supports: (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      recorder: (mime) => {
        const stream = app.viewport?.recordStream(30);
        if (!stream || typeof MediaRecorder === 'undefined') return null;
        const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
        const out = { ondata: null as ((b: Blob) => void) | null, onstop: null as (() => void) | null, start: () => r.start(250), stop: () => r.stop() };
        r.ondataavailable = (ev) => { if (ev.data.size) out.ondata?.(ev.data); };
        r.onstop = () => out.onstop?.();
        return out;
      },
      save: (name, data, mime) => platform.saveFile(name, data, mime),
    },
    resolve: (expr) => valueOf(expr, scopeOf(doc as PartDoc | null)),
    copyToLimits: async (mate, min, max) => {
      const ops = limitOps(doc?.features.find((x) => x.id === mate) as never, min, max);
      if (!ops) return t('motion.limitsFailed');
      const ok = await asmHost.edit(ops);
      if (ok) store.notify(t('motion.limitsAdded'), 'info');
      return ok ? null : t('motion.limitsFailed');
    },
    save: (m, step) => (step ? controller.setUndoableExtra('motion', m) : controller.setDocExtra('motion', m)),
  });
  const outliner = (
    <div class="outliner">
      <AssemblyPanel host={asmHost} section={asmSection} onSection={setAsmSection} />
    </div>
  );
  const holeEntry = holeWalls.length ? (controller.threadsShown() as Array<{ id?: string; face?: string; modeled?: boolean }>).find((x) => x.face === holeWalls[0]) : undefined;
  const holeWallLength = holeWalls.length ? faceExtent(holeWalls[0], controller.bodyEdges(), controller.bodyFaces())?.length ?? null : null;

  return {
    chrome,
    editorCardLeft,
    holeEntry,
    holeWallLength,
    outliner,
    railKind,
    selIcons,
    showAssembly,
    showToolsHandle,
    sideHidden,
    sketchBar,
    sketchControls,
    tree,
  };
}
