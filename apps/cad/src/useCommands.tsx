// The command table and tree wiring built before the feature hooks exist: useTreeInteraction, the
// feature actions, the sheet UI, buildCommands over the whole menu, the drop/keyboard refs and their effects.
// Values owned by later hooks are read from a late-bound object when a handler runs (phase 20 wiring).
import { useEffect, useRef } from 'preact/hooks';
import { BODY } from '@kit/store';
import { tangentChainOn } from './roundChain';
import { type FeatureActions } from './featureCommands';
import { photoPreviewOn, setPhotoPreview } from './render/photoSettings';
import { buildCommands, matchShortcut } from './commands';
import { useTreeInteraction } from './useTreeInteraction';
import { treeKey } from './treeCommands';
import { scrollMassIntoView } from './inspect/InspectPanel';
import { toggledEmbedMode } from './files/viewCache';
import { dropKind, OPEN_ACCEPT, IMPORT_ACCEPT } from './files/names';
import { planDrop } from './files/drop';
import { displayPanel, toggleDisplayPanel } from './displayPanelState';
import { anyHidden } from './look';
import { type CodeMode } from './ScriptPanel';
import { isTextEntry, isUndoOnControl, scriptOwnsKey, viewKeysActive } from './keyGuard';
import { matchCombo } from './keymap';
import { keyOf } from './keymapStore';
import { meshesOf } from './meshes/meshDoc';
import { useSheet } from './sheet/useSheet';
import { pluginCommandId, slotGroup } from './toolbarModel';
import { t } from './i18n';
import { openPie } from './pieState';
import { drawingHistory } from './drawing/history';
import { resetLayout } from './useLayout';
import { isExploded } from './assembly/model';
import { savedViewsNow } from './useSavedViews';
import { rowOfName } from './bodies';
import { analysisStore, feaStore, app, asmState, bodyRowsFor, bodyViewNow, hlNames, continuityStore, controller, faceHistoryStore, netStore, files, lookStore, motionState, platform, shaderStore, SKETCH_LIVE_IDS, store, tabSet } from './appContext';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { SelectionMode } from '@kit/store';
import type { PartDoc } from '@ck/part-model';
import type { ExportKind } from './commands';
import type { NavPrefs } from './navPrefs';
import type { EmbedMode, ViewData } from './files/viewCache';
import type { EditOp } from '@ck/session';
import type { FolderFormat } from './folderExport';
import type { Values, PluginRegistry } from '@kit/plugin';
import type { Hidden } from './look';
import type { InspectProps, SectionState } from './inspect/InspectPanel';
import type { MeshSolidUi } from './meshes/useMeshSolid';
import type { DropKind } from './files/names';
import type { PiePrefs } from './piePrefs';
import type { Section as AsmSection } from './assembly/AssemblyPanel';
import type { ImportKind } from './files/ImportKindDialog';
import type { SampleEntry } from './LibraryDialog';
import type { JSX } from 'preact';
import type { FeatureRow } from '@kit/ui';
import type { useSketchSession } from './useSketchSession';
import type { useWizards } from './useWizards';
import type { usePanels } from './usePanels';
import type { useTreePanel } from './useTreePanel';
import type { useSavedViews } from './useSavedViews';
import type { useSelectionSummary } from './useSelectionSummary';

export type CommandsLate =
  Pick<ReturnType<typeof useSketchSession>, 'startEditing' | 'startRedefinePlane' | 'createFeature' | 'startNewSketch' | 'addExtrude'> &
  Pick<ReturnType<typeof useWizards>, 'holeFacesOfFeature' | 'openFasten' | 'openPropeller' | 'openImpeller' | 'openKnurl' | 'openScrew' | 'openWasher' | 'fastenable' | 'openTeardrop' | 'openHeatSetSeat' | 'openSpring' | 'openCase' | 'openPlugins' | 'onPluginPick' | 'openTray' | 'openFastener' | 'openBearing' | 'openBike' | 'openBikeFrame' | 'openFrame' | 'openSketch3d' | 'openCutList'> &
  Pick<ReturnType<typeof usePanels>, 'showCatalog' | 'catalog' | 'showVariables' | 'showScript'> &
  Pick<ReturnType<typeof useTreePanel>, 'showAssembly'> &
  Pick<ReturnType<typeof useSavedViews>, 'prevViews' | 'goPreviousView' | 'applyView' | 'addCurrentView'> &
  Pick<ReturnType<typeof useSelectionSummary>, 'singleSelectedFace' | 'openFaceHistory'> & {
    rows: FeatureRow[];
  };

export interface CommandsDeps {
  addTab: () => Promise<boolean>;
  addThread: (faces: string[]) => Promise<void>;
  applySelection: (r: { names: string[]; mode: SelectionMode; }) => void;
  beginPlanePick: () => void;
  blankPart: (name: string) => PartDoc;
  bodyDoubleRef: { current: ((face: string) => void) | null };
  boxOn: boolean;
  canExport: (kind: ExportKind) => boolean;
  changeNav: (patch: Partial<NavPrefs>) => void;
  chooseEmbed: (m: EmbedMode) => void;
  closeTab: (id: number) => Promise<void>;
  doSave: (saveAs: boolean) => Promise<void>;
  draft: Record<string, unknown>;
  drawingOpen: boolean;
  dropFiles: (list: File[]) => void;
  edit: (ops: EditOp[]) => Promise<void>;
  editFolderRun: (name: string, ids: string[]) => void;
  editingId: string | null;
  editingIdRef: { current: string | null };
  embedFor: (m: EmbedMode) => boolean;
  embedNow: () => boolean;
  exportAs: (kind: ExportKind) => Promise<void>;
  exportFolder: (name: string, ids: string[], format: FolderFormat) => Promise<void>;
  extractFolder: (name: string, ids: string[]) => Promise<void>;
  folderRun: (name: string) => { plugin: string; generator: string; params: Values; } | undefined;
  guarded: (go: () => void | Promise<void>) => Promise<void>;
  hid: Hidden;
  hideSelected: () => void;
  hideTarget: () => { names: string[]; featureId: string | null; featureType: string | null; surfaceOf: (n: string) => string | null; surfaceIds: string[]; solid: boolean; };
  holeSketchRef: { current: boolean };
  importDxf: () => Promise<void>;
  importSvg: () => Promise<void>;
  inspect: { props: InspectProps; toggleMeasure: (on?: boolean) => void; measuring: boolean; runMass: () => Promise<void>; runInterference: () => Promise<void>; runIntersection: () => Promise<void>; toggleSection: () => void; cutPlane: (plane: SectionState["plane"], faceId?: string) => void; sectionOff: () => void; section: SectionState; sectionRange: [number, number] | null; setSection: (patch: Partial<SectionState>) => void; sectionOn: boolean; copy: (text: string) => void; copyMeasure: () => void | null; };
  lastPressOnCanvas: { current: boolean };
  lastStep: { current: { text: string; name: string; positions: ArrayLike<number>; box: { min: number[]; max: number[]; }; } | null };
  load: (text: string, o?: Parameters<(text: string, o?: { file?: string | null; keep?: boolean; restored?: boolean; keepView?: boolean; quiet?: boolean; preview?: ViewData; }) => Promise<boolean>>[1]) => Promise<boolean>;
  measureRef: { current: boolean };
  meshSolid: MeshSolidUi;
  moveFolder: (name: string, ids: string[]) => void;
  moveFolderDrag: (name: string, ids: string[]) => Promise<void>;
  navPrefs: NavPrefs;
  openByKind: (name: string, read: () => Promise<string>, kind: DropKind, bytes?: () => Promise<Uint8Array>, mtl?: () => Promise<string>, buffers?: () => Promise<Record<string, Uint8Array>>) => void;
  openInspect: () => void;
  openSeveral: (list: Array<{ name: string; text(): Promise<string>; bytes(): Promise<Uint8Array> }>) => Promise<void>;
  openPrintPlate: () => Promise<void>;
  openRender: () => Promise<void>;
  partName: string;
  piePrefs: PiePrefs;
  pluginRegistry: PluginRegistry;
  redraw: Dispatch<StateUpdater<number>>;
  refSel: string | null;
  revealLeft: () => void;
  rotateSkp: () => void;
  scriptTabRef: { current: boolean };
  seedBufRef: { current: string };
  selectedFace: () => string | null;
  selectedId: string | null;
  setAsmSection: Dispatch<StateUpdater<AsmSection>>;
  setCodeMode: Dispatch<StateUpdater<CodeMode>>;
  setExportOpen: Dispatch<StateUpdater<boolean>>;
  setHubOpen: Dispatch<StateUpdater<boolean>>;
  setKindDlg: Dispatch<StateUpdater<{ kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean; } | null>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  setMode: (m: SelectionMode) => void;
  setPalette: Dispatch<StateUpdater<boolean>>;
  setRecogOpen: Dispatch<StateUpdater<boolean>>;
  setRecoverOpen: Dispatch<StateUpdater<boolean>>;
  setRefSel: Dispatch<StateUpdater<string | null>>;
  setSamples: Dispatch<StateUpdater<SampleEntry[] | null>>;
  setSelectedId: Dispatch<StateUpdater<string | null>>;
  setSettings: Dispatch<StateUpdater<boolean>>;
  setShortcutSheet: Dispatch<StateUpdater<boolean>>;
  setTab: Dispatch<StateUpdater<string>>;
  sketchCancelRef: { current: ((fromKey?: boolean) => void) | null };
  sketchConfirmRef: { current: (() => void) | null };
  sketchFromDxf: () => Promise<void>;
  sketchFromSvg: () => Promise<void>;
  sketchHere: () => void;
  sketchHereTip: () => string | undefined;
  sketchKeyRef: { current: ((e: KeyboardEvent) => boolean) | null };
  sketchRedoRef: { current: (() => void) | null };
  sketchUndoRef: { current: (() => void) | null };
  sketchingRef: { current: boolean };
  skpShown: { current: { bytes: Uint8Array; file: string; hidden: boolean; meshId?: string; } | null };
  switchTab: (id: number) => Promise<void>;
  toggleBox: () => void;
  toggleDrawer: () => void;
  toggleHideFeature: (id: string) => void;
  toggleLeftPanel: () => void;
  toggleProjection: () => void;
  treeKeyRef: { current: (e: KeyboardEvent, onCanvas: boolean) => boolean };
  triRef: { current: { on: boolean; attached: boolean; toggle: () => void; canToggle: () => boolean; menuEl: JSX.Element | null; dialogEl: JSX.Element | null; statusEl: JSX.Element | null; openSnap: () => void; } | null };
  late: Partial<CommandsLate>;
}

export function useCommands(deps: CommandsDeps) {
  const { addTab, addThread, applySelection, beginPlanePick, blankPart, bodyDoubleRef, boxOn, canExport, changeNav, chooseEmbed, closeTab, doSave, draft, drawingOpen, dropFiles, edit, editFolderRun, editingId, editingIdRef, embedFor, embedNow, exportAs, exportFolder, extractFolder, folderRun, guarded, hid, hideSelected, hideTarget, holeSketchRef, importDxf, importSvg, inspect, lastPressOnCanvas, lastStep, load, measureRef, meshSolid, moveFolder, moveFolderDrag, navPrefs, openByKind, openInspect, openSeveral, openPrintPlate, openRender, partName, piePrefs, pluginRegistry, redraw, refSel, revealLeft, rotateSkp, scriptTabRef, seedBufRef, selectedFace, selectedId, setAsmSection, setCodeMode, setExportOpen, setHubOpen, setKindDlg, setLeftTab, setMode, setPalette, setRecogOpen, setRecoverOpen, setRefSel, setSamples, setSelectedId, setSettings, setShortcutSheet, setTab, sketchCancelRef, sketchConfirmRef, sketchFromDxf, sketchFromSvg, sketchHere, sketchHereTip, sketchKeyRef, sketchRedoRef, sketchUndoRef, sketchingRef, skpShown, switchTab, toggleBox, toggleDrawer, toggleHideFeature, toggleLeftPanel, toggleProjection, treeKeyRef, triRef, late } = deps;
  // The owning hooks run after this one; each wrapper reads `late` at call time (from a handler, never during render).
  const startEditing = (...args: Parameters<CommandsLate['startEditing']>): ReturnType<CommandsLate['startEditing']> => late.startEditing!(...args);
  const startRedefinePlane = (...args: Parameters<CommandsLate['startRedefinePlane']>): ReturnType<CommandsLate['startRedefinePlane']> => late.startRedefinePlane!(...args);
  const createFeature = (...args: Parameters<CommandsLate['createFeature']>): ReturnType<CommandsLate['createFeature']> => late.createFeature!(...args);
  const startNewSketch = (...args: Parameters<CommandsLate['startNewSketch']>): ReturnType<CommandsLate['startNewSketch']> => late.startNewSketch!(...args);
  const addExtrude = (...args: Parameters<CommandsLate['addExtrude']>): ReturnType<CommandsLate['addExtrude']> => late.addExtrude!(...args);
  const holeFacesOfFeature = (...args: Parameters<CommandsLate['holeFacesOfFeature']>): ReturnType<CommandsLate['holeFacesOfFeature']> => late.holeFacesOfFeature!(...args);
  const openFasten = (...args: Parameters<CommandsLate['openFasten']>): ReturnType<CommandsLate['openFasten']> => late.openFasten!(...args);
  const openPropeller = (...args: Parameters<CommandsLate['openPropeller']>): ReturnType<CommandsLate['openPropeller']> => late.openPropeller!(...args);
  const openImpeller = (...args: Parameters<CommandsLate['openImpeller']>): ReturnType<CommandsLate['openImpeller']> => late.openImpeller!(...args);
  const openKnurl = (...args: Parameters<CommandsLate['openKnurl']>): ReturnType<CommandsLate['openKnurl']> => late.openKnurl!(...args);
  const openScrew = (...args: Parameters<CommandsLate['openScrew']>): ReturnType<CommandsLate['openScrew']> => late.openScrew!(...args);
  const openWasher = (...args: Parameters<CommandsLate['openWasher']>): ReturnType<CommandsLate['openWasher']> => late.openWasher!(...args);
  const fastenable = (...args: Parameters<CommandsLate['fastenable']>): ReturnType<CommandsLate['fastenable']> => late.fastenable!(...args);
  const openTeardrop = (...args: Parameters<CommandsLate['openTeardrop']>): ReturnType<CommandsLate['openTeardrop']> => late.openTeardrop!(...args);
  const openHeatSetSeat = (...args: Parameters<CommandsLate['openHeatSetSeat']>): ReturnType<CommandsLate['openHeatSetSeat']> => late.openHeatSetSeat!(...args);
  const openSpring = (...args: Parameters<CommandsLate['openSpring']>): ReturnType<CommandsLate['openSpring']> => late.openSpring!(...args);
  const openCase = (...args: Parameters<CommandsLate['openCase']>): ReturnType<CommandsLate['openCase']> => late.openCase!(...args);
  const openPlugins = (...args: Parameters<CommandsLate['openPlugins']>): ReturnType<CommandsLate['openPlugins']> => late.openPlugins!(...args);
  const onPluginPick = (...args: Parameters<CommandsLate['onPluginPick']>): ReturnType<CommandsLate['onPluginPick']> => late.onPluginPick!(...args);
  const openTray = (...args: Parameters<CommandsLate['openTray']>): ReturnType<CommandsLate['openTray']> => late.openTray!(...args);
  const openFastener = (...args: Parameters<CommandsLate['openFastener']>): ReturnType<CommandsLate['openFastener']> => late.openFastener!(...args);
  const openBearing = (...args: Parameters<CommandsLate['openBearing']>): ReturnType<CommandsLate['openBearing']> => late.openBearing!(...args);
  const openBike = (...args: Parameters<CommandsLate['openBike']>): ReturnType<CommandsLate['openBike']> => late.openBike!(...args);
  const openBikeFrame = (...args: Parameters<CommandsLate['openBikeFrame']>): ReturnType<CommandsLate['openBikeFrame']> => late.openBikeFrame!(...args);
  const openFrame = (...args: Parameters<CommandsLate['openFrame']>): ReturnType<CommandsLate['openFrame']> => late.openFrame!(...args);
  const openSketch3d = (...args: Parameters<CommandsLate['openSketch3d']>): ReturnType<CommandsLate['openSketch3d']> => late.openSketch3d!(...args);
  const openCutList = (...args: Parameters<CommandsLate['openCutList']>): ReturnType<CommandsLate['openCutList']> => late.openCutList!(...args);
  const showCatalog = (...args: Parameters<CommandsLate['showCatalog']>): ReturnType<CommandsLate['showCatalog']> => late.showCatalog!(...args);
  const showVariables = (...args: Parameters<CommandsLate['showVariables']>): ReturnType<CommandsLate['showVariables']> => late.showVariables!(...args);
  const showScript = (...args: Parameters<CommandsLate['showScript']>): ReturnType<CommandsLate['showScript']> => late.showScript!(...args);
  const showAssembly = (...args: Parameters<CommandsLate['showAssembly']>): ReturnType<CommandsLate['showAssembly']> => late.showAssembly!(...args);
  const goPreviousView = (...args: Parameters<CommandsLate['goPreviousView']>): ReturnType<CommandsLate['goPreviousView']> => late.goPreviousView!(...args);
  const applyView = (...args: Parameters<CommandsLate['applyView']>): ReturnType<CommandsLate['applyView']> => late.applyView!(...args);
  const addCurrentView = (...args: Parameters<CommandsLate['addCurrentView']>): ReturnType<CommandsLate['addCurrentView']> => late.addCurrentView!(...args);
  const singleSelectedFace = (...args: Parameters<CommandsLate['singleSelectedFace']>): ReturnType<CommandsLate['singleSelectedFace']> => late.singleSelectedFace!(...args);
  const openFaceHistory = (...args: Parameters<CommandsLate['openFaceHistory']>): ReturnType<CommandsLate['openFaceHistory']> => late.openFaceHistory!(...args);

  // filled where the tree is built (the row menu runs after that)
  const selectGroupFacesRef = useRef<(ids: string[]) => void>(() => {});
  const selectBodiesRef = useRef<(id: string) => void>(() => {});
  const refMenuRef = useRef<(id: string) => { items: { id: string; label: string; enabled: boolean }[]; run(id: string): void } | null>(() => null);
  const ti = useTreeInteraction({ controller, store, viewport: () => app.viewport, selectedId, setSelectedId, setRefSel, redraw: () => redraw((n) => n + 1), edit, startEditing: (id) => startEditing(id), rows: () => late.rows!, isHidden: (id) => hid.ids.includes(id), toggleHide: (id) => toggleHideFeature(id), selectFaces: (id) => selectGroupFacesRef.current([id]), selectBodies: (id) => selectBodiesRef.current(id), canFastenHole: (id) => holeFacesOfFeature(id).length > 0, fastenHole: (id) => openFasten(holeFacesOfFeature(id)), refMenu: (id) => refMenuRef.current(id), exportFolder: (name, ids, format) => void exportFolder(name, ids, format), extractFolder: (name, ids) => void extractFolder(name, ids), moveFolder: (name, ids) => moveFolder(name, ids), moveFolderDrag: (name, ids) => void moveFolderDrag(name, ids), hasFolderRun: (name) => !!folderRun(name), editFolderRun: (name, ids) => editFolderRun(name, ids), redefinePlane: (id) => startRedefinePlane(id) });
  bodyDoubleRef.current = ti.onBodyDouble;
  treeKeyRef.current = (e, onCanvas) => treeKey(e, ti.actions, onCanvas);
  const featureActions: FeatureActions = {
    context: () => ({ doc: controller.document(), selection: store.selection.value, mode: store.mode.value, box: controller.bodyBox(), edges: controller.bodyEdges(), selectedId, selectedIds: ti.actions.selected(), sketchFrame: (id: string) => controller.sketchFrameOf(id), refPlane: refSel, editing: editingId ? ((controller.document()?.features.find((f) => f.id === editingId) as { type?: string } | undefined)?.type ?? null) : null, tangentChain: tangentChainOn(), bodyRows: () => bodyRowsFor(false) }),
    create: (ops) => void createFeature(ops),
    holeOnFace: (face) => { holeSketchRef.current = true; startNewSketch({ kind: 'face', id: face }); },
    holePickFace: () => { if (sketchingRef.current || editingIdRef.current) return; beginPlanePick(); holeSketchRef.current = true; },   // the pick bar says "hole"; the picked face starts the hole sketch
    holeFlip: (sketchId) => controller.extrudeFlip(sketchId, 'cut'),
    addThread: (faces) => void addThread(faces),
    select: (names) => store.select(names),
    selectEdges: (keys) => { setMode('edge'); store.select(keys); },
    notify: (text, level) => store.notify(text, level),
  };
  const revealRef = useRef<{ canShow(): boolean; show(): void }>({ canShow: () => false, show: () => {} });   // filled by useRevealInTree below (the commands are built before the tree late.rows! exist)
  const sheetUi = useSheet({
    controller, doc: controller.document(), editingId, draft, context: featureActions.context,
    create: (ops) => void createFeature(ops), startEditing: (id) => startEditing(id), redraw: () => redraw((n) => n + 1),
    notify: (text, level) => store.notify(text, level), save: (name, data, mime) => platform.saveFile(name, data, mime),
    selectFaces: (faces) => { store.mode.value = 'face'; store.select(faces); },
  });
  const commands = buildCommands({
    pie: { isOn: () => piePrefs.enabled, open: openPie },
    catalog: () => showCatalog(),
    shapes: { can: () => !!controller.document(), arm: (id) => late.catalog!.arm(id) },
    variables: () => showVariables(),
    script: () => showScript(),
    propeller: () => openPropeller(),
    impeller: () => openImpeller(),
    knurl: () => openKnurl(),
    screw: () => openScrew(),
    washer: () => openWasher(),
    fastenHole: { can: () => fastenable().length > 0, open: () => openFasten(fastenable()) },
    teardropHole: { can: () => fastenable().length > 0, open: () => openTeardrop(fastenable()) },
    heatSetSeat: { can: () => fastenable().length > 0, open: () => openHeatSetSeat(fastenable()) },
    spring: () => openSpring(),
    caseBox: () => openCase(),
    plugins: () => openPlugins(),
    communityHub: () => setHubOpen(true),
    pluginGenerators: pluginRegistry.generators().filter((g) => !g.plugin.builtin).map((g) => ({ id: pluginCommandId(g.plugin.manifest.id, g.decl.id), label: g.decl.title, ...(g.decl.description ? { tip: g.decl.description } : {}), group: slotGroup(g.decl.slots), run: () => { openPlugins(); onPluginPick(g.plugin.manifest.id, g.decl.id); } })),
    tray: () => openTray(),
    nut: () => openFastener('nut'),
    standoff: () => openFastener('standoff'),
    insert: () => openFastener('insert'),
    bearing: () => openBearing(),
    bikeGears: () => openBike(),
    bikeFrame: () => openBikeFrame(),
    frame: () => openFrame(null),
    sketch3d: () => openSketch3d(null),
    cutList: () => void openCutList(),
    open: async () => {
      const picked = await platform.openFiles({ accept: OPEN_ACCEPT });
      if (picked.length === 1) { const f = picked[0]; openByKind(f.name, async () => f.text, dropKind(f.name), async () => f.bytes ?? new Uint8Array()); }
      else if ((planDrop(picked.map((f) => f.name)) as { kind?: string }).kind === 'sldasm') { const plan = planDrop(picked.map((f) => f.name)) as unknown as { name: string; bins?: string[] }; openByKind(plan.name, async () => '', 'sldasm', async () => picked.find((f) => f.name === plan.name)?.bytes ?? new Uint8Array(), undefined, async () => Object.fromEntries(picked.filter((f) => plan.bins?.includes(f.name)).map((f) => [f.name, f.bytes ?? new Uint8Array()] as const))); }
      else if (planDrop(picked.map((f) => f.name)).action === 'many') await openSeveral(picked.map((f) => ({ name: f.name, text: async () => f.text, bytes: async () => f.bytes ?? new Uint8Array() })));
      else if (picked.length) store.notify(t('files.drop.one'), 'warn');
    },
    save: () => doSave(false),
    files: {
      saveAs: () => void doSave(true),
      embedOn: () => embedNow(),
      toggleEmbed: () => chooseEmbed(toggledEmbedMode(embedNow(), embedFor('auto'))),
      recover: () => setRecoverOpen(true),
      rotateSkp: () => rotateSkp(),
      recogniseFeatures: () => { if (lastStep.current) setRecogOpen(true); else store.notify(t('recog.none'), 'warn'); },
      hasStep: () => !!lastStep.current,
      meshToSolid: () => void meshSolid.start(app.meshOpen),
      hasSkp: () => !!skpShown.current && (skpShown.current.meshId ? meshesOf(controller.document()).some((m) => m.id === skpShown.current!.meshId) : !!controller.importedLook()),
      importSkpHidden: () => void (async () => { const f = await platform.openFile({ accept: ['.skp'] }); if (f && dropKind(f.name) === 'skp') setKindDlg({ kind: 'skp', name: f.name, bytes: f.bytes ?? new Uint8Array(), hidden: true }); })(),
      importStep: () => void (async () => { const f = await platform.openFile({ accept: IMPORT_ACCEPT }); if (f) openByKind(f.name, async () => f.text, ['step', 'stl', 'obj', 'glb', '3mf', 'sldprt', 'f3d', 'ipt', 'skp'].includes(dropKind(f.name)) ? dropKind(f.name) : 'unknown', async () => f.bytes ?? new TextEncoder().encode(f.text)); })(),
    },
    samples: async () => setSamples(await platform.listSamples()),
    undo: async () => { if (drawingOpen && drawingHistory.current) { drawingHistory.current.undo(); redraw((n) => n + 1); return; } await controller.undo(); redraw((n) => n + 1); },
    redo: async () => { if (drawingOpen && drawingHistory.current) { drawingHistory.current.redo(); redraw((n) => n + 1); return; } await controller.redo(); redraw((n) => n + 1); },
    palette: () => setPalette(true),
    shortcuts: () => setShortcutSheet(true),
    toggleDrawer,
    resetLayout: () => resetLayout(store),
    sketchHere,
    sketchHereTip,
    sketchPickPlane: beginPlanePick,
    toggleProjection,
    toggleUpAxis: () => changeNav({ upAxis: navPrefs.upAxis === 'y' ? 'z' : 'y' }),
    toggleLeftPanel,
    settings: () => setSettings(true),
    hasDocument: () => controller.document() !== null,
    canUndo: () => (drawingOpen && drawingHistory.current ? drawingHistory.current.canUndo() : controller.canUndo()), canRedo: () => (drawingOpen && drawingHistory.current ? drawingHistory.current.canRedo() : controller.canRedo()),
    newPart: async () => guarded(async () => { await load(JSON.stringify(blankPart(files.names.next()))); setRefSel(null); }),
    newSketch: (plane) => startNewSketch(plane),
    sketchOnFace: () => { const f = selectedFace(); if (f) startNewSketch({ kind: 'face', id: f }); },
    hasFaceSelection: () => selectedFace() !== null,
    addExtrude: (op, thin) => void addExtrude(op, thin),
    features: featureActions,
    sheet: sheetUi.actions,
    inspect: {
      toggleMeasure: () => inspect.toggleMeasure(), isMeasuring: () => inspect.measuring,
      massProps: () => { openInspect(); void inspect.runMass(); setTimeout(() => scrollMassIntoView(), 120); }, interference: () => { openInspect(); void inspect.runInterference(); }, intersection: () => { openInspect(); void inspect.runIntersection(); },
      toggleSection: inspect.toggleSection, isSectioned: () => inspect.sectionOn, hasSolid: () => controller.bodyBox() !== null,
      hasRefMesh: () => meshesOf(controller.document()).some((m) => m.visible),
    },
    assembly: {
      open: (sec) => showAssembly(sec), hasDocument: () => controller.document() !== null,
      isExploded: () => isExploded(asmState.explode.value), explodeSpread: () => asmState.explode.value.spread, setExplode: (patch) => asmState.setExplode(patch), hasComponents: () => (controller.document()?.features ?? []).some((f) => f.type === 'insertPart'),
    },
    motion: {
      open: () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setAsmSection('motion'); setLeftTab('Outliner'); setTab('Motion'); },
      hasDocument: () => controller.document() !== null,
      hasDrivers: () => (motionState.drivers.value?.length ?? 0) > 0 || (controller.document()?.features ?? []).some((f) => f.type === 'mate'),
      hasStudy: () => motionState.study() !== null && (motionState.drivers.value?.length ?? 0) > 0,
      canKey: () => { const s = motionState.study(); return s !== null && s.source !== 'physics' && (motionState.drivers.value?.length ?? 0) > 0; },
      isPlaying: () => motionState.playing.value,
      isAutoKey: () => motionState.autoKey.value,
      toggleAutoKey: () => motionState.setAutoKey(!motionState.autoKey.value),
      findLimits: () => { const ds = [...(motionState.drivers.value ?? [])]; void (async () => { for (const d of ds) await motionState.findLimits(d.mate); })(); },   // every driver, one after the other (it used to run for the first only)
      newStudy: () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setAsmSection('motion'); setLeftTab('Outliner'); setTab('Motion'); motionState.newStudy(); },   // a new study also shows the sliders: moving one is how you make the motion
      keyAll: () => { for (const d of motionState.drivers.value ?? []) motionState.addKey(d.mate); },
      togglePlay: () => { if (motionState.playing.value) motionState.pause(); else void motionState.play(); },
      exportClip: () => void motionState.exportClip('webm'),
    },
    tree: ti.actions,
    io: { importDxf: () => void importDxf(), sketchFromDxf: () => void sketchFromDxf(), importSvg: () => void importSvg(), sketchFromSvg: () => void sketchFromSvg(), isSketching: () => sketchingRef.current, exportAs: (k) => void exportAs(k), openExportMenu: () => setExportOpen(true), canExport, openPrintPlate: () => void openPrintPlate(), canPrintPlate: () => canExport('3mf'), openRender: () => void openRender() },
    codeEditor: (m: CodeMode) => { setCodeMode(m); if (m !== 'full') showScript(); },
    toggleTurntable: () => { if (app.viewport?.turntableRunning) app.viewport.stopTurntable(); else app.viewport?.turntable({ secondsPerRev: 12 }); },
    setView: (v) => app.viewport?.setView(v),
    fit: () => app.viewport?.fit(),
    setMode: (m) => setMode(m),
    select: {
      model: () => controller.selModel(), selection: () => store.selection.value, mode: () => store.mode.value, hasDocument: () => controller.document() !== null,
      apply: applySelection, clear: () => store.select([]), setMode: (m) => setMode(m), box: { isOn: () => boxOn, toggle: toggleBox },
      notify: (text, level) => store.notify(text, level ?? 'info'),
      revealInTree: { can: () => revealRef.current.canShow(), run: () => revealRef.current.show() },
    },
    selectBody: () => { store.mode.value = 'face'; app.viewport?.setPickMode('face'); store.select([BODY]); },
    isolate: {
      on: () => !!app.isolateKeep,
      can: () => !!app.isolateKeep || store.selection.value.length > 0,
      run: () => {
        if (app.isolateKeep) app.isolateKeep = null;
        else {
          const rows = bodyRowsFor(true, { committed: true });
          const keys = [...new Set(store.selection.value.map((n) => rowOfName(rows, n)?.key).filter((k): k is string => !!k))];
          if (!keys.length) { store.notify(t('bodies.isolate.none'), 'info'); return; }
          app.isolateKeep = keys;
        }
        app.viewport?.setBodyView(bodyViewNow()); app.viewport?.setHighlight(hlNames()); redraw((n) => n + 1);
      },
    },
    triball: { toggle: () => triRef.current?.toggle(), isOn: () => triRef.current?.on ?? false, canToggle: () => triRef.current?.canToggle() ?? false },
    mode: () => store.mode.value,
    toggleLayer: (l) => store.setDisplay(l, !store.display.value[l]),
    layer: (l) => store.display.value[l],
    analysis: {
      mode: () => analysisStore.opts.value.mode, toggleMode: (m) => analysisStore.toggleMode(m),
      comb: () => analysisStore.opts.value.comb, toggleComb: () => analysisStore.toggleComb(),
      continuity: { on: () => continuityStore.on.value, toggle: () => continuityStore.toggle() },
      net: { on: () => netStore.on.value, toggle: () => { netStore.toggle(); if (netStore.on.value) { store.mode.value = 'face'; app.viewport?.setPickMode('face'); } } },
      stress: { on: () => feaStore.state.value.open, toggle: () => feaStore.toggle() },
      hasBody: () => !!controller.bodyBox(),
    },
    look: {
      style: () => lookStore.look.value.style, setStyle: (style) => lookStore.set({ style }),
      light: () => lookStore.look.value.light, setLight: (light) => lookStore.set({ light }),
      background: () => lookStore.look.value.background, setBackground: (background) => lookStore.set({ background }),
      studioEdges: () => lookStore.look.value.studioEdges ?? 'none', setStudioEdges: (studioEdges) => lookStore.set({ studioEdges }),
      studio: () => lookStore.look.value.studio === true, setStudio: (studio) => lookStore.set({ studio }),
      photoPreview: { on: () => photoPreviewOn.value, toggle: () => { const next = !photoPreviewOn.value; if (next) { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Render'); } setPhotoPreview(next); }, enabled: () => controller.document() !== null },
      hideSelection: hideSelected, canHide: () => hideTarget().names.length > 0 || !!hideTarget().featureId,
      showAll: () => lookStore.showAll(), anyHidden: () => anyHidden(lookStore.hidden.value),
      panel: { open: () => displayPanel.value, toggle: toggleDisplayPanel },
      previous: { can: () => late.prevViews!.current.length > 0, run: () => goPreviousView() },
      views: { count: () => savedViewsNow().length, name: (i) => savedViewsNow()[i]?.name ?? '', apply: (i) => { const v = savedViewsNow()[i]; if (v) applyView(v.id); }, saveCurrent: () => addCurrentView() },
      shader: { body: () => shaderStore.body.value, setBody: (id) => shaderStore.apply(id, lookStore, analysisStore, partName), sky: () => shaderStore.skyId(), toggleSky: (id) => shaderStore.toggleSky(id) },
      faceHistory: { on: () => faceHistoryStore.on.value, toggle: () => faceHistoryStore.toggle(), canOpen: () => !!singleSelectedFace(), open: () => openFaceHistory(singleSelectedFace()) },
    },
  });
  const dropFilesRef = useRef(dropFiles);
  dropFilesRef.current = dropFiles;
  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  // Tabs: Ctrl+Tab / Ctrl+Shift+Tab step through them (also from the Script box); Ctrl+Alt+1..9 jump to one (9 is the last), Ctrl+Alt+T opens a new part, Ctrl+Alt+W closes the active one
  const tabKeysRef = useRef<(e: KeyboardEvent) => boolean>(() => false);
  tabKeysRef.current = (e) => {
    if (!e.ctrlKey || e.metaKey) return false;
    const n = tabSet.count, at = tabSet.index(tabSet.activeId);
    let to: number | null = null;
    if (e.key === 'Tab' && !e.altKey) to = (at + (e.shiftKey ? -1 : 1) + n) % n;
    else if (e.altKey && /^Digit[1-9]$/.test(e.code)) { const d = +e.code.slice(5); to = d === 9 ? n - 1 : Math.min(d - 1, n - 1); }
    else if (e.altKey && e.code === 'KeyW') { void closeTab(tabSet.activeId); return true; }
    else if (e.altKey && e.code === 'KeyT') { void (async () => { if (await addTab()) await load(JSON.stringify(blankPart(files.names.next())), { file: null }); })(); return true; }
    if (to === null) return false;
    const target = tabSet.tabs[to];
    if (target && target.id !== tabSet.activeId) void switchTab(target.id);
    return true;
  };
  useEffect(() => {
    const onTabKey = (e: KeyboardEvent) => { if (tabKeysRef.current(e)) e.preventDefault(); };
    addEventListener('keydown', onTabKey);
    return () => removeEventListener('keydown', onTabKey);
  }, []);
  useEffect(() => {
    const onPress = (e: PointerEvent) => { lastPressOnCanvas.current = (e.target as HTMLElement | null)?.tagName === 'CANVAS'; };
    addEventListener('pointerdown', onPress, true);
    return () => removeEventListener('pointerdown', onPress, true);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (isTextEntry(t) && !isUndoOnControl(e)) { if (t?.closest?.('.sketch-fields')) seedBufRef.current = ''; return; }   // a field or editor has the keys: nothing is waiting to be put into it
      // Script tab showing and focus not in the viewport (lost after a tab switch, Fit or a cancelled prompt): typed characters belong to the script box, never to the single-key shortcuts
      if (!sketchingRef.current && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.length === 1 && scriptOwnsKey(scriptTabRef.current && !!document.querySelector('.script-panel')?.getClientRects().length, t, lastPressOnCanvas.current)) { document.querySelector<HTMLTextAreaElement>('.script-panel textarea')?.focus({ preventScroll: true }); return; }
      const sheetKey = keyOf('sheet'); if (sheetKey && matchCombo(sheetKey, e)) { e.preventDefault(); setShortcutSheet(true); return; }   // the cheat sheet (not typed into a field: that returned above)
      // a key a focused control already used (an arrow moving through the Bodies list, which floats inside #vp) does not also turn the view
      const onCanvas = (!t || t === document.body || !!t.closest?.('#vp')) && !e.defaultPrevented;
      if (treeKeyRef.current(e, onCanvas)) { e.preventDefault(); return; }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey && sketchingRef.current && sketchUndoRef.current) { e.preventDefault(); sketchUndoRef.current(); return; }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && e.shiftKey && sketchingRef.current && sketchRedoRef.current) { e.preventDefault(); sketchRedoRef.current(); return; }
      // the common commands' keys (not while a sketch tool owns the letters, except Ctrl combinations)
      if (!sketchingRef.current || e.metaKey || e.ctrlKey) {
        const hit = matchShortcut(commandsRef.current, e);
        if (hit && (hit.enabled?.() ?? true)) { e.preventDefault(); hit.run(); return; }
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'a' || e.key === 'A') && sketchingRef.current && sketchKeyRef.current?.(e)) return;   // select all in a sketch
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (sketchKeyRef.current?.(e)) return;
      // the commands that also work while a sketch is open (the sketch tools took their letters above), by whatever keys they are bound to now
      const live = matchShortcut(commandsRef.current.filter((c) => SKETCH_LIVE_IDS(c.id)), e);
      if (live) { e.preventDefault(); if (live.id.startsWith('view-') && !viewKeysActive(!!editingIdRef.current)) return; live.run(); return; }   // a feature panel is open: a view key is not a view change
      if (e.key === 'Enter' && sketchConfirmRef.current) { e.preventDefault(); void sketchConfirmRef.current(); }
      // Enter with nothing in progress (no sketch, no feature being edited, no measuring, no dialog) runs the last command again
      else if (e.key === 'Enter' && onCanvas && !sketchingRef.current && !editingIdRef.current && !measureRef.current && !document.querySelector('dialog[open], [role="dialog"]')) {
        const again = commandsRef.current.find((c) => c.id === 'repeat-last');
        if (again && (again.enabled?.() ?? true)) { e.preventDefault(); again.run(); }
      }
      else if (e.key === 'Escape') {
        if (sketchCancelRef.current) { e.preventDefault(); void sketchCancelRef.current(true); return; }
        setPalette(false); setSettings(false); setSamples(null);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return {
    commands,
    commandsRef,
    dropFilesRef,
    refMenuRef,
    revealRef,
    selectBodiesRef,
    selectGroupFacesRef,
    sheetUi,
    ti,
  };
}
