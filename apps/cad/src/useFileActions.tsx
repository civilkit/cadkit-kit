// Document tabs and file actions: switching, closing and restoring tabs; saving and Save As; opening
// by file kind; STEP, SolidWorks, SKP, Fusion, FCStd, PyCad, AEC, SolidCraft and mesh imports; exports.
// Extracted from main.tsx.
import { useState, useEffect, useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { ExportPrefs } from './exportPrefs';
import type { NavPrefs } from './navPrefs';
import type { MeshQuality } from './ExportMenu';
import type { RefMeshExport } from './meshes/meshExport';
import type { RefObject, JSX } from 'preact';
import type { MeshSolidUi } from './meshes/useMeshSolid';
import type { PluginRegistry } from '@kit/plugin';
import type { SaveThumbs } from './files/saveThumb';
import type { ImportKind } from './files/ImportKindDialog';
import type { RenderInput } from './render/renderInput';
import type { SampleEntry } from './LibraryDialog';
import type { UpAxis } from '@kit/viewport';
import { isPlaneId, planeName } from './planeNames';
import { sketchTarget, lastSketchPlane } from './sketchTarget';
import { Session, type EditOp } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { BODY, meshPointName, MODE_FILTER, PickFilterKind, SelectionMode } from '@kit/store';
import { toBodyMode } from './select/actions';
import { featureLabel } from './featureCreators';
import { fileText } from '@kit/platform';
import { resetStartDismissal } from './startContent';
import { importTarget, tabChangeBlocked } from './tabs/importTab';
import { userReason } from './diagnosticsText';
import { dxfToSketch, svgToSketch } from '@kit/io';
import { importDxfIntoSketch, importErrorNotice } from './dxfSketch';
import { importSvgIntoSketch, svgErrorNotice } from './svgSketch';
import { EXTRACT_KEYS, planExtract, planFolderExport, REFUSAL_KEYS, ExtractRefusal, FolderFormat } from './folderExport';
import { fileStem, exportCkpart, exportGlb, exportObj, exportThreeMf, exportStlBodies, exportSketchDxf, exportScript, exportStep, exportStl, exportViewsDxf, meshRequest, withPartialNotice, type ExportNotice, type ExportResult } from './exportFiles';
import { buildUrdfInputFromDoc, exportUrdf } from './exportUrdf';
import { exportUsdz } from './exportUsdz';
import { exportHtmlViewer } from './exportHtmlViewer';
import { PlateBodyInput } from './printPlate';
import { renderInputOf } from './render/renderInput';
import { withPartTexture, withPreviewTextures } from './render/previewTextures';
import { applyPartAppearance, viewFaceLooks } from './render/viewLooks';
import { library as onlineLibrary } from './onlineRuntime';
import { appearanceOfMaterial } from './materials';
import { MESH_EXPORT_KINDS, ExportKind } from './commands';
import { HISTORY_FOLDER } from './historyFolder';
import { useDesignCheck } from './useDesignCheck';
import { useInspect } from './inspect/useInspect';
import { chooseKnurlExport, type BakeRun } from './knurlExport';
import { mayBeSlow } from './exportKnurl';
import { KNURL_BAKE_SECONDS, loadExportPrefs } from './exportPrefs';
import { FileManager } from './files/fileManager';
import { PREVIEW_MIN_CHARS } from './files/stepPreview';
import { seemsZUp } from './files/importOrient';
import { importTimingsLine } from './files/importTimings';
import { nextSkpOrient, skpImportOpts, skpNotices, SkpOrient } from './files/skpImport';
import { stripThumbnail } from './files/docThumb';
import { packText, unpackDoc, warmPackCache, problemKey, packDocCached, lightDoc } from './files/assets';
import { sessionParts, Autosave } from './files/autosave';
import { cleanSigAfterSave, mayClearAutosave } from './files/saveState';
import { PyImportNotes } from './files/PyImportNotesDialog';
import { pyImportNotice } from './files/pycadNotice';
import { allSolid, importSummary, parseRepairReport, repairOp, repairSummary, ImportPart } from './files/importReport';
import { partOfStep, VOLUME_TOLERANCE } from './files/sldprtImport'; import { openAssembly } from './files/openAssembly';
import { stepExportColors, stepImportAppearance } from './files/stepAttrs';
import { findView, keepSnapshot, embedSnapshot, checkEmbedded, takeEmbedded, shouldEmbed, readEmbedMode, capEmbedded, sayTooBigOnce, EmbedMode, ViewData, ViewRejection } from './files/viewCache';
import { hiddenByDocument } from './sketchAutoHide';
import { planDrop } from './files/drop';
import { openMany, type PickedDoc } from './files/openMany';
import { partNameOf, DropKind } from './files/names';
import { importFcstd, resolveReferences, fcstdResolvers } from '@kit/fcstd';
import { importPyCadWithPreview, bodyCount, bodiesMade, looksLikePyCad, reportText, PyError } from '@kit/pycad';
import { previewViewData, pyPreview, storedPyPreview, wantPyPreview } from './files/pycadPreview';
import { importAec } from '@kit/aec';
import { importIpt } from '@kit/ipt';
import { importSolidcraft, kernelResolvers, kernelStepTools, type ScPart } from '@kit/solidcraft';
import { importNoteLines } from './files/importNotes';
import type { RecentEntry } from './files/recent';
import { anyHidden, effectiveAppearance } from './look';
import { folderBodyRefs, moveGroupOps } from './bodyOps';
import { readBodyFields, splitBodies, withViewportDefaults, visibleMesh } from './bodies';
import { runScript } from '@kit/script';
import { runOfFolder, PluginSel } from './pluginRun';
import { defaultsOf, Values } from '@kit/plugin';
import { Outcome, Stage } from './recognise/RecogniseDialog';
import { analyseStep } from './recognise/analyse';
import { rebuildDropping } from './recognise/rebuild';
import { ORIGINAL_BODY } from './referenceBody';
import { recogniseInBrowser } from './recognise/quiddityClient';
import { orientOf, SKP_MESH_MAX_FACES, SKP_ROT, skpMeshRecord } from './files/skpMesh';
import { refMeshBodies, refRenderBodies } from './meshes/meshExport';
import { meshesOf, nextMeshId, pickMeshes, MESH_KEY, MeshRec } from './meshes/meshDoc';
import { buildMeshRecord, guessUnit, probeMesh, MeshKind } from './meshes/meshImport';
import type { StlUnit } from '@kit/io';
import { cosmeticToCutOps, readCosmeticKnurls } from './knurl';
import { followedFaces, type ThreadEntry } from './patternThreads';
import { cylindersOfFaces, threadOpsForFaces } from './threadData';
import { t } from './i18n';
import { startProgress } from './regenProfile';
import { planeDefaultName } from './featureLabels';
import { offsetPlaneFeature } from './sketchOffset';
import { layout, narrowTablet } from './layoutMode';
import { agentLink, app, asmState, autosaver, bodyRowsFor, bodyViewNow, busyNote, controller, files, importing, kernelBuild, kernelRouter, lookStore, meshesShown, motionState, newTabRec, overlapKey, platform, read, refreshMeshes, rejections, renderMeshNow, snapshots, store, TabRec, tabSet, timed, viewCache } from './appContext';
import type { useWizards } from './useWizards';
import type { useSketchSession } from './useSketchSession';
import { partialNames, type DocLike } from './assembly/model';

export type FileLate =
  Pick<ReturnType<typeof useSketchSession>, 'confirmSketch' | 'startNewSketch' | 'startEditing' | 'createFeature'> &
  Pick<ReturnType<typeof useWizards>, 'setPropWiz' | 'setImpWiz' | 'setMoveDlg' | 'openPlugins' | 'setPluginWiz' | 'pluginPreview' | 'saveMeshes' | 'importStlBytes'> & {
    restoreRememberedView: (name: string | null | undefined) => boolean;
    selectFailed: (id: string) => void;
  };

export interface FileDeps {
  anyDirtyRef: { current: () => boolean };
  blankPart: (name: string) => PartDoc;
  changeExport: (patch: Partial<ExportPrefs>) => void;
  changeNav: (patch: Partial<NavPrefs>) => void;
  cleanSig: { current: string | null };
  draft: Record<string, unknown>;
  editingId: string | null;
  editingIdRef: { current: string | null };
  exportChord: string;
  exportQuality: MeshQuality;
  exportRefMeshesRef: { current: RefMeshExport };
  exportVisible: boolean;
  host: RefObject<HTMLDivElement>;
  /** "Use material colour": the part appearance's texture resolves against the material's colour when set. */
  matColour: boolean;
  knurlAsk: { count: number; resolve(c: "include" | "plain" | "cancel"): void; } | null;
  knurlFail: { reason: "timeout" | "failed"; message: string; resolve(c: "plain" | "cancel"): void; } | null;
  lastStep: { current: { text: string; name: string; positions: ArrayLike<number>; box: { min: number[]; max: number[]; }; } | null };
  leftTab: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render";
  measureRef: { current: boolean };
  meshSolid: MeshSolidUi;
  navPrefs: NavPrefs;
  offsetFace: string | null;
  ortho: boolean;
  pluginRegistry: PluginRegistry;
  redraw: Dispatch<StateUpdater<number>>;
  refSel: string | null;
  saveThumbs: SaveThumbs;
  scriptTabRef: { current: boolean };
  selectedId: string | null;
  setAutoPickState: Dispatch<StateUpdater<boolean>>;
  setDraft: Dispatch<StateUpdater<Record<string, unknown>>>;
  setDrawerTab: Dispatch<StateUpdater<string>>;
  setDrawingOpen: Dispatch<StateUpdater<boolean>>;
  setEditingId: Dispatch<StateUpdater<string | null>>;
  setEditingMaterial: Dispatch<StateUpdater<boolean>>;
  setGuard: Dispatch<StateUpdater<(() => void) | null>>;
  setGuardSave: Dispatch<StateUpdater<(() => Promise<void>) | null>>;
  setImportReport: Dispatch<StateUpdater<{ name: string; parts: ImportPart[]; viewOnly: boolean; repair: () => void; } | null>>;
  setKindDlg: Dispatch<StateUpdater<{ kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean; } | null>>;
  setKnurlAsk: Dispatch<StateUpdater<{ count: number; resolve(c: "include" | "plain" | "cancel"): void; } | null>>;
  setKnurlFail: Dispatch<StateUpdater<{ reason: "timeout" | "failed"; message: string; resolve(c: "plain" | "cancel"): void; } | null>>;
  setLeftTabState: Dispatch<StateUpdater<"Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render">>;
  setOffsetFace: Dispatch<StateUpdater<string | null>>;
  setOrthoState: Dispatch<StateUpdater<boolean>>;
  setPhoneCat: Dispatch<StateUpdater<string | null>>;
  setPicked: Dispatch<StateUpdater<{ path: string; value: unknown; once?: boolean; } | null>>;
  setPickingPath: Dispatch<StateUpdater<string | null>>;
  setPlanePick: Dispatch<StateUpdater<boolean>>;
  setPreviewHint: (h: string | null) => void;
  setPrintPlateDlg: Dispatch<StateUpdater<{ bodies: PlateBodyInput[]; partName: string; } | null>>;
  setPyNotes: Dispatch<StateUpdater<PyImportNotes | null>>;
  setRecogOpen: Dispatch<StateUpdater<boolean>>;
  setRefSel: Dispatch<StateUpdater<string | null>>;
  setRenderDlg: Dispatch<StateUpdater<RenderInput | null>>;
  setSamples: Dispatch<StateUpdater<SampleEntry[] | null>>;
  setSaveAsOpen: Dispatch<StateUpdater<boolean>>;
  setSelectedId: Dispatch<StateUpdater<string | null>>;
  setSheet: Dispatch<StateUpdater<"tree" | "props" | "diag" | "motion" | null>>;
  setTray: Dispatch<StateUpdater<boolean>>;
  showDocUpAxis: (d: unknown, tabUp?: UpAxis | null) => void;
  sigCache: { current: WeakMap<object, string> };
  sketchingRef: { current: boolean };
  skpOrient: { current: SkpOrient };
  skpShown: { current: { bytes: Uint8Array; file: string; hidden: boolean; meshId?: string; } | null };
  triRef: { current: { on: boolean; attached: boolean; toggle: () => void; canToggle: () => boolean; menuEl: JSX.Element | null; dialogEl: JSX.Element | null; statusEl: JSX.Element | null; openSnap: () => void; } | null };
  viewTick: Dispatch<StateUpdater<number>>;
  withViewUp: (d: PartDoc) => PartDoc;
  /** Wizard controls the shell assigns right after its wizard hook is created (`Object.assign`); no call runs before then. */
  late: Partial<FileLate>;
}

export function useFileActions(deps: FileDeps) {
  const { anyDirtyRef, blankPart, changeExport, changeNav, cleanSig, draft, editingId, editingIdRef, exportChord, exportQuality, exportRefMeshesRef, exportVisible, host, knurlAsk, knurlFail, lastStep, leftTab, matColour, measureRef, meshSolid, navPrefs, offsetFace, ortho, pluginRegistry, redraw, refSel, saveThumbs, scriptTabRef, selectedId, setAutoPickState, setDraft, setDrawerTab, setDrawingOpen, setEditingId, setEditingMaterial, setGuard, setGuardSave, setImportReport, setKindDlg, setKnurlAsk, setKnurlFail, setLeftTabState, setOffsetFace, setOrthoState, setPhoneCat, setPicked, setPickingPath, setPlanePick, setPreviewHint, setPrintPlateDlg, setPyNotes, setRecogOpen, setRefSel, setRenderDlg, setSamples, setSaveAsOpen, setSelectedId, setSheet, setTray, showDocUpAxis, sigCache, sketchingRef, skpOrient, skpShown, triRef, viewTick, withViewUp, late } = deps;
  // Actions owned by the wizard and sketch hooks, and two functions the shell defines after this hook runs; called from handlers, never during render.
  const confirmSketch = late.confirmSketch as FileLate['confirmSketch'];
  const setPropWiz = late.setPropWiz as FileLate['setPropWiz'];
  const setImpWiz = late.setImpWiz as FileLate['setImpWiz'];
  const restoreRememberedView = late.restoreRememberedView as FileLate['restoreRememberedView'];
  const startNewSketch = late.startNewSketch as FileLate['startNewSketch'];
  const selectFailed = late.selectFailed as FileLate['selectFailed'];
  const setMoveDlg = late.setMoveDlg as FileLate['setMoveDlg'];
  const openPlugins = late.openPlugins as FileLate['openPlugins'];
  const setPluginWiz = late.setPluginWiz as FileLate['setPluginWiz'];
  const pluginPreview = late.pluginPreview as FileLate['pluginPreview'];
  const saveMeshes = late.saveMeshes as FileLate['saveMeshes'];
  const importStlBytes = late.importStlBytes as FileLate['importStlBytes'];
  const startEditing = late.startEditing as FileLate['startEditing'];
  const createFeature = late.createFeature as FileLate['createFeature'];

  /** Signature of a document, remembered per object so a render does not stringify a big part again. */
  const sigOf = (d: PartDoc | null): string | null => {
    if (!d) return null;
    let s = sigCache.current.get(d);
    if (s === undefined) { s = JSON.stringify(lightDoc(d)); sigCache.current.set(d, s); }
    return s;
  };
  const isDirty = (): boolean => { const d = controller.document(); return !!d && cleanSig.current !== null && sigOf(d) !== cleanSig.current; };
  /** `saved` is the document a finished write held; a part edited since then stays unsaved. */
  const markClean = (saved?: PartDoc | null) => { cleanSig.current = cleanSigAfterSave(saved ?? null, controller.document(), sigOf); };
  // ---- document tabs: each tab has its own controller; these park the active one and bring another back ----
  const tabDirty = (tb: TabRec): boolean => {
    if (tb.id === tabSet.activeId) return isDirty();
    const d = tb.controller.document();
    return !!d && tb.cleanSig !== null && sigOf(d) !== tb.cleanSig;
  };
  const anyDirty = (): boolean => tabSet.tabs.some(tabDirty);
  anyDirtyRef.current = anyDirty;
  /** What a tab being left must keep: its file, its unsaved-changes mark, its look and its camera. */
  const parkActive = () => {
    const cur = tabSet.active;
    if (!cur) return;
    cur.file = files.snapshot(); cur.cleanSig = cleanSig.current; cur.hidden = lookStore.hidden.value; cur.camera = app.viewport?.cameraState() ?? null; cur.upAxis = app.viewport?.getUpAxis() ?? null;
  };
  /** Nothing the user has opened or changed in the active tab yet: a new document may take its place instead of a new tab. */
  const activeIsBlank = (): boolean => {
    if (app.loadsRunning > 0) return false;   // a tab that is being loaded is not blank, whatever its document says so far: opening into it would race the load
    const d = controller.document();
    return !d || (d.features.length === 0 && !files.fileName && !isDirty());
  };
  /** A sketch in progress is finished (as the check mark does) so the tab can be left with it kept; false when it cannot be (the sketch stays open and says so). */
  const settleSketch = async (): Promise<boolean> => {
    if (!controller.sketchDraft()) return true;
    await confirmSketch();
    if (controller.sketchDraft()) { store.notify(t('tabs.finishSketch'), 'warn'); return false; }
    store.notify(t('tabs.sketchKept', { name: files.partName ?? controller.document()?.name ?? t('app.noPart') }));
    return true;
  };
  const leaveEditing = async () => {
    await controller.cancelPreview();
    setDrawingOpen(false);   // the drawing sheet belongs to the document being left
    setEditingId(null); setEditingMaterial(false); setPropWiz(null); setImpWiz(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
    setSelectedId(null); setRefSel(null); store.select([]); rejections.value = [];
    app.viewport?.setSketchEdit(null);   // the sketch overlay belongs to the tab being left (a background tab's own clear never reaches the viewport)
  };
  /** The active tab (just changed in `tabSet`) takes over the app: its file, look, view and camera. */
  const showActive = async () => {
    const tb = tabSet.active!;
    files.restore(tb.file); cleanSig.current = tb.cleanSig;
    lookStore.hidden.value = tb.hidden ?? { body: false, ids: [] };
    const d = controller.document();
    if (d) { asmState.reset(d); motionState.reset(); showDocUpAxis(d, tb.upAxis); }
    store.busy.value = true;
    try { await controller.reshow(); } finally { store.busy.value = false; }
    if (tb.camera) app.viewport?.setCameraState(tb.camera); else if (!restoreRememberedView(d?.name)) app.viewport?.requestFit();
    redraw((n) => n + 1);
  };
  const importBusyNotice = (): void => store.notify(t('tabs.importBusy'), 'warn');
  const switchTab = async (id: number) => {
    if (tabChangeBlocked(app.loadsRunning > 0, 'switch', id, tabSet.activeId)) { importBusyNotice(); return; }
    if (id === tabSet.activeId || !tabSet.get(id) || !(await settleSketch())) return;
    await leaveEditing();
    parkActive();
    tabSet.activate(id);
    await showActive();
  };
  /** Before a finished import is loaded: the part belongs to the tab that began the import, so go back to it (the load goes to the active tab). False when that tab was closed meanwhile. */
  const backToImportTab = async (file: string): Promise<boolean> => {
    const where = importTarget(app.importTab, tabSet.activeId, (id) => !!tabSet.get(id));
    if (where === 'here') return true;
    if (where === 'closed') return false;
    await switchTab(app.importTab);
    if (tabSet.activeId !== app.importTab) return false;
    store.notify(t('files.import.backToTab', { name: file }));
    return true;
  };
  /** A new, empty tab becomes active (the caller loads something into it). False when it could not be made. */
  const addTab = async (): Promise<boolean> => {
    if (tabChangeBlocked(app.loadsRunning > 0, 'add', -1, tabSet.activeId)) { importBusyNotice(); return false; }
    if (tabSet.full()) { store.notify(t('tabs.limit'), 'warn'); return false; }
    if (!(await settleSketch())) return false;
    await leaveEditing();
    parkActive();
    tabSet.add(newTabRec());
    files.restore({ fileName: null, handle: null, partName: null });
    cleanSig.current = null;
    lookStore.hidden.value = { body: false, ids: [] };
    return true;
  };
  const forceCloseTab = async (id: number) => {
    if (tabChangeBlocked(app.loadsRunning > 0, 'close', id, tabSet.activeId)) { importBusyNotice(); return; }
    const wasActive = id === tabSet.activeId;
    if (wasActive) await leaveEditing();
    const next = tabSet.remove(id);
    if (!next) {   // the last one went: a blank part stays
      tabSet.add(newTabRec());
      files.restore({ fileName: null, handle: null, partName: null });
      cleanSig.current = null;
      await load(JSON.stringify(blankPart(files.names.next())), { file: null });
      return;
    }
    if (wasActive) await showActive(); else redraw((n) => n + 1);
  };
  /** Close tab `id`; a tab with unsaved changes is brought up first and the usual Save / Don't save / Cancel decides. */
  const closeTab = async (id: number) => {
    const tb = tabSet.get(id);
    if (!tb) return;
    if (!tabDirty(tb)) { await forceCloseTab(id); return; }
    if (id !== tabSet.activeId) await switchTab(id);
    if (id !== tabSet.activeId) return;
    if (tb.parent) setGuardSave(() => () => finishEditingPart(true));   // Save on a component tab writes it back into its assembly
    setGuard(() => () => forceCloseTab(id));
  };
  /** Run `go` on a fresh document: in the active tab when that is still blank, else in a new tab. Nothing is asked: the current part stays open in its tab. */
  const guarded = (go: () => void | Promise<void>): Promise<void> => (async () => { if (!activeIsBlank() && !(await addTab())) return; await go(); })();   // fire and forget for the UI; the agent link awaits it
  /** Bring back a stored session: each changed part in a tab of its own (the first may take the blank tab the app starts with), the one that was active shown. */
  const restoreSession = async (a: Autosave) => {
    const parts = sessionParts(a);
    let all = true;
    for (const [i, part] of parts.entries()) {
      if ((i > 0 || !activeIsBlank()) && !(await addTab())) { all = false; break; }
      all = (await load(JSON.stringify(part.doc), { restored: true })) && all;
    }
    const act = parts.findIndex((x) => x.active), target = act >= 0 ? tabSet.tabs[Math.min(act, tabSet.tabs.length - 1)] : null;
    if (target && target.id !== tabSet.activeId) await switchTab(target.id);
    return all;
  };
  /** Run `go` (leaving the page) now, or after the user decides what to do with unsaved changes. */
  const guardedAll = (go: () => void | Promise<void>) => { if (!anyDirty()) { void go(); return; } const d = tabSet.tabs.find(tabDirty); if (d && d.id !== tabSet.activeId) void switchTab(d.id); setGuard(() => go); };
  /** Open a part from text. `file` is the file it came from (null for a sample or a new part); `keep` leaves the file bookkeeping alone. */
  /** Keep the stored view of the part just built (a file opened without one, so the next open is instant). Same tick: the document and its view. */
  /** Saves keep the built view in the file (File > Save geometry in file; the Save As box). `auto` (the default): a part slow to build
   *  (EMBED_AUTO_MS) or a file opened with its view keeps it; `always` / `never` are the user's explicit choice. */
  const [embedMode, setEmbedMode] = useState<EmbedMode>(() => { try { return readEmbedMode(localStorage.getItem('cad.embedgeometry.mode'), localStorage.getItem('cad.embedgeometry')); } catch { return 'auto'; } });
  const openedWithView = useRef(false);
  /** How long the last full build of the part took (an open, or the build behind a stored view); null before one. */
  const lastBuildMs = useRef<number | null>(null);
  const chooseEmbed = (m: EmbedMode) => { setEmbedMode(m); try { localStorage.setItem('cad.embedgeometry.mode', m); } catch { /* private window */ } };
  const embedFor = (m: EmbedMode) => { const r = store.facts.value.rebuildMs, b = lastBuildMs.current; return shouldEmbed(m, { openedWithView: openedWithView.current, buildMs: b === null ? r : r === null ? b : Math.max(b, r) }); };
  const embedNow = () => embedFor(embedMode);
  /** Documents (by name) already told this session that their view is too big to keep in the file. */
  const saidTooBig = useRef(new Set<string>());
  /** The `embed` option of a save: the view `v` taken with the document, written as the file's `viewCache` field (left out, and said, when over EMBED_MAX_BYTES). */
  const embedOpt = (on: boolean, v: ViewData | null) => (on && v ? { embed: async (w: { name: string }) => {
    const { view, tooBig } = capEmbedded(await embedSnapshot(kernelBuild, w, v));
    if (tooBig !== null && sayTooBigOnce(saidTooBig.current, w.name)) store.notify(t('files.cache.tooBig', { mb: (tooBig / 1048576).toFixed(0) }), 'info');
    return view;
  } } : {});
  const rememberView = () => { const d = controller.document(), v = controller.viewData(); if (d && v) void keepSnapshot(viewCache, kernelBuild, d, v); };
  /** Loads a document into the active tab. Tabs cannot change until it is loaded (a tab added or switched to mid-load parks a half-loaded document and the part lands in no tab). */
  const load = async (text: string, o: Parameters<typeof loadNow>[1] = {}): Promise<boolean> => { app.loadsRunning++; try { return await loadNow(text, o); } finally { app.loadsRunning--; } };
  const loadNow = async (text: string, o: { file?: string | null; keep?: boolean; restored?: boolean; keepView?: boolean; /** the caller says what was opened in its own notice: no generic "Opened" line */ quiet?: boolean; /** a picture to show at once in place of a stored view (a Python CAD import's preview); the kernel builds the part behind it */ preview?: ViewData } = {}): Promise<boolean> => {
    const prevSig = cleanSig.current;
    { const cur = controller.document(); if (cur) void snapshots.note(packDocCached(cur).doc, files.partName ?? cur.name, 'load'); }   // the part being left stays recoverable
    try {
      const { doc: plain, thumbnail } = stripThumbnail(JSON.parse(text) as PartDoc);   // the file's picture is not part of the document
      const { doc: packedDoc, embedded } = takeEmbedded(plain);   // nor is the view it may carry
      // reference meshes and STEP text are stored packed (files/assets.ts); a damaged one is left out and said, the rest of the part opens
      const { doc, problems: assetProblems } = await unpackDoc(packedDoc);
      saveThumbs.remember(thumbnail);
      asmState.reset(doc); motionState.reset();
      // a document opened (not a script rebuilding its own part in place) hides what it marks visible:false; its own show/hide follow from the user
      if (!o.keepView) lookStore.hidden.value = { body: false, ids: hiddenByDocument(doc.features as unknown as Array<Record<string, unknown>>) };
      // While the part loads, controller.document() already changes (and a render can land in between) but the clean
      // signature is still the old part's: that read as "modified". null means "not tracked", so nothing is dirty until markClean.
      cleanSig.current = null;
      if (!o.keepView) app.viewport?.requestFit();   // a script rebuilding its own part in place keeps the camera
      // a stored view of this recipe is shown at once and the kernel rebuilds behind it; one made by another kernel build is a provisional
      // preview (the real build replaces it, and it is never kept as this build's view). The exact build wins over a provisional one.
      let found = o.restored ? null : await findView(viewCache, kernelBuild, doc);
      let rejected: ViewRejection | null = null;   // why the view the file carries is not used (no notice when the file has none)
      if ((!found || found.provisional) && !o.restored && embedded !== undefined) {
        const r = await checkEmbedded(kernelBuild, doc, embedded);
        if (r.ok) { if (!found || !r.provisional) found = { snapshot: r.snapshot, provisional: r.provisional }; } else rejected = r.reason;   // reason null: nothing to judge by, no notice
      }
      // a Python CAD import's rough preview is used only when no stored view of this part is at hand (the same program imported before)
      const usePreview = !found && !!o.preview;
      if (!usePreview) pyPreview.value = null;
      const stored = found?.snapshot ?? (usePreview && o.preview ? { data: o.preview } : null);
      if (!o.keep) openedWithView.current = embedded !== undefined;
      // The part left behind must not stay on screen while this one builds (a big file takes tens of seconds): with no stored view to show at once the viewport is emptied first.
      if (!o.keepView && !stored) { app.lastBody = null; app.viewport?.setMeshes([]); app.viewport?.setBody(null); app.viewport?.setBodies([]); }
      const t0 = performance.now();
      await timed(() => controller.load(doc, { ...(stored ? { cached: stored.data } : {}), quiet: !!o.quiet, picture: usePreview }));
      if (!o.keepView) { showDocUpAxis(doc); restoreRememberedView(doc.name); }   // a part built along Z opens Z-up; the view it was left in comes back
      if (stored) void controller.settled().then(() => {
        lastBuildMs.current = Math.round(performance.now() - t0);
        store.facts.value = { ...store.facts.value, rebuildMs: lastBuildMs.current };
        if (found?.provisional) rememberView();   // the real build's view, kept for this kernel build (viewData() is null until it is real)
        redraw((n) => n + 1);
      });
      else { lastBuildMs.current = Math.round(performance.now() - t0); if (!o.restored) rememberView(); }
      if (o.restored) cleanSig.current = '';   // a restored session was never saved to a file: it counts as changed
      else { markClean(); autosaver.clear(); }
      if (!o.keep) { files.opened(o.file ?? null); if (o.file) { files.noteFile(o.file); files.noteThumb(o.file, thumbnail); } }
      files.names.seen(doc.name);
      if (!o.keepView) resetStartDismissal(tabSet.activeId);   // a document opened or started in this tab gets its card back
      setEditingId(null); setEditingMaterial(false); setPropWiz(null); setImpWiz(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null); setLeftTab('Features');   // an editor left open belongs to the old part
      meshSolid.close();
      setSelectedId(null); setRefSel(null); store.select([]); rejections.value = []; app.viewport?.setSketchEdit(null); redraw((n) => n + 1);
      if (!o.quiet) store.notify(t(o.restored ? 'files.restored' : 'app.notice.opened', { name: doc.name || t('app.part.unnamed') }), 'success');
      for (const p of assetProblems) { const k = problemKey(p); store.notify(t(k.key, k.params), 'error'); }
      void warmPackCache(controller.document()).then(() => redraw((n) => n + 1));   // the backups then find the assets packed already
      if (!o.keepView && meshesOf(controller.document()).length) refreshMeshes(true);   // a part of meshes (and sketches on them) has no body to frame: frame the meshes
      if (rejected && !stored) store.notify(rejected === 'recipe' ? t('files.cache.rejected.recipe') : rejected === 'version' ? t('files.cache.rejected.version') : t('files.cache.rejected.corrupt'), 'info');
      return true;
    } catch (e) { if (cleanSig.current === null) cleanSig.current = prevSig; { const f = controller.openFailure(e); store.notify(f.text, f.level); } return false; }
  };
  const edit = async (ops: EditOp[]) => {
    await timed(() => controller.edit(ops));
    redraw((n) => n + 1);
  };
  const gotoStep = async (count: number) => {
    // a material change made on the way is undone with the steps (it is not in the session's history)
    for (let i = 0; i < 1000 && controller.history().length > count; i++) await controller.undo();
    redraw((n) => n + 1);
  };
  const chooseAutoPick = (on: boolean) => { setAutoPickState(on); app.viewport?.setAutoPick(on); try { localStorage.setItem('cad.autopick', on ? '1' : '0'); } catch { /* private window */ } };
  useEffect(() => { const f = store.filters.value; app.viewport?.setPickKinds({ face: f.faces, edge: f.edges, vertex: f.vertices, body: f.bodies }); }, [store.filters.value]);
  const setMode = (m: SelectionMode) => {
    if (!store.filters.value[MODE_FILTER[m]]) { store.notify(t('select.filter.off'), 'warn'); return; }
    // entering Body mode keeps the bodies that hold what was selected
    if (m === 'body' && store.mode.value !== 'body') { const mdl = controller.selModel(); if (mdl && store.selection.value.length) store.select(toBodyMode(mdl, store.selection.value)); }
    store.mode.value = m; app.viewport?.setPickMode(m);
    chooseAutoPick(false);   // choosing a kind by hand is the filter
  };
  const [boxOn, setBoxOn] = useState(false);
  const toggleBox = () => { const on = !boxOn; setBoxOn(on); app.viewport?.setBoxMode(on); if (on) store.notify(t('select.box.on')); };
  const setFilter = (k: PickFilterKind, on: boolean) => {
    store.setFilter(k, on);
    // the pick mode whose type was just switched off gives way to one that is still on
    if (!on && MODE_FILTER[store.mode.value] === k) { const next = (['face', 'edge', 'vertex', 'body'] as const).find((m) => store.filters.value[MODE_FILTER[m]]); if (next) setMode(next); }
  };
  const applySelection = (r: { names: string[]; mode: SelectionMode }) => {
    if (r.mode !== store.mode.value) { store.mode.value = r.mode; app.viewport?.setPickMode(r.mode); }
    store.select(r.names);
  };
  const toggleProjection = () => {
    const next = !(app.viewport?.isOrtho() ?? ortho);
    app.viewport?.setOrtho(next);
    setOrthoState(next);
    try { localStorage.setItem('cad.ortho', next ? '1' : '0'); } catch { /* private window */ }
  };
  /** The one selected face, if exactly one face is selected. */
  const selectedFace = (): string | null => {
    const sel = store.selection.value;
    return store.mode.value === 'face' && sel.length === 1 && sel[0] !== BODY ? sel[0] : null;
  };
  // defined before the Sketch button's tooltip: the commands table is built during render and calls it, before anything lower down exists
  /** The Plane feature (an offset or tangent reference plane) selected in the tree or clicked in the viewport. */
  /** Sketch on a face at an offset, in one step: an offset Plane feature from the face (positive away from the part, negative into it), then a new sketch on it. */
  const sketchAtOffset = (face: string, distance: number) => {
    setOffsetFace(null);
    void (async () => {
      const before = controller.document()?.features.length ?? 0;
      const f = offsetPlaneFeature(face, distance);
      await timed(() => controller.edit([{ op: 'add', feature: { ...f, name: planeDefaultName(controller.document() as never, f as never), autoName: true } }]));
      const made = controller.document()?.features;
      const pl = made && made.length > before ? made[made.length - 1] : null;
      const bad = store.featureStatus.value.find((s) => s.id === pl?.id && !s.ok);
      if (!pl || bad) { if (pl) await timed(() => controller.edit([{ op: 'remove', id: pl.id }])); store.notify(t('app.sketch.offsetFailed'), 'error'); return; }
      startNewSketch({ kind: 'feature', id: pl.id });
    })();
  };
  const sFace = selectedFace();
  useEffect(() => { if (offsetFace && offsetFace !== sFace) setOffsetFace(null); }, [sFace]);
  const selectedPlaneFeature = () => (selectedId ? controller.document()?.features.find((x) => x.id === selectedId && x.type === 'plane') ?? null : null);
  const planeLabel = (id: string) => { const d = controller.document(); const f = d?.features.find((x) => x.id === id); return f ? featureLabel(d, f as never) : id; };
  /** Where the Sketch button would sketch now: the selected face, plane or plane feature, else the plane of the last sketch. */
  const currentSketchTarget = () => sketchTarget({ face: selectedFace(), plane: isPlaneId(refSel) ? refSel : null, feature: selectedPlaneFeature()?.id ?? null, last: lastSketchPlane.get() });
  const sketchHere = () => {
    const tg = currentSketchTarget();
    if (tg?.kind === 'face') startNewSketch({ kind: 'face', id: tg.id });
    else if (tg?.kind === 'plane' || tg?.kind === 'last') startNewSketch(tg.id);
    else if (tg?.kind === 'feature') startNewSketch({ kind: 'feature', id: tg.id });
    else if (!editingIdRef.current && !measureRef.current && !sketchingRef.current) beginPlanePick();
    else store.notify(t('app.sketch.pickFirst'), 'error');
  };
  const sketchHereTip = (): string | undefined => {
    const tg = currentSketchTarget();
    if (!tg) return t('app.sketch.pickTip');
    return tg.kind === 'face' ? t('app.sketch.onFace') : t('app.sketch.onNamed', { name: tg.kind === 'feature' ? planeLabel(tg.id) : planeName(tg.id) });
  };
  /** Show the origin planes as sheets to pick from; a flat face in the model can be picked too. */
  const beginPlanePick = () => {
    if (!controller.document()) return;
    setSelectedId(null); setRefSel(null); store.select([]);
    if (store.mode.value !== 'face') { store.mode.value = 'face'; app.viewport?.setPickMode('face'); }
    setPlanePick(true);
  };
  /** Open (or, on a phone, raise as a sheet) the bottom drawer; `toggleSheet` is the bottom bar's button. */
  const toggleSheet = (id: 'tree' | 'props' | 'diag') => { setTray(false); setPhoneCat(null); setSheet((cur) => (cur === id ? null : id)); };
  const openDrawer = () => { if (layout.value === 'phone') setSheet('diag'); else store.setWorkspace({ drawerOpen: true }); };
  const toggleDrawer = () => { if (layout.value === 'phone') toggleSheet('diag'); else store.setWorkspace({ drawerOpen: !store.workspace.value.drawerOpen }); };
  /** The left panel was asked for (a command, a wizard, Variables): unhide it, or open the tree sheet on a phone. */
  const revealLeft = () => { if (layout.value === 'phone') setSheet('tree'); else if (store.workspace.value.leftPanel === 'hidden') store.setWorkspace({ leftPanel: 'docked', leftCollapsed: false }); else if (store.workspace.value.leftCollapsed) store.setWorkspace({ leftCollapsed: false }); };   // hidden or folded: either way the panel comes back, so the command that asked for it shows something
  /** The Editor tab is the properties sheet on a phone. */
  scriptTabRef.current = leftTab === 'Script';
  const setLeftTab = (v: typeof leftTab) => { if (v === 'Editor' && layout.value === 'phone') { setSheet('props'); return; } if (v === 'Editor' && !narrowTablet.value) return; /* a desktop screen edits in the floating card and keeps the tab the user is on */ setLeftTabState(v); };
  const check = useDesignCheck(controller, store, () => app.viewport, () => { setDrawerTab('check'); openDrawer(); });
  /** What H would hide: the selected faces' body, or the selected sketch / plane / curve feature. */
  const hideTarget = () => {
    const f = selectedId ? controller.document()?.features.find((x) => x.id === selectedId) : undefined;
    return { names: store.selection.value, featureId: f?.id ?? null, featureType: f?.type ?? null, surfaceOf: (n: string) => controller.surfaceOf(n), surfaceIds: controller.surfaceBodies().map((x) => x.id), solid: controller.hasSolid() };
  };
  const hideSelected = () => {
    const before = lookStore.hidden.value;
    lookStore.hide(hideTarget());
    if (lookStore.hidden.value !== before) store.notify(t('app.look.hidden'));
  };
  const showWarning = (id: string) => { selectFailed(id); setDrawerTab('diagnostics'); openDrawer(); };
  const openInspect = () => { setDrawerTab('inspect'); openDrawer(); };
  const inspect = useInspect(controller, store, () => app.viewport, openInspect, measureRef, !!editingId, overlapKey);
  // while measuring, a click on a shown reference mesh picks the point on its triangles (through the mesh's picking tree)
  useEffect(() => {
    app.viewport?.setMeshPicker(inspect.measuring ? (ray) => { const h = pickMeshes(meshesShown(), ray); return h ? { name: meshPointName(h.id, h.pos), t: h.t ?? Infinity } : null; } : null);
  }, [inspect.measuring]);
  /** Fold or unfold the side panel (the chevron on its edge, the top bar button, `[`). Remembered per device with the workspace. The tool column follows: its place and width come from the same rules. */
  const toggleLeftPanel = () => {
    if (layout.value === 'phone') { toggleSheet('tree'); return; }
    const w = store.workspace.value;
    const app = document.getElementById('app');
    if (app) { app.setAttribute('data-navanim', ''); window.setTimeout(() => app.removeAttribute('data-navanim'), 320); }   // animate this change only (not a splitter drag)
    // switched off in Settings counts as hidden: bringing it back unhides and unfolds
    if (w.leftPanel === 'hidden') store.setWorkspace({ leftPanel: 'docked', leftCollapsed: false });
    else store.setWorkspace({ leftCollapsed: !w.leftCollapsed });
  };
  const showNotices = (ns: ExportNotice[]) => { for (const n of ns) store.notify(t(n.key, n.params), n.level); };
  /** Add a DXF file's geometry to the open sketch. */
  const importDxf = async () => {
    if (!controller.sketchDraft()) { showNotices([{ level: 'error', key: 'io.dxf.noSketch' }]); return; }
    const f = await platform.openFile({ accept: ['.dxf'] });
    if (!f) return;
    const r = await importDxfIntoSketch(controller, f.text);
    showNotices(r.notices);
    if (r.ok) { viewTick((n) => n + 1); app.viewport?.fit(); }
  };
  /** Open a DXF file as a new sketch on the selected face or plane (front when nothing is selected). */
  const sketchFromDxf = async () => {
    const f = await platform.openFile({ accept: ['.dxf'] });
    if (f) sketchFromDxfText(f.text);
  };
  const sketchFromDxfText = (text: string) => {
    const f = { text };
    const pre = dxfToSketch(f.text);
    if (!pre.ok) { showNotices([importErrorNotice(pre.error)]); return; }
    const face = selectedFace();
    const plane = isPlaneId(refSel) ? refSel : null;
    startNewSketch(face ? { kind: 'face', id: face } : plane ?? 'front', async () => {
      const r = await importDxfIntoSketch(controller, f.text);
      showNotices(r.notices);
      viewTick((n) => n + 1);
      if (r.ok) app.viewport?.fit();
    });
  };
  /** Add an SVG file's geometry to the open sketch. */
  const importSvg = async () => {
    if (!controller.sketchDraft()) { showNotices([{ level: 'error', key: 'io.svg.noSketch' }]); return; }
    const f = await platform.openFile({ accept: ['.svg'] });
    if (!f) return;
    const r = await importSvgIntoSketch(controller, f.text);
    showNotices(r.notices);
    if (r.ok) { viewTick((n) => n + 1); app.viewport?.fit(); }
  };
  /** Open an SVG file as a new sketch on the selected face or plane (front when nothing is selected). */
  const sketchFromSvg = async () => {
    const f = await platform.openFile({ accept: ['.svg'] });
    if (f) sketchFromSvgText(f.text);
  };
  const sketchFromSvgText = (text: string) => {
    const pre = svgToSketch(text);
    if (!pre.ok) { showNotices([svgErrorNotice(pre.error)]); return; }
    const face = selectedFace();
    const plane = isPlaneId(refSel) ? refSel : null;
    startNewSketch(face ? { kind: 'face', id: face } : plane ?? 'front', async () => {
      const r = await importSvgIntoSketch(controller, text);
      showNotices(r.notices);
      viewTick((n) => n + 1);
      if (r.ok) app.viewport?.fit();
    });
  };
  /** The sketch to export: the one being edited, else the one selected in the feature tree. */
  const sketchToExport = () => {
    const draft = controller.sketchDraft();
    if (draft) return { points: draft.points, entities: draft.entities, id: draft.id, name: draft.name };
    const f = controller.document()?.features.find((x) => x.id === selectedId);
    return f && f.type === 'sketch' ? (f as unknown as { points: Array<{ id: string; x: number; y: number }>; entities: Array<{ id: string }>; id: string; name?: string }) : null;
  };
  const canExport = (kind: ExportKind): boolean => {
    if (!controller.document()) return false;
    if (kind === 'dxf-sketch') return sketchToExport() !== null;
    if (kind === 'script') return (controller.document()?.features.length ?? 0) > 0;   // the history, not a body: also a part with no solid yet
    // a part of reference meshes only can still go out as a mesh file when they are included
    if (MESH_EXPORT_KINDS.includes(kind) && exportRefMeshesRef.current === 'included' && meshesOf(controller.document()).some((m) => m.visible)) return true;
    return controller.bodyMesh() !== null;
  };
  /** Cosmetic knurls become real cuts: the records are cleared, then the cuts committed (two undo steps: the cuts go first, then the records come back). */
  const convertCosmeticKnurls = async (): Promise<void> => {
    const d = controller.document();
    const recs = readCosmeticKnurls((d as unknown as Record<string, unknown> | null)?.cosmeticKnurls);
    if (!d || !recs.length) return;
    store.busy.value = true;
    try {
      let ops;
      try { ops = cosmeticToCutOps(d as never, recs); } catch (e) { store.notify(t('knurl.convertFailed', { reason: (e as Error).message.replace(/^knurl\(\): /, '') }), 'error'); return; }
      controller.setUndoableExtra('cosmeticKnurls', []);
      const r = await timed(() => controller.commit(ops, 'knurl'));
      if (!r.ok) {
        await controller.undo();   // takes the clearing back: the records stay
        app.viewport?.setBodyView(bodyViewNow());
        store.notify(t('knurl.convertFailed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' }), 'error');
        return;
      }
      app.viewport?.setBodyView(bodyViewNow());
      store.notify(t('knurl.converted'), 'success');
      redraw((n) => n + 1);
    } finally { store.busy.value = false; }
  };
  /** Ask whether to include the cosmetic knurls; the tick keeps the answer as the Settings choice. */
  const askKnurl = (count: number) => new Promise<'include' | 'plain' | 'cancel'>((resolve) => {
    setKnurlAsk({ count, resolve: (c) => resolve(c) });
  });
  const answerKnurl = (a: { choice: 'include' | 'plain' | 'cancel'; remember: boolean }) => {
    const ask = knurlAsk;
    setKnurlAsk(null);
    if (a.remember && a.choice !== 'cancel') changeExport({ knurl: a.choice === 'include' ? 'on' : 'off' });
    ask?.resolve(a.choice);
  };
  const failKnurl = (reason: 'timeout' | 'failed', message: string) => new Promise<'plain' | 'cancel'>((resolve) => { setKnurlFail({ reason, message, resolve }); });
  const chooseKnurl = (c: 'plain' | 'cancel') => { const f = knurlFail; setKnurlFail(null); f?.resolve(c); };
  /** What an export does about the document's cosmetic knurls (see knurlExport.ts); `make` cuts them in a scratch copy and reads the geometry back. */
  const knurlChoice = <T,>(recs: readonly unknown[], make: () => Promise<BakeRun<T>>, slow = false) => chooseKnurlExport<T>({
    mode: loadExportPrefs().knurl, count: recs.length,
    ask: () => askKnurl(recs.length),
    run: async () => {
      if (slow) store.notify(t('knurl.exportHeavy'), 'info');
      busyNote.value = t('knurl.exportBaking');
      try { return await make(); } finally { busyNote.value = null; }
    },
    failed: failKnurl,
  });
  /** The body rows with the part appearance, the part texture and the face looks the view draws (GLB export and Render image). */
  const lookedRows = (d: ReturnType<typeof controller.document>) => {
    const base = bodyRowsFor(false);
    const partApp = effectiveAppearance(lookStore.look.value, d?.name || 'part', appearanceOfMaterial((d as { material?: string } | null)?.material), matColour);
    const rows = applyPartAppearance(withPartTexture(base, partApp.texture), partApp);
    return { rows, faceLooks: viewFaceLooks(d, rows, controller.importedLook()?.faces) };
  };
  const exportAs = async (kind: ExportKind) => {
    await controller.settled();   // an export is never made from a stored view
    const d = controller.document();
    if (!d) return;
    try {
      let r: ExportResult;
      const rows = exportVisible ? bodyRowsFor(false) : [];
      const anyHidden = rows.some((r) => r.hidden);
      let mesh = anyHidden ? visibleMesh(controller.bodyFaces() ?? controller.bodyMesh(), rows) : controller.bodyMesh();
      const bodyKind = kind === '3mf' || kind === 'glb' || kind === 'usdz' || kind === 'html' || kind === 'obj' || kind === 'stl-bodies' || kind === 'urdf';   // one object / node per body, so the mesh keeps its face ids and is split by body below
      let full: Parameters<typeof splitBodies>[0] = bodyKind ? controller.bodyFaces() ?? controller.bodyMesh() : null;
      const meshKind = kind === 'stl' || kind === 'stl-ascii' || kind === 'obj' || bodyKind;
      // the shown reference meshes, placed in the world, when the Export menu includes them (hidden ones never go out)
      const refs = meshKind && exportRefMeshesRef.current === 'included' ? refMeshBodies(meshesOf(d)) : [];
      const asked = meshKind && mesh ? meshRequest(exportQuality, exportChord) : ({ custom: false } as const);
      if ('error' in asked) { showNotices([asked.error]); return; }
      // cosmetic knurls: cut into a scratch copy that the file is made from (the open part stays as it is)
      const recs = ['stl', 'stl-ascii', 'stl-bodies', 'obj', '3mf', 'glb', 'usdz', 'html', 'urdf', 'step'].includes(kind) ? readCosmeticKnurls((d as unknown as Record<string, unknown>).cosmeticKnurls) : [];
      const hiddenMesh = anyHidden && kind !== 'step';   // the visible bodies cannot be told apart in the copy: the plain solid, with the warning
      let bakedStep: string | null = null, bakedCount = 0, bakedCached = false;
      if (recs.length && !hiddenMesh) {
        const want = kind === 'step' ? 'step' : 'mesh';
        const slow = mayBeSlow(recs) && !(await controller.bakeCached(recs, want));
        const c = await knurlChoice(recs, async () => {
          const b = await controller.bakeBuild(recs, want, KNURL_BAKE_SECONDS);
          return b.ok ? { ok: true, value: b } : b;
        }, slow);
        if (c.kind === 'cancel') return;
        if (c.kind === 'baked') {
          bakedCount = c.value.baked;
          bakedCached = !!c.value.cached;
          if (kind === 'step') bakedStep = c.value.step ?? null;
          else { mesh = c.value.mesh ?? mesh; if (bodyKind) full = c.value.mesh ?? full; if (asked.custom) showNotices([{ level: 'warn', key: 'knurl.exportMeshTol', params: { file: fileStem(d.name) } }]); }
        }
      }
      if (asked.custom && !bakedCount) {
        // meshed again at the asked tolerance: the kernel keeps the body, so the mesh on screen is not touched
        store.busy.value = true;
        try {
          const rep = await controller.exportMesh({ quality: asked.quality, ...(asked.chord_mm !== undefined ? { chord_mm: asked.chord_mm } : {}) });
          if (rep) {
            mesh = visibleMesh(rep.mesh, anyHidden ? rows : []);
            if (bodyKind) full = rep.mesh;
            showNotices([{ level: 'info', key: 'io.meshTol', params: { chord: +rep.chord.toPrecision(3) } }, ...(rep.chordRaised ? [{ level: 'warn' as const, key: 'io.chordRaised', params: { chord: +rep.chord.toPrecision(3) } }] : [])]);
          }
        } finally { store.busy.value = false; }
      }
      if (anyHidden && kind === 'step') store.notify(t('io.visibleStep'), 'warn');
      if (kind === 'stl') r = exportStl(mesh, d.name, true, refs);
      else if (kind === 'stl-ascii') r = exportStl(mesh, d.name, false, refs);
      else if (kind === 'urdf') {
        store.busy.value = true;
        try {
          const [overallMass, kernelData] = await Promise.all([
            controller.massProps().catch(() => null),
            controller.urdfData().catch(() => ({ componentMass: new Map(), faceGeo: new Map() })),
          ]);
          const urdfInput = buildUrdfInputFromDoc({
            doc: d as unknown as Parameters<typeof buildUrdfInputFromDoc>[0]['doc'],
            mesh: full,
            bodyRows: bakedCount ? [] : bodyRowsFor(false),
            visibleOnly: exportVisible,
            components: controller.components(),
            overallMass,
            componentMass: kernelData.componentMass,
            faceGeo: kernelData.faceGeo,
            refs,
          });
          r = await exportUrdf(urdfInput);
        } finally { store.busy.value = false; }
      }
      else if (bodyKind) {
        // a knurl-cut copy has other faces than the open part, so it goes out as a single body; otherwise the bodies keep their names and colours.
        // GLB carries the part appearance, per-face looks and surface textures as the viewport draws them (the Render dialog uses the same rows)
        let bodies = splitBodies(full, bakedCount ? [] : bodyRowsFor(false), d.name || fileStem(d.name), exportVisible);
        if (kind === 'glb' && !bakedCount) {
          const { rows: lookRows, faceLooks } = lookedRows(d);
          bodies = await withPreviewTextures(splitBodies(full, lookRows, d.name || fileStem(d.name), exportVisible, faceLooks), lookRows, onlineLibrary);
        }
        if (kind === '3mf') { store.busy.value = true; try { r = await exportThreeMf(bodies, d.name, refs); } finally { store.busy.value = false; } }
        else if (kind === 'stl-bodies') r = await exportStlBodies(bodies, d.name, refs);
        else if (kind === 'obj') r = exportObj(mesh, d.name, bodies, refs);
        else if (kind === 'usdz') r = exportUsdz(bodies, d.name, refs);
        else if (kind === 'html') r = exportHtmlViewer(bodies, d.name, refs);
        // a body with no look goes out as the viewport draws it (default colour, satin metal), not the writer's matte grey
        else r = exportGlb(bodies.map(withViewportDefaults), d.name, refs);
      }
      else if (kind === 'script') r = exportScript(d as never, d.name);
      else if (kind === 'dxf-sketch') r = exportSketchDxf(sketchToExport(), d.name);
      else if (kind === 'dxf-views') r = exportViewsDxf(controller.bodyEdges() as Array<{ pts: number[][] }>, controller.bodyBox(), d.name);
      else {
        store.busy.value = true;
        const stepColors = stepExportColors(bakedCount ? [] : bodyRowsFor(false), readBodyFields(d), controller.bodyLumpIndices());
        try { r = exportStep(bakedStep ?? (mesh ? await controller.exportStep(stepColors) : null), d.name); } finally { store.busy.value = false; }
      }
      if (r.file) await platform.saveFile(r.file.name, r.file.data, r.file.mime);
      showNotices(withPartialNotice(r, partialNames(d as unknown as DocLike, controller.components())));
      if (bakedCount && r.file) store.notify(t(bakedCached ? 'knurl.exportIncludedCached' : 'knurl.exportIncluded', { count: bakedCount, file: r.file.name }), 'info');
      // a cosmetic knurl that was not cut into the file (setting Off, the plain solid chosen, hidden bodies) is not in it: say so, and offer the real cut
      else if (recs.length && r.file) store.notify(t(hiddenMesh ? 'knurl.exportHidden' : 'knurl.exportWarn', { count: recs.length, file: r.file.name }), 'warn', { label: t('knurl.exportConvert'), run: () => { void convertCosmeticKnurls(); } });
    } catch (e) {
      const msg = (e as Error).message;
      // the kernel's refusal for a document with nothing to write: say what to do, not the raw code
      showNotices([msg.startsWith('stepNothingToExport') ? { level: 'error', key: 'io.stepNothing' } : { level: 'error', key: 'io.failed', params: { message: msg } }]);
    }
  };
  /** Open the Print Plate & Send to Slicer dialog with the current part's bodies. */
  const openPrintPlate = async () => {
    await controller.settled();
    const d = controller.document();
    if (!d) return;
    const full = controller.bodyFaces() ?? controller.bodyMesh();
    const refs = exportRefMeshesRef.current === 'included' ? refMeshBodies(meshesOf(d)) : [];
    const bodies = splitBodies(full, bodyRowsFor(false), d.name || fileStem(d.name), exportVisible) ?? [];
    const all = [...bodies, ...refs].filter((b) => b.positions.length >= 9);
    if (!all.length) { showNotices([{ level: 'error', key: 'io.noBody' }]); return; }
    const plateBodies: PlateBodyInput[] = all.map((b, i) => ({
      id: `body-${i}`,
      name: b.name || `Body ${i + 1}`,
      positions: b.positions,
      ...(b.color ? { color: b.color } : {}),
      ...(b.opacity !== undefined ? { opacity: b.opacity } : {}),
    }));
    setPrintPlateDlg({ bodies: plateBodies, partName: d.name });
  };
  /** Open the Render dialog with the visible bodies (as the GLB export makes them) and the current camera (see render/). */
  const openRender = async () => {
    await controller.settled();
    const d = controller.document();
    if (!d) return;
    const { rows: txRows, faceLooks } = lookedRows(d);
    // as the view shows it (hidden parts and bodies dropped, exploded / posed parts moved), with the looks and textures the viewport draws (embedded in the GLB)
    const kernel = await withPreviewTextures(splitBodies(renderMeshNow(d), txRows, d.name || fileStem(d.name), true, faceLooks), txRows, onlineLibrary);
    // reference meshes (SketchUp, STL, OBJ, GLB, 3MF) are drawn in the view: they go into the picture too, with their materials
    const bodies = [...kernel, ...refRenderBodies(meshesOf(d))];
    const input = renderInputOf(bodies, app.viewport?.cameraState(), app.viewport?.getUpAxis() ?? 'y', { width: host.current?.clientWidth ?? 0, height: host.current?.clientHeight ?? 0 }, d.name || 'part');
    if (!input) { showNotices([{ level: 'error', key: 'io.noBody' }]); return; }
    setRenderDlg(input);
  };
  /** Right-click a folder > Export: the bodies its features made or changed, as STEP, STL or a frozen .ckpart. */
  const exportFolder = async (name: string, ids: string[], format: FolderFormat) => {
    await controller.settled();   // an export is never made from a stored view
    const d = controller.document();
    if (!d) return;
    const plan = planFolderExport(d, name, ids, bodyRowsFor(false), controller.rollbackCount() !== null);
    if (!plan.ok) { store.notify(`${t(REFUSAL_KEYS[plan.reason].message, plan.params)} ${t(REFUSAL_KEYS[plan.reason].hint)}`, 'warn'); return; }
    store.busy.value = true;
    try {
      // the cosmetic knurls whose cylinder the folder holds are cut into the scratch copy the file is made from
      const mode = loadExportPrefs().knurl;
      const recs = mode === 'off' ? [] : readCosmeticKnurls((d as unknown as Record<string, unknown>).cosmeticKnurls);
      const bake = recs.length ? { recs, seconds: KNURL_BAKE_SECONDS, ...(mode === 'ask' ? { confirm: (n: number) => askKnurl(n) } : {}) } : undefined;
      if (bake) busyNote.value = t('knurl.exportBaking');
      let b = await controller.folderBuild(plan.doc, d, name, format, bake);
      if (!b.ok && b.bake) {
        if (b.bake.reason === 'cancelled') return;
        store.busy.value = false;
        const go = await failKnurl(b.bake.reason, b.message);
        store.busy.value = true;
        if (go === 'cancel') return;
        b = await controller.folderBuild(plan.doc, d, name, format);
      }
      if (!b.ok) { showNotices([{ level: 'error', key: 'io.folder.failed', params: { name, message: b.message } }]); return; }
      const stem = `${d.name} - ${name}`;
      const r = format === 'stl' ? exportStl(b.data as { positions: ArrayLike<number> }, stem, true) : format === 'step' ? exportStep(b.data as string, stem) : exportCkpart(await packText(b.data as string), stem);
      if (r.file) await platform.saveFile(r.file.name, r.file.data, r.file.mime);
      showNotices(r.notices);
      if (b.baked) store.notify(t('knurl.exportIncluded', { count: b.baked, file: r.file?.name ?? stem }), 'info');
      else if (b.left && r.file) store.notify(t('knurl.exportWarn', { count: b.left, file: r.file.name }), 'warn', { label: t('knurl.exportConvert'), run: () => { void convertCosmeticKnurls(); } });
      if (plan.shared) store.notify(t('io.folder.shared', { count: plan.shared }), 'info');
    } catch (e) {
      showNotices([{ level: 'error', key: 'io.failed', params: { message: userReason((e as Error).message) } }]);
    } finally { busyNote.value = null; store.busy.value = false; }
  };
  /** Right-click a folder > Move folder: one moveBody over every body the folder made (one undo step), previewed while the numbers are typed. */
  const moveFolder = (name: string, ids: string[]) => {
    const d = controller.document();
    const refs = d ? folderBodyRefs(d.features as never, ids) : [];
    if (!refs.length) { store.notify(t('app.folder.refuse.noBodies')); return; }
    setMoveDlg({ name, refs });
  };
  /** Right-click a folder a plugin made > Edit parameters: the form opens with the values of the run, and Update rebuilds the folder in place. */
  const folderRun = (name: string) => runOfFolder(controller.document() as never, name) as { plugin: string; generator: string; params: Values } | undefined;
  const editFolderRun = (name: string, ids: string[]) => {
    const rec = folderRun(name);
    const pid = rec?.plugin.replace(/@[^@]*$/, '') ?? '';
    const found = rec ? pluginRegistry.find(pid, rec.generator) : undefined;
    if (!rec || !found) { store.notify(t('plugin.editGone', { name })); return; }
    openPlugins();
    const sel: PluginSel = { pluginId: pid, generatorId: rec.generator, values: { ...defaultsOf(found.decl.params), ...rec.params }, edit: { group: name, ids } };
    setPluginWiz({ sel }); setPreviewHint(null);
    pluginPreview(sel, 0);
  };
  /** Right-click a folder > Move folder (drag): one moveBody over every body the folder made, selected in the tree with the positioning ball on it, so the whole folder drags in the view. */
  const moveFolderDrag = async (name: string, ids: string[]) => {
    const d = controller.document();
    const refs = d ? folderBodyRefs(d.features as never, ids) : [];
    if (!refs.length) { store.notify(t('app.folder.refuse.noBodies')); return; }
    const r = await timed(() => controller.commit(moveGroupOps(refs, [0, 0, 0]), 'move folder'));
    if (!r.ok) { store.notify(r.hints?.map((h) => h.hint).join('; ') || 'move failed'); return; }
    const all = controller.document()?.features ?? [];
    // a face still selected in the view would win: the ball would pull THAT face out like a push-pull. Clear the view's selection so it takes the Move.
    store.select([]);
    setSelectedId(String(all[all.length - 1].id));
    redraw((n) => n + 1);
    setTimeout(() => { const b = triRef.current; if (b && !b.on && b.canToggle()) b.toggle(); }, 200);   // after the selection has rendered
  };
  const moveDelta = (refs: Array<{ body: string }>, v: [number, number, number]) => moveGroupOps(refs, v);
  /** Right-click a folder > Extract: its features (with the variables they use) become a new document. */
  const extractFolder = async (name: string, ids: string[]) => {
    await controller.settled();
    const d = controller.document();
    if (!d) return;
    const rows = bodyRowsFor(false);
    const geo = planFolderExport(d, name, ids, rows, controller.rollbackCount() !== null);
    const plan = planExtract(d, name, ids, controller.rollbackCount() !== null, geo.ok ? geo.shared : 0);
    const refuse = (reason: ExtractRefusal, params: Record<string, string | number>) => store.notify(`${t(EXTRACT_KEYS[reason].message, params)} ${t(EXTRACT_KEYS[reason].hint)}`, 'warn');
    if (!plan.ok) { refuse(plan.reason, plan.params); return; }
    store.busy.value = true;
    try {
      const built = await controller.extractCheck(plan.part);
      if (!built.ok) { refuse('failed', { name, message: built.message }); return; }
      // a folder that stands alone gives back the bodies it made (a feature that acts on outside geometry without naming it does not)
      if (geo.ok && geo.shared === 0) {
        const want = await controller.folderBuild(geo.doc, d, name, 'step');
        if (want.ok && (built.volume === null || Math.abs(built.volume - want.volume) > VOLUME_TOLERANCE * want.volume)) { refuse('differs', { name, part: built.volume === null ? 0 : +built.volume.toFixed(3), folder: +want.volume.toFixed(3) }); return; }
      }
    } finally { store.busy.value = false; }
    guarded(async () => {
      await load(JSON.stringify(plan.part), { file: null });
      store.notify(t('io.extract.done', { name, count: plan.part.features.length, vars: plan.variables.length }));
      if (plan.shared) store.notify(t('io.extract.shared', { count: plan.shared }), 'info');
    });
  };
  // ---- files: save, save as, open by type, STEP, drop ----
  const finishSave = (r: Awaited<ReturnType<FileManager['save']>>, saved: PartDoc | null, written: PartDoc | null = saved) => {
    if (r.ok) {
      markClean(saved); if (mayClearAutosave(saved, controller.document())) autosaver.clear(); store.notify(t('files.saved', { file: r.file }), 'success'); redraw((n) => n + 1);
      // the view stored beside the file is keyed by the recipe as written (the part name chosen); only when nothing changed meanwhile
      const d = controller.document(), v = controller.viewData();
      if (d && v && d === saved) void keepSnapshot(viewCache, kernelBuild, { ...(written ?? d), name: r.partName }, v);
    }
    else if (!r.cancelled) store.notify(t('files.saveFailed', { message: userReason(r.message ?? '') }), 'error');
  };
  const doSave = async (saveAs: boolean) => {
    if (tabSet.active?.parent) { store.notify(t('asm.editpart.saveBlocked'), 'warn'); return; }
    const d = controller.document();
    if (!d) return;
    if (saveAs && files.needsNameDialog()) { setSaveAsOpen(true); return; }
    const v = controller.viewData();   // the view of this very document, taken before anything is awaited
    const out = withViewUp(d);
    finishSave(await files.save(out, { saveAs, onChanged: (name) => store.notify(t('files.changedElsewhere', { name }), 'warning'), thumbnail: await saveThumbs.forSave(d), ...embedOpt(embedNow(), v) }), d, out);
  };
  /** An imported part that seems to lie on its back (Z up in the Y-up view) is offered the Z-up view; nothing is rotated and nothing is offered otherwise. */
  const offerZUp = (mesh: Parameters<typeof seemsZUp>[0]) => {
    if (navPrefs.upAxis !== 'y' || !seemsZUp(mesh)) return;
    store.notify(t('files.import.zUp'), 'info', { label: t('files.import.zUp.action'), run: () => { changeNav({ upAxis: 'z' }); app.viewport?.fit(); } });
  };
  /** After a STEP import: remember the file, and offer Recognise features (beta) in a notice. Nothing runs until it is accepted. */
  const offerRecognise = (text: string, file: string, view: { mesh: { positions: ArrayLike<number> }; box: { min: number[]; max: number[] } }) => {
    lastStep.current = { text, name: partNameOf(file), positions: view.mesh.positions, box: view.box };
    store.notify(t('recog.offer', { name: file }), 'info', { label: t('recog.offer.action'), run: () => setRecogOpen(true) });
  };
  /** One Recognise features run: the recogniser (loaded on first use), the rebuild plan, and a check build that says whether it is the same solid. */
  const runRecognise = async (stage: (s: Stage) => void): Promise<Outcome> => {
    const s = lastStep.current;
    if (!s) throw new Error(t('recog.none'));
    let analysis;
    try { analysis = await analyseStep({ stepText: s.text, positions: s.positions, box: s.box }, recogniseInBrowser); }
    catch (e) { throw new Error(/dynamically imported|Failed to fetch|NetworkError|404/i.test(String((e as Error).message)) ? 'missing' : (e as Error).message); }
    if (!analysis.script) return { analysis, rebuilt: null };
    stage('checking');
    // scratch builds: nothing is loaded and the open part is untouched. The runner releases its build when it finishes, so the volume and the
    // validity are read at that moment, just before the release
    return rebuildDropping(analysis, async (code) => {
      let facts: Awaited<ReturnType<typeof controller.scratchFacts>> | null = null;
      const host = {
        load: async () => {}, edit: async () => ({ ok: true }), geometry: () => ({ mesh: null, edges: [], box: null }),
        build: (d: unknown, v?: unknown) => controller.scratchBuild(d as never, v as never),
        release: async () => { try { facts = await controller.scratchFacts({ mass: true, validate: true }); } catch { /* no read-back: reported below */ } await controller.scratchRelease(); },
        facts: (need: unknown) => controller.scratchFacts(need as never),
      };
      try {
        const r = await runScript(code, host as never, {}, {});
        if (r.errors.length) return { ok: false as const, line: r.errors[0].line, message: r.errors[0].message };
        const f = facts as Awaited<ReturnType<typeof controller.scratchFacts>> | null;
        if (!f || typeof f.volume !== 'number') return { ok: false as const, message: t('recog.verdict.noreadback') };
        return { ok: true as const, volume: f.volume, valid: f.valid === true };
      } catch (e) { return { ok: false as const, message: (e as Error).message }; }
    });
  };
  /** The recognised script as a new part (the imported one stays in its own tab). */
  const openRecognised = async (script: string) => {
    const step = lastStep.current;
    if (!step) return;
    const name = `${step.name} (features)`;
    const code = script.replace("part('From STEP')", `part(${JSON.stringify(name)})`);
    setRecogOpen(false);
    // The recognised steps are built on a scratch kernel (nothing is loaded yet), here in the tab that has the kernel: the new tab opens empty. They go into
    // one tree folder, so the whole rebuild switches on and off as one. The imported solid is added AFTER them as "Original (STEP)", a separate body, and starts switched OFF: a cut
    // applies to every body before it, and a cut across two solids lying exactly on each other fails ("the combine failed"), so what you add next must work. Its eye turns it on
    // to compare; the original is hidden only while a rebuild of the same volume is on (referenceBody.ts)
    const folder = t('recog.folder');
    const host = {
      load: async () => {}, edit: async () => ({ ok: true }), geometry: () => ({ mesh: null, edges: [], box: null }),
      build: (d: unknown, v?: unknown) => controller.scratchBuild(d as never, v as never), release: () => controller.scratchRelease(), facts: (need: unknown) => controller.scratchFacts(need as never),
    };
    const r = await runScript(code, host as never, {}, {});
    if (r.errors.length || !r.document) { store.notify(r.errors[0]?.message ?? 'recognise failed', 'error'); return; }
    const original = await partOfStep(step.text, name, ORIGINAL_BODY);
    const rebuilt = r.ops.map((o) => ({ ...(o.feature as Record<string, unknown>), group: folder }));
    const seq = Number((r.document as { seq?: unknown }).seq) || rebuilt.length + 1;
    const doc = {
      ...emptyPart(files.names.next()), ...(r.document as Record<string, unknown>),
      features: [...rebuilt, { ...(original.features[0] as unknown as Record<string, unknown>), id: `F${seq}`, body: ORIGINAL_BODY, suppressed: true }],
      blobs: { ...((r.document as { blobs?: Record<string, string> }).blobs ?? {}), ...(original as unknown as { blobs: Record<string, string> }).blobs },
      seq: seq + 1,
    };
    guarded(async () => { await load(JSON.stringify(doc), {}); app.viewport?.fit(); store.notify(t('recog.opened')); });
  };
  /** STEP text into a new part named after the file (view only, see files/stepImport.ts). */
  const importStepText = (text: string, file: string) => guarded(async () => {
    await load(JSON.stringify(blankPart(partNameOf(file))), { file: null });
    if (text.length >= PREVIEW_MIN_CHARS) {
      // a large assembly: the kernel's exact import does not finish on it, so it opens as a mesh-only preview (files/stepPreview.ts)
      store.notify(t('files.step.previewing', { name: file }));
      busyNote.value = t('files.step.importing');
      let p: Awaited<ReturnType<typeof controller.importStepPreview>>;
      try { p = await controller.importStepPreview(text); } finally { busyNote.value = null; }
      if (p.ok) { app.viewport?.fit(); store.notify(t('files.step.preview', { name: file, products: p.products, triangles: p.triangles.toLocaleString(), seconds: p.seconds, unmeshed: p.unmeshed ? t('files.step.unmeshed', { n: p.unmeshed }) : '' }), 'warn'); offerZUp(p.view.mesh); }
      else if (p.code !== 'cancelled') store.notify(t('files.step.failed', { name: file, message: userReason(p.message) }), 'error');
      return;
    }
    skpShown.current = null;
    const r = await controller.importStep(text, partNameOf(file));
    if (r.ok) {
      app.viewport?.fit(); store.notify(t('files.step.done', { name: file, faces: r.faces })); offerZUp(r.view.mesh); offerRecognise(text, file, r.view as never);
      // view only: Repair makes the file an editable part (the STEP text held by an importStep step) and adds Repair Part after it
      reportImport(file, r.parts, true, () => void repairAsPart(file, async () => text, r.parts));
    }
    else store.notify(t('files.step.failed', { name: file, message: userReason(r.message) }), 'error');
  });
  /** After an import: when a part is not a solid, a notice says what became of the parts and opens the import report. */
  const reportImport = (file: string, parts: ImportPart[], viewOnly: boolean, repair: () => void) => {
    if (!parts.length || allSolid(parts)) return;
    const open = () => setImportReport({ name: file, parts, viewOnly, repair: () => { setImportReport(null); repair(); } });
    store.notify(importSummary(parts, t), 'warn', { label: t('import.report.open'), run: open });
  };
  /** Repair Part on an importStep step of the open part: one undoable `repairPart` step after it; the notice says what it did. */
  const repairImport = async (target: string) => {
    const op = repairOp(target, controller.features());
    const res = await controller.commit([op as never], t('import.report.repair'));
    // a refused repair (nothing to repair, a bad gap) is not added: the edit is rejected with the kernel's reason
    if (!res.ok) {
      const e = (res.errors ?? []).find(([fid]) => fid === op.feature.id)?.[1];
      const detail = e?.params && typeof e.params.detail === 'string' ? e.params.detail : e?.code ?? res.schemaError ?? '';
      store.notify(t('import.repair.failed', { name: target, message: detail }), 'error');
      return;
    }
    const w = store.featureWarnings.value[op.feature.id];
    const rep = [w, ...(w?.all ?? [])].find((x) => x?.code === 'repairReport');
    const lines = parseRepairReport(rep?.params);
    const words = repairSummary(lines, t);
    words.forEach((line, i) => store.notify(line, lines[i].valid ? 'info' : 'warn'));
  };
  /** A view-only import made an editable part, then repaired: `step` gives the file as STEP (the original text, or the kernel's
   *  STEP of the imported bodies, surface bodies included). */
  const repairAsPart = async (file: string, step: () => Promise<string | null>, parts?: ImportPart[]) => {
    const text = await step();
    if (!text) { store.notify(t('import.repair.failed', { name: file, message: 'the import could not be written as STEP' }), 'error'); return; }
    await load(JSON.stringify(await partOfStep(text, partNameOf(file), file, parts ? stepImportAppearance(parts, 'F1') : undefined)), { file: null });
    await repairImport('F1');
  };
  /** A SolidWorks part into a new part named after the file: its feature history when the kernel can rebuild it, else an editable imported body (see files/sldprtImport.ts); when that cannot be built, the solid is shown view only as for STEP. */
  const importSldprtBytes = (bytes: Uint8Array, file: string) => guarded(async () => {
    const name = partNameOf(file);
    // the one import line (as for a SolidCraft file) from the first moment: the kernel's steps are named, the clock runs over all of them
    const tStart = Date.now();
    app.importTab = tabSet.activeId;
    importing.value = { name: file, startedAt: tStart, done: 0, total: 0, abort: () => {}, phase: 'reading', sldprt: true };
    let made: Awaited<ReturnType<typeof controller.sldprtPart>>;
    try {
      await load(JSON.stringify(blankPart(name)), { file: null, quiet: true });
      made = await controller.sldprtPart(bytes, name, (stage) => { importing.value = { name: file, startedAt: tStart, done: 0, total: 0, abort: () => {}, phase: 'reading', sldprt: stage }; });
    } catch (e) { importing.value = null; throw e; }
    if (made.ok) {
      // the finished part is rebuilt for the document next; the kernel counts its features there
      importing.value = { name: file, startedAt: tStart, done: 0, total: 0, abort: () => {}, phase: 'building', sldprt: true };
      try { if (await backToImportTab(file)) await load(JSON.stringify(made.part), { file: null, quiet: true }); else { store.notify(t('files.import.tabClosed', { name: file }), 'warn'); return; } } finally { importing.value = null; }
      app.viewport?.fit(); store.notify(made.history && made.historyInfo ? t(made.historyInfo.complete ? 'files.sldprt.history' : 'files.sldprt.historyPartial', { name: file, features: made.historyInfo.rebuilt, faces: made.faces, folder: HISTORY_FOLDER }) + (made.historyInfo.remainder ? ' ' + (made.historyInfo.remainder.from ? t('files.sldprt.stoppedAt', { from: made.historyInfo.remainder.from, steps: made.historyInfo.remainder.steps, reason: userReason(made.historyInfo.remainder.reason) }) : t('files.sldprt.stoppedPlain', { reason: userReason(made.historyInfo.remainder.reason) })) + (made.historyInfo.steps ? ' ' + t('files.sldprt.stepsOf', made.historyInfo.steps) : '') : '') + (made.historyInfo.kept ? ' ' + t('files.sldprt.kept', made.historyInfo.kept) : '') + (made.historyInfo.close ? ' ' + t('files.sldprt.close', { gap: made.historyInfo.close.gap, rebuilt: made.historyInfo.close.rebuilt, file: made.historyInfo.close.file }) : '') : made.historyNote ? t('files.sldprt.partWhy', { name: file, faces: made.faces, reason: userReason(made.historyNote) }) : made.noHistory ? t(made.noHistory.bodies > 1 ? 'files.sldprt.partNoHistoryN' : 'files.sldprt.partNoHistory', { name: file, faces: made.faces, bodies: made.noHistory.bodies }) : t('files.sldprt.part', { name: file, faces: made.faces })); offerZUp(made.view.mesh);
      reportImport(file, made.parts, false, () => void repairImport('F1'));
      return;
    }
    importing.value = null;
    const r = await controller.importSldprt(bytes, name);
    if (r.ok) {
      app.viewport?.fit(); store.notify(t('files.sldprt.done', { name: file, faces: r.faces }) + (made.code ? ' ' + t('files.sldprt.why', { reason: userReason(made.message || made.code) }) : '')); offerZUp(r.view.mesh);
      reportImport(file, r.parts, true, () => void repairAsPart(file, () => controller.importedStep(name)));
    }
    else store.notify(t('files.step.failed', { name: file, message: userReason(r.message) }), 'error');
  });
  /** A Fusion 360 file (.f3d, .f3z) into a new part named after the file. The kernel reads the bodies and writes them as STEP, and the part holds that as
   *  its first feature (as for a STEP file): the bodies are saved with the part, survive a switch to another tab and back, and later features can use them.
   *  When the part cannot be built the bodies are shown view only instead, with the reason. The notice says what came in (solids, surface bodies);
   *  the import report lists why a body is not a solid. */
  const importF3dBytes = (bytes: Uint8Array, file: string) => guarded(async () => {
    const name = partNameOf(file);
    await load(JSON.stringify(blankPart(name)), { file: null });
    const r = await controller.importF3d(bytes, name);
    if (!r.ok) { store.notify(t('files.step.failed', { name: file, message: userReason(r.message) }), 'error'); return; }
    const c = r.f3d ?? { bodies: 0, solids: 0, surfaces: 0, refused: 0, report: [] as string[] };
    const surfaces = c.surfaces + c.refused;
    const said = c.solids === 0 ? t('files.f3d.surfacesOnly', { name: file, surfaces, faces: r.faces }) : surfaces > 0 ? t('files.f3d.doneMixed', { name: file, solids: c.solids, surfaces, faces: r.faces }) : t('files.f3d.done', { name: file, solids: c.solids, faces: r.faces });
    // as a part: the kernel's STEP of what it read (surface bodies included), embedded as the first feature
    const step = await controller.importedStep(name);
    let asPart = false;
    if (step) {
      await load(JSON.stringify(await partOfStep(step, name, file, stepImportAppearance(r.parts, 'F1'))), { file: null });
      const bad = controller.buildErrors()[0];
      if (bad) {
        // the part did not build: show the bodies view only again, say why
        await load(JSON.stringify(blankPart(name)), { file: null });
        const again = await controller.importF3d(bytes, name);
        store.notify(t('files.step.featureFallback', { message: again.ok ? `${bad[0]}: ${bad[1].code ?? 'error'}` : again.message }), 'warn');
        if (!again.ok) return;
      } else asPart = true;
    }
    app.viewport?.fit(); offerZUp(r.view.mesh);
    store.notify(asPart ? (c.solids === 0 ? `${said} The bodies are saved with the part.` : said.replace(/ Imported bodies are view only and are not saved with the part\./, ' The bodies are saved with the part.')) : (c.solids === 0 ? `${said} They are view only and are not saved with the part.` : said));
    // the import report lists why a body is not a solid; Repair works on the part's import step, or on the shown bodies when they are view only
    reportImport(file, r.parts, !asPart, () => void (asPart ? repairImport('F1') : repairAsPart(file, () => controller.importedStep(name))));
  });
  /** An Autodesk Inventor part (.ipt) becomes a new part with its mapped parametric history or embedded B-rep fallback (see packages/ipt). */
  const importIptBytes = (bytes: Uint8Array, file: string) => guarded(async () => {
    const r = importIpt(bytes, partNameOf(file));
    if (!r.ok || !r.part.features.length) { store.notify(t('files.ipt.failed', { name: file, message: r.error ?? r.warnings[0]?.message ?? 'nothing to import' }), 'error'); return; }
    await load(JSON.stringify(r.part), { file: null });
    app.viewport?.fit();
    if (r.report.usedBrepFallback && r.report.recognizedCount === 0) store.notify(t('files.ipt.brep', { name: file, summary: r.report.summary }), r.warnings.length ? 'warn' : 'info');
    else if (r.report.fallbackCount > 0 || r.warnings.length > 0) store.notify(t('files.ipt.done', { name: file, features: r.report.recognizedCount, total: r.report.totalFeatures, summary: r.report.summary }), 'warn');
    else store.notify(t('files.ipt.clean', { name: file, total: r.report.totalFeatures }));
  });
  /** A SketchUp file into a new part named after the file (view only). The notice says what came in and, for a surface model that is not closed, that solid operations may not apply. */
  const importSkpBytes = (bytes: Uint8Array, file: string, hidden = false, orient: SkpOrient = skpOrient.current) => guarded(async () => {
    const name = partNameOf(file).replace(/\.skp$/i, '');
    await load(JSON.stringify(blankPart(name)), { file: null });
    const r = await controller.importSkp(bytes, name, skpImportOpts(orient, hidden));
    if (!r.ok) { store.notify(t('files.skp.failed', { name: file, code: r.code, message: userReason(r.message) }), 'error'); return; }
    app.viewport?.fit();
    skpOrient.current = r.up;   // the last choice stays for the next file of this session
    const shown = { bytes, file, hidden };
    skpShown.current = shown;
    // "Flip orientation" re-imports this file with the next orientation (same hidden-geometry choice); a stale notice does nothing once another model is shown
    const flip = () => { if (skpShown.current === shown && controller.importedLook()) importSkpBytes(bytes, file, hidden, nextSkpOrient(skpOrient.current)); };
    for (const n of skpNotices(r.summary, { file, up: r.up, hidden }, t, { flip, showHidden: () => importSkpBytes(bytes, file, true, skpOrient.current) })) store.notify(n.text, n.level, n.action);
    reportImport(file, r.parts, true, () => void repairAsPart(file, () => controller.importedStep(name)));
  });
  /** A SketchUp file added to the open part as a reference mesh (the default): per-face colours and translucency kept, saved with the part, drawn on like an STL.
   *  `replaceId`: the mesh to swap for a new read of the same file (Show hidden geometry), keeping where the user put it. */
  const importSkpMesh = async (bytes: Uint8Array, file: string, hidden = false, replaceId?: string) => {
    if (!controller.document()) { store.notify(t('mesh.noDoc'), 'warn'); return; }
    store.notify(t('mesh.import.reading', { name: file }));
    const name = partNameOf(file).replace(/\.skp$/i, '') || 'SketchUp';
    const r = await controller.readSkp(bytes, name, { hidden, maxFaces: SKP_MESH_MAX_FACES });
    if (!r.ok) { store.notify(t('files.skp.failed', { name: file, code: r.code, message: userReason(r.message) }), 'error'); return; }
    try {
      const have = meshesOf(controller.document());
      const old = replaceId ? have.find((m) => m.id === replaceId) : undefined;
      const up = old ? orientOf(old.rot) ?? skpOrient.current : skpOrient.current;
      const { rec: made, summary } = skpMeshRecord(r, { id: old?.id ?? nextMeshId(have), name, up });
      const rec: MeshRec = old ? { ...made, name: old.name, pos: old.pos, rot: old.rot, scale: old.scale, opacity: old.opacity, visible: old.visible, wire: old.wire } : made;
      controller.setUndoableExtra(MESH_KEY, old ? have.map((m) => (m.id === old.id ? rec : m)) : [...have, rec]);
      refreshMeshes(true);
      void warmPackCache(controller.document()).then(() => redraw((n) => n + 1));
      const shown = { bytes, file, hidden, meshId: rec.id };
      skpShown.current = shown;
      const cur = orientOf(rec.rot) ?? up;
      skpOrient.current = cur;
      for (const n of skpNotices(summary, { file, up: cur, hidden, mesh: rec.tris }, t, { flip: () => { if (skpShown.current === shown) flipSkpMesh(rec.id); }, showHidden: () => { void importSkpMesh(bytes, file, true, rec.id); } })) store.notify(n.text, n.level, n.action);
      redraw((n) => n + 1);
    } catch (e) { store.notify(t('mesh.failed', { name: file, reason: (e as Error).message }), 'error'); }
  };
  /** Flip orientation of a SketchUp mesh: its rotation goes to the next of upright, as in the file, upside down. One undo step. */
  const flipSkpMesh = (id: string) => {
    const list = meshesOf(controller.document());
    const m = list.find((x) => x.id === id);
    if (!m) return;
    const next = nextSkpOrient(orientOf(m.rot) ?? skpOrient.current);
    skpOrient.current = next;
    saveMeshes(list.map((x) => (x.id === id ? { ...x, rot: [...SKP_ROT[next]] as [number, number, number] } : x)));
    store.notify(next === 'y' ? t('files.skp.orient.y') : next === 'z' ? t('files.skp.orient.z') : t('files.skp.orient.yFlip'));
  };
  /** A STEP file as a part whose first feature is the solid (`importStep`, the text embedded in the part): saved with it, rebuilt on open, usable by later
   *  features. When the part cannot be built the solid is shown view only instead, with the reason. */
  const importStepFeature = (text: string, file: string) => guarded(async () => {
    const name = partNameOf(file);
    await load(JSON.stringify(blankPart(name)), { file: null });
    const r = await controller.importStep(text, name);   // the read and the report (faces, parts, what is not a solid)
    if (!r.ok) { store.notify(t('files.step.failed', { name: file, message: userReason(r.message) }), 'error'); return; }
    const part = await partOfStep(text, name, file, stepImportAppearance(r.parts, 'F1'));
    await load(JSON.stringify(part), { file: null });
    const bad = controller.buildErrors()[0];
    if (bad) {
      // the part did not build: keep the view-only solid on screen, say why
      const reason = `${bad[0]}: ${bad[1].code ?? 'error'}`;
      await load(JSON.stringify(blankPart(name)), { file: null });
      const again = await controller.importStep(text, name);
      store.notify(t('files.step.featureFallback', { message: again.ok ? reason : again.message }), 'warn');
      if (again.ok) app.viewport?.fit();
      return;
    }
    app.viewport?.fit();
    store.notify(t('files.step.feature', { name: file, faces: r.faces })); offerZUp(r.view.mesh); offerRecognise(text, file, r.view as never);
    reportImport(file, r.parts, false, () => void repairImport('F1'));
  });
  /** File menu "Rotate imported model": the shown SketchUp model again, in the next orientation. */
  const rotateSkp = () => {
    const k = skpShown.current;
    if (k?.meshId) { flipSkpMesh(k.meshId); return; }
    if (k && controller.importedLook()) importSkpBytes(k.bytes, k.file, k.hidden, nextSkpOrient(skpOrient.current));
  };
  /** A scratch session on the part built so far (only the rebuild: verify() also meshes and validates the whole body, which on a big file takes minutes per question; the kernel keeps the earlier states, so each question after the first costs a fraction of a second). */
  const importSession = async (partBefore: unknown, tag = 'solidcraft-import') => {
    const transport = await kernelRouter.transport();
    const r = await transport.request({ type: 'regen', tag, part: partBefore, opts: { noView: true } });
    if (r.trap || !r.ok) throw new Error(String(r.trap ?? r.error ?? 'the kernel could not rebuild the part'));
    return new Session(partBefore as unknown as PartDoc, transport, 'import', tag);
  };
  /** A FreeCAD file becomes a new part with the mapped features; what could not be mapped is listed in a notice (see packages/fcstd). */
  const importFcstdBytes = (bytes: Uint8Array, file: string) => guarded(async () => {
    // the kernel names the edges and faces FreeCAD's stored shapes point at (fillets, chamfers, Thickness, Draft, up to face, sketches on faces); a feature it cannot find them for is left out and listed
    const r = await resolveReferences(await importFcstd(bytes, partNameOf(file)), fcstdResolvers((partBefore) => importSession(partBefore)));
    if (!r.part.features.length) { store.notify(t('files.fcstd.failed', { name: file, message: r.warnings[0]?.message ?? 'nothing to import' }), 'error'); return; }
    await load(JSON.stringify(r.part), { file: null, quiet: true });
    app.viewport?.fit();
    const total = r.steps.length + r.skipped.length;
    if (r.warnings.length) store.notify(t('files.fcstd.done', { name: file, features: r.steps.length, total, warnings: r.warnings.length, first: `${r.warnings[0].object}: ${r.warnings[0].message}` }), 'warn');
    else store.notify(t('files.fcstd.clean', { name: file, total }));
  });
  /** A Python CAD program (Sand3D style) becomes a part or an assembly; the program is read, never run. What could not be built is listed in the notice and in the full report. */
  const importPyCadText = (text: string, file: string) => guarded(async () => {
    if (!looksLikePyCad(text)) { store.notify(t('files.pycad.notCad', { name: file }), 'warn'); return; }
    let r: ReturnType<typeof importPyCadWithPreview>;
    const tRead = performance.now();
    try { r = importPyCadWithPreview(text, partNameOf(file.replace(/\.py$/i, ''))); } catch (e) { store.notify(t('files.pycad.failed', { name: file, message: e instanceof PyError ? `line ${e.line}: ${e.message}` : e instanceof RangeError ? 'a function calls itself without end, or the program nests too deeply' : 'the program could not be read' }), 'error'); return; }
    if (!(r.part.features as unknown[]).length) { store.notify(t('files.pycad.failed', { name: file, message: 'nothing in the program could be built with the shapes this app supports yet' }), 'error'); return; }
    // the program travels with the part, so the code editor can rerun it after an edit and apply only what changed
    (r.part as Record<string, unknown>).script = text; (r.part as Record<string, unknown>).scriptLang = 'sand3d';
    // a big program: the rough picture made from the program is shown at once and the kernel builds the exact solids behind it (see files/pycadPreview.ts)
    const bodies = bodyCount(r.part), pv = r.preview;
    const preview = pv.triangles > 0 && wantPyPreview(bodies, location.search, storedPyPreview());
    (window as unknown as { __pycadLines?: Record<string, number> }).__pycadLines = r.lines;
    let shown: boolean;
    // one calm notice per import (files/pycadNotice.ts): a short headline, amber only for a real problem; the full list is behind Details
    const parts = (r.part.features as Array<{ type: string }>).filter((f) => f.type === 'insertPart').length || 1;
    const notes: PyImportNotes = { name: file, parts, bodies: bodiesMade(r.part), built: r.report.built.length, skipped: r.report.skipped, notes: r.report.notes };
    const tell = (n: PyImportNotes): void => {
      const msg = pyImportNotice(n, t);
      store.notify(msg.text, msg.level, { label: t('files.pycad.toast.open'), run: () => setPyNotes(n) }, msg.level === 'info' ? { ttl: 8000 } : undefined);
    };
    // said besides the calm headline (amber): a program made lighter to fit the view, shapes the program never combines
    const warnExtra = (): void => {
      if (r.report.lighter) store.notify(t('files.pycad.lighter', { name: file }), 'warn');   // the full note (step, triangles before and after) stays in the report
      const unused = r.report.notes.find((n) => n.includes('were made but not used'));
      if (unused) store.notify(t('files.pycad.unused', { name: file, note: unused }), 'warn');
    };
    if (preview) {
      const started = Date.now();
      const mine = { name: file, bodies, parts: Math.max(1, pv.parts.length), startedAt: started };
      pyPreview.value = mine;
      const okLoad = await load(JSON.stringify(r.part), { file: null, quiet: true, preview: previewViewData(pv) });
      shown = okLoad;
      if (!okLoad || !controller.isCached()) pyPreview.value = null;   // the picture was not taken: the part was built the usual way
      if (pyPreview.value === mine) {   // (not when a stored view of the exact part was shown instead)
        (window as unknown as { __pycadPreview?: unknown }).__pycadPreview = { firstMs: Math.round(performance.now() - tRead), triangles: pv.triangles, bodies: pv.bodies, parts: pv.parts.length, box: pv.box, tolerance: pv.tolerance, notes: pv.notes };
        // no notice while the preview shows: the chip and the banner say it is a preview; the one notice comes when the exact solids are there (or failed)
        void controller.settled().then(() => {
          if (pyPreview.value !== mine) return;   // another part was opened meanwhile
          const why = controller.realBuildFailure();
          const seconds = ((Date.now() - started) / 1000).toFixed(1);
          const done: PyImportNotes = { ...notes, preview: why ? { bodies: pv.bodies, triangles: pv.triangles, failed: why } : { bodies: pv.bodies, triangles: pv.triangles, seconds } };
          if (why) { pyPreview.value = { ...mine, failed: why }; store.notify(t('files.pycad.preview.failed', { name: file, reason: why }), 'error', { label: t('files.pycad.toast.open'), run: () => setPyNotes(done) }); }
          else { pyPreview.value = null; rememberView(); tell(done); }
          (window as unknown as { __pycadPreview?: Record<string, unknown> }).__pycadPreview = { ...(window as unknown as { __pycadPreview?: Record<string, unknown> }).__pycadPreview, exactMs: Date.now() - started, failed: why, exactBox: why ? null : controller.bodyBox(), exactTriangles: why ? null : store.facts.value.triangles };
          redraw((n) => n + 1);
        });
        app.viewport?.fit();
        warnExtra();
        (window as unknown as { __pycadReport?: string }).__pycadReport = reportText(r.report);
        return;
      }
    } else shown = await load(JSON.stringify(r.part), { file: null, quiet: true });
    // the program was read but the view could not be made: the general notice says only that it failed, this one what the importer knows about why
    if (!shown) { (window as unknown as { __pycadReport?: string }).__pycadReport = reportText(r.report); const k = Math.round((r.report.triangles ?? 0) / 1000); store.notify(k > 0 ? t('files.pycad.viewFailed', { name: file, built: r.report.built.length, triangles: k >= 1000 ? t('files.pycad.million', { n: Math.round(k / 100) / 10 }) : t('files.pycad.thousand', { n: k }) }) : t('files.pycad.viewFailedNoCount', { name: file, built: r.report.built.length }), 'error'); return; }
    app.viewport?.fit();
    tell(notes);
    warnExtra();
    (window as unknown as { __pycadReport?: string }).__pycadReport = reportText(r.report);
  });
  /** An AEC / industrial surface file (.ifc, .3dm, .dwg, .rvt) becomes a new part with its features, storeys/layers, colours and meshes. */
  const importAecBytes = (bytes: Uint8Array, file: string) => guarded(async () => {
    const r = importAec(bytes, file);
    if (r.error || (!r.part.features.length && !r.meshes.length)) {
      store.notify(t('files.aec.failed', { name: file, message: r.error ?? r.warnings[0]?.message ?? 'nothing to import' }), 'error');
      return;
    }
    await load(JSON.stringify(r.part), { file: null });
    refreshMeshes(true);
    app.viewport?.fit();
    if (r.warnings.length) store.notify(t('files.aec.done', { name: file, format: r.format.toUpperCase(), elements: r.elementCount, features: r.part.features.length, warnings: r.warnings.length, first: `${r.warnings[0].object}: ${r.warnings[0].message}` }), 'warn');
    else store.notify(t('files.aec.clean', { name: file, format: r.format.toUpperCase(), elements: r.elementCount, features: r.part.features.length }));
  });
  /** The kernel's answers for the importer (which edge, face or rim is at a position): the part built so far is regenerated on a scratch tag of its own, so the open part is untouched. */
  const scResolvers = kernelResolvers((partBefore) => importSession(partBefore));
  /** The kernel's answers about the original solid of a converted file: its STEP read to the right body, and the volume the operations of the file have to rebuild. */
  const scStep = kernelStepTools(() => kernelRouter.transport());
  /** Open a component's own part in a tab of its own (next to the assembly's); Done writes it back into the assembly, Cancel just closes the tab. */
  const editComponent = (id: string) => {
    const asm = controller.document() as unknown as PartDoc | null;
    const f = asm?.features.find((x) => x.id === id) as (Record<string, unknown> & { part?: PartDoc; name?: string }) | undefined;
    if (!asm || !f?.part) { store.notify(t('asm.editpart.missing'), 'warn'); return; }
    const parentId = tabSet.activeId;
    const part = String(f.name ?? f.part.name ?? id), asmName = String(files.partName ?? asm.name ?? t('app.part.unnamed'));
    const existing = tabSet.tabs.find((x) => x.parent?.tabId === parentId && x.parent.featureId === id);
    if (existing) { void switchTab(existing.id); return; }   // already open: go to it
    void (async () => {
      if (!(await addTab())) return;
      tabSet.active!.parent = { tabId: parentId, featureId: id, part, asm: asmName };
      await load(JSON.stringify(f.part), { file: null });
      redraw((n) => n + 1);
    })();
  };
  /** Close the component's tab and go back to its assembly; `commit` first writes the edited part into the assembly (one undo step there). */
  const finishEditingPart = async (commit: boolean) => {
    const child = tabSet.active;
    const ctx = child?.parent;
    if (!child || !ctx) return;
    const owner = tabSet.get(ctx.tabId);
    if (commit && owner) {
      const edited = controller.document() as unknown as PartDoc | null;
      if (!edited) return;
      const r = await owner.controller.edit([{ op: 'set', id: ctx.featureId, path: 'part', value: JSON.parse(JSON.stringify(edited)) }], 'edit part');
      if (!r.ok) { store.notify(t('asm.editpart.rejected', { part: ctx.part, asm: ctx.asm }), 'error'); return; }
    }
    await leaveEditing();
    tabSet.remove(child.id);
    if (owner) tabSet.activate(owner.id); else if (!tabSet.active && tabSet.tabs[0]) tabSet.activate(tabSet.tabs[0].id);
    await showActive();
    store.notify(t(commit ? 'asm.editpart.back' : 'asm.editpart.cancelled', { asm: ctx.asm, part: ctx.part }));
  };
  /** A SolidCraft file becomes a new part with the features that map; the notice says what did not, and a feature that could not be mapped stays as a suppressed placeholder (see packages/solidcraft). */
  const importSolidcraftBytes = (bytes: Uint8Array, file: string) => guarded(async () => {
    const name = file.replace(/\.(solidcraft|sc)$/i, '');
    if (importing.value) { store.notify(t('files.solidcraft.failed', { name: file, message: 'another import is still running' }), 'warn'); return; }
    // shown at once: a big file takes minutes, and the page would otherwise look as if nothing had happened
    const ctl = new AbortController();
    const tStart = Date.now();
    app.importTab = tabSet.activeId;
    importing.value = { name: file, startedAt: tStart, done: 0, total: 0, abort: () => ctl.abort(), phase: 'reading' };
    const prog = startProgress(0, 'reading', 0);   // the same line in the Console drawer, updated in place
    let r: Awaited<ReturnType<typeof importSolidcraft>>;
    try {
      r = await importSolidcraft(bytes, name, { ...scResolvers, ...scStep, signal: ctl.signal, onProgress: (done, total) => { prog.count(done, total); importing.value = { name: file, startedAt: tStart, done, total, abort: () => ctl.abort(), phase: 'reading' }; } });
    } catch (e) {
      prog.end(); importing.value = null;
      store.notify(t('files.solidcraft.failed', { name: file, message: userReason((e as Error).message) }), 'error');
      return;
    }
    prog.end();
    if (r.refused === 'cancelled') { importing.value = null; store.notify(t('files.solidcraft.cancelled', { name: file }), 'warn'); return; }
    if (!r.part) { importing.value = null; store.notify(t('files.solidcraft.failed', { name: file, message: r.refused ?? 'nothing to import' }), 'error'); return; }
    // the finished part is rebuilt in the kernel next: with thousands of features that is minutes, so the overlay stays up with its own line and the seconds
    const tRead = Date.now();
    importing.value = { name: file, startedAt: tStart, done: 0, total: 0, abort: () => {}, phase: 'building' };
    try { if (!(await backToImportTab(file))) { store.notify(t('files.import.tabClosed', { name: file }), 'warn'); return; } await load(JSON.stringify(r.part as ScPart), { file: null }); } finally { importing.value = null; }
    store.notify(importTimingsLine(t, file, r.timings, tRead - tStart, Date.now() - tRead));
    // their app hides a sketch and a plane once a feature uses it: only the model is shown, as there (a view setting, not in the part)
    lookStore.hidden.value = { body: false, ids: (r.part.features as Array<{ type: string; id: string }>).filter((x) => x.type === 'sketch' || x.type === 'sketch3d' || x.type === 'plane' || x.type === 'helix').map((x) => x.id) };
    app.viewport?.fit();
    const total = r.rows.length - r.summary.skipped;
    const bad = r.rows.filter((x) => x.status === 'unsupported');
    if (bad.length) store.notify(t('files.solidcraft.done', { name: file, converted: r.summary.converted, total, first: `${bad[0].name}: ${bad[0].reason}`, more: bad.length > 1 ? ` (and ${bad.length - 1} more)` : '' }), 'warn');
    else store.notify(t('files.solidcraft.clean', { name: file, total }));
    // each kind of note says what it is: a dropped sketch constraint, a cut that could remove a whole body, or anything else in its own words
    for (const line of importNoteLines(t, file, r.rows)) store.notify(line, 'warn');
  });
  /** Open a file by what it is: a part, STEP, DXF, SVG, FreeCAD or SolidCraft; anything else gets a notice. `bytes` reads binary files. */
  const openByKind = (name: string, read: () => Promise<string>, kind: DropKind, bytes?: () => Promise<Uint8Array>, mtl?: () => Promise<string>, buffers?: () => Promise<Record<string, Uint8Array>>) => {
    if (kind === 'pycad') { void read().then((text) => importPyCadText(text, name)); return; }
    if (kind === 'fcstd') { if (bytes) void bytes().then((b) => importFcstdBytes(b, name)); return; }
    if (kind === 'ifc' || kind === '3dm' || kind === 'dwg' || kind === 'rvt') { if (bytes) void bytes().then((b) => importAecBytes(b, name)); return; }
    if (kind === 'f3d') { if (bytes) void bytes().then((b) => importF3dBytes(b, name)); return; }
    if (kind === 'ipt') { if (bytes) void bytes().then((b) => importIptBytes(b, name)); return; }
    if (kind === 'solidcraft') { if (bytes) void bytes().then((b) => importSolidcraftBytes(b, name)); return; }
    if (kind === 'skp') { if (bytes) void bytes().then((b) => setKindDlg({ kind: 'skp', name, bytes: b, hidden: false })); return; }
    if (kind === 'sldprt') { if (bytes) void bytes().then((b) => importSldprtBytes(b, name)); return; } if (kind === 'sldasm') { if (bytes) openAssembly(name, bytes, buffers, { pick: () => platform.openFiles({ accept: ['.sldprt'] }), load: (text) => guarded(async () => { await load(text, { file: null, quiet: true }); app.viewport?.fit(); }), notify: (m, k) => store.notify(m, k) }); return; }
    if (kind === 'part') guarded(async () => { app.loadsRunning++; try { await load(await read(), { file: name }); } finally { app.loadsRunning--; } });   // the file is read inside the lock: a tab added while it is read would take the part
    else if (kind === 'step') void read().then((text) => setKindDlg({ kind: 'step', name, text, hidden: false }));
    else if (kind === 'dxf') void read().then((text) => { if (controller.sketchDraft()) void importDxfIntoSketch(controller, text).then((r) => { showNotices(r.notices); viewTick((n) => n + 1); if (r.ok) app.viewport?.fit(); }); else sketchFromDxfText(text); });
    else if (kind === 'svg') void read().then((text) => { if (controller.sketchDraft()) void importSvgIntoSketch(controller, text).then((r) => { showNotices(r.notices); viewTick((n) => n + 1); if (r.ok) app.viewport?.fit(); }); else sketchFromSvgText(text); });
    else if (kind === 'stl' || kind === 'obj' || kind === 'glb' || kind === '3mf') { if (bytes) void bytes().then((b) => importStlBytes(b, name, kind, mtl, buffers)); }
    else store.notify(t('files.drop.unknown', { name }), 'error');
  };
  // A file the agent asked to open (app_open_asset): the same importers as a drop, awaited. A part, STEP or SolidCraft file opens in a new tab
  // (the user's part stays as it is); a mesh is added to the open part as a reference mesh. A failure throws, so the agent hears it.
  agentLink.setAssetOpener(async (a) => {
    if (a.kind === 'part') {
      let ok = false;
      await guarded(async () => { ok = await load(new TextDecoder().decode(a.bytes), { file: a.name }); });
      if (!ok) throw new Error('the part did not open');
    } else if (a.kind === 'step') await importStepFeature(new TextDecoder().decode(a.bytes), a.name);
    else if (a.kind === 'solidcraft') await importSolidcraftBytes(a.bytes, a.name);
    else {
      if (!controller.document()) throw new Error('open a part first: a mesh is added to the open part');
      const kind = a.kind as MeshKind;
      const r = await probeMesh(kind, a.bytes);
      if (!r.ok) throw new Error('message' in r ? String(r.message) : t(('mesh.err.' + r.code) as never));
      const have = meshesOf(controller.document());
      const unit: StlUnit = a.unit === 'mm' || a.unit === 'cm' || a.unit === 'm' || a.unit === 'in' ? a.unit : r.probe.unitFixed ?? guessUnit(r.probe.size);
      const { rec } = await buildMeshRecord(kind, a.bytes, a.name, unit, have, null);
      controller.setUndoableExtra(MESH_KEY, [...have, rec]);
      refreshMeshes(true); redraw((n) => n + 1);
    }
  });
  const openSeveral = (list: PickedDoc[]) => openMany(list, {
    noRoom: () => { const full = tabSet.full() && !activeIsBlank(); if (full) store.notify(t('tabs.limit'), 'warn'); return full; },
    openPart: (text, name) => guarded(async () => { app.loadsRunning++; try { await load(await text(), { file: name }); } finally { app.loadsRunning--; } }),
    importStep: importStepFeature, importSolidcraft: importSolidcraftBytes,
  });
  const dropFiles = (list: File[]) => {
    const plan = planDrop(list.map((f) => f.name));
    if (plan.action === 'none') return;
    if (plan.action === 'multiple') { store.notify(t('files.drop.one'), 'warn'); return; }
    if (plan.action === 'many') { void openSeveral(list.map((f) => ({ name: f.name, text: () => fileText(f), bytes: async () => new Uint8Array(await f.arrayBuffer()) }))); return; }
    const main = list.find((f) => f.name === plan.name) ?? list[0];
    const mtlFile = plan.mtl ? list.find((f) => f.name === plan.mtl) : undefined;
    const bins = plan.bins?.length ? async () => Object.fromEntries(await Promise.all(list.filter((f) => plan.bins?.includes(f.name)).map(async (f) => [f.name, new Uint8Array(await f.arrayBuffer())] as const))) : undefined;
    openByKind(plan.name, () => fileText(main), plan.kind, async () => new Uint8Array(await main.arrayBuffer()), mtlFile ? () => fileText(mtlFile) : undefined, bins);
  };
  const openRecent = (e: RecentEntry) => {
    setSamples(null);
    if (e.kind === 'sample') { guarded(async () => { const r = await fetch(e.url ?? ''); await load(await r.text(), { file: null }); files.noteSample(e.id, e.name, e.url ?? ''); }); return; }
    guarded(async () => {
      const r = await files.reopen(e);
      if (r.ok) await load(r.text, { keep: true });
      else store.notify(t(r.reason === 'noHandle' ? 'files.recent.noHandle' : r.reason === 'denied' ? 'files.recent.denied' : 'files.recent.gone', { name: e.name }), 'warn');
    });
  };
  // A thread on each selected cylindrical face (one edit, so one undo step), the size nearest to the first face's diameter, then the Thread editor opens on them.
  const addThread = async (faces: string[]) => {
    // a face that is a copy made by a pattern already carries the thread of its source: edit that one instead of adding another
    const followed = followedFaces(faces, controller.threadsNow() as ThreadEntry[]);
    const copies = Object.keys(followed);
    if (copies.length) {
      const src = followed[copies[0]];
      store.notify(t('app.thread.followed', { face: copies[0], id: src }), 'info');
      faces = faces.filter((f) => !followed[f]);
      if (!faces.length) { startEditing(src); return; }
    }
    const cyls = cylindersOfFaces(faces, controller.bodyEdges());
    const rows = await controller.threadSizes('metric').catch(() => []);
    const ops = cyls && rows.length ? threadOpsForFaces(cyls, rows) : null;
    if (!ops) { store.notify(t('app.thread.noTable'), 'error'); return; }
    await createFeature(ops);
  };

  return {
    addTab,
    addThread,
    answerKnurl,
    anyDirty,
    applySelection,
    beginPlanePick,
    boxOn,
    canExport,
    check,
    chooseAutoPick,
    chooseEmbed,
    chooseKnurl,
    closeTab,
    doSave,
    dropFiles,
    edit,
    editComponent,
    editFolderRun,
    embedFor,
    embedMode,
    embedNow,
    embedOpt,
    exportAs,
    exportFolder,
    extractFolder,
    finishEditingPart,
    finishSave,
    folderRun,
    gotoStep,
    guarded,
    guardedAll,
    hideSelected,
    hideTarget,
    importDxf,
    importSkpBytes,
    importSkpMesh,
    importStepFeature,
    importStepText,
    importSvg,
    inspect,
    isDirty,
    load,
    markClean,
    moveDelta,
    moveFolder,
    moveFolderDrag,
    openByKind,
    openSeveral,
    openDrawer,
    openInspect,
    openPrintPlate,
    openRecent,
    openRecognised,
    openRender,
    planeLabel,
    repairImport,
    restoreSession,
    revealLeft,
    rotateSkp,
    runRecognise,
    selectedFace,
    selectedPlaneFeature,
    setFilter,
    setLeftTab,
    setMode,
    settleSketch,
    showNotices,
    showWarning,
    sketchAtOffset,
    sketchFromDxf,
    sketchFromSvg,
    sketchHere,
    sketchHereTip,
    switchTab,
    tabDirty,
    toggleBox,
    toggleDrawer,
    toggleLeftPanel,
    toggleProjection,
    toggleSheet,
  };
}
