// The state and effects at the top of App: every useState/useRef/useMemo/useEffect the workspace
// needs, in the same order and at the same position (the hook is called first in App, so the hook
// order and the effect order are unchanged from the inline code). The state block refers to a few
// values owned by hooks that run after it; those are read through a late-bound object from the
// callbacks and effects that run after the owning hook has filled it.
import { nextSlot, pickedSide, placeSide, toSlots } from './boundarySlots';
import { thickenGroup, thickenMade, thickenSurfaceOf, thickenSurfaces, toggleSurface } from './thickenRules';
import { setPlaneUp, type PlaneId } from './planeNames';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { effect } from '@preact/signals-core';
import { locale as localeSignal } from '@kit/i18n';
import { MODE_FILTER, type DisplayLayer } from '@kit/store';
import { Viewport } from '@kit/viewport';
import { tangentChainOn, chainSelection } from './roundChain';
import { edgePolylines, refLight, type RefWorld } from './refHover';
import { faceNames, pickValue, LIST_PATHS } from './featureCommands';
import { selectionInField } from './listPick';
import { type TypedPoint, type FieldSpec, type PanelSpec, type ToolOutput, type FreeItem, type Suggestion } from '@kit/sketch';
import type { UpAxis, ViewBody } from '@kit/viewport';
import { type HistoryFilter, type SheetSnap } from '@kit/ui';
import { type IconSet } from '@kit/ui';
import { type ViewEdge } from './controller';
import { watchSafeInsets } from './safeInsets';
import { viewportContentRev, startDismissed } from './startContent';
import { newBreakage, type DiagRoot, type Diagnosis } from './errorSummary';
import { previewChecking } from './previewState';
import { type PlateBodyInput } from './printPlate';
import { type RenderInput } from './render/renderInput';
import { photoPreviewOn } from './render/photoSettings';
import { MESH_QUALITIES, type MeshQuality } from './ExportMenu';
import { editSummaries } from './timelineDiff';
import { type SampleEntry } from './LibraryDialog';
import { loadExportPrefs, saveExportPrefs, type ExportPrefs } from './exportPrefs';
import { SKP_DEFAULT_ORIENT, type SkpOrient } from './files/skpImport';
import { createSaveThumbs } from './files/saveThumb';
import { whenIdle } from './library/thumbs';
import { type Autosave } from './files/autosave';
import { type PyImportNotes } from './files/PyImportNotesDialog';
import { type ImportPart } from './files/importReport';
import { sketchesToHide } from './sketchAutoHide';
import { suggestMates, blockedMates } from './assembly/mateSuggest';
import { mateEditorOpen } from './assembly/state';
import { mateFeature, newDraft, draftProblem } from './assembly/mateKinds';
import { pyPreview } from './files/pycadPreview';
import { displayPanel } from './displayPanelState';
import { effectiveAppearance, componentAppearances, withPartialLook, LOOK_KEY } from './look';
import { type CodeMode } from './ScriptPanel';
import { findMaterial, loadUseColour, appearanceOfMaterial } from './materials';
import { type PlateInfo } from './CornerHolesPanel';
import { subscribeKeymap } from './keymapStore';
import { type ImportKind } from './files/ImportKindDialog';
import { type RefMeshExport } from './meshes/meshExport';
import { type Calibration } from './UnderlayPanel';
import { meshesOf } from './meshes/meshDoc';
import { useMeshSolid } from './meshes/useMeshSolid';
import { type CornerRecord } from './cornerHoles';
import { readPluginJoints } from './pluginMotion';
import { applyCornerPick, cornerSelectionKeep } from './sheet/options';
import { type EquationResult } from '@kit/sketch';
import { readout } from './sketchReadout';
import { loadSketchPrefs, saveSketchPrefs, type SketchPrefs } from './sketchPrefs';
import { placeTip } from './tipPlace';
import { type Theme } from './theme';
import { t } from './i18n';
import { progress } from './regenProfile';
import { type UpdateWatch } from './updateCheck';
import { type InstallEvent } from './installPrompt';
import { useSignals } from './useSignals';
import { makeThumbRenderer } from './library/renderThumb';
import { useTriBall } from './triball/useTriBall';
import { loadPiePrefs, savePiePrefs, type PiePrefs } from './piePrefs';
import { setPiesEnabled } from './pieState';
import { docUpAxis, loadNavPrefs, saveNavPrefs, upAxisToShow, type NavPrefs } from './navPrefs';
import { loadMassPrefs, saveMassPrefs, setMassPrefs, type MassPrefs } from './massPrefs';
import { loadTriPrefs, type TriPrefs } from './triball/triballPrefs';
import { takeFacePicking } from './facePicking';
import { pickedPoint } from './mech/press/model';
import { trailColour, trailPick } from './motion/trailPick';
import { type Section as AsmSection } from './assembly/AssemblyPanel';
import { effectiveWorkspace, layout, layoutPref, narrowTablet, phoneViewport } from './layoutMode';
import { poseKeyOfName } from './assembly/display';
import { componentOfName, insertIds, isExploded } from './assembly/model';
import { viewOwner } from './treeActions';
import { analysisStore, feaStore, app, asmState, base, busyNote, continuityStore, controller, faceHistoryStore, netStore, hlNames, importing, kernelRouter, lookStore, mechState, motionState, pickBlocked, platform, pressState, pluginJointValues, pluginManager, refreshExactCurvature, refreshMeshes, rejections, savedIconSet, savedTheme, shaderStore, shownBody, startupAutosave, store, timed, write } from './appContext';
import type { useWizards } from './useWizards';
import type { useFileActions } from './useFileActions';
import type { useSelectionSummary } from './useSelectionSummary';

export type AppStateLate =
  Pick<ReturnType<typeof useWizards>, 'closeMeshPanel' | 'saveMeshes' | 'setBearingWiz' | 'setBikeWiz' | 'setFrameWiz' | 'setImpWiz' | 'setKnurlWiz' | 'setPropWiz' | 'setScrewWiz' | 'setSk3dWiz' | 'setWasherWiz'> &
  Pick<ReturnType<typeof useFileActions>, 'revealLeft' | 'setLeftTab'> &
  Pick<ReturnType<typeof useSelectionSummary>, 'doc'>;

export interface AppStateDeps { late: Partial<AppStateLate>; }

export function useAppState(deps: AppStateDeps) {
  const { late } = deps;
  // The owning hooks run after this one; each wrapper reads `late` at call time (from an effect or handler, never during render).
  const closeMeshPanel = (...args: Parameters<AppStateLate['closeMeshPanel']>): ReturnType<AppStateLate['closeMeshPanel']> => late.closeMeshPanel!(...args);
  const revealLeft = (...args: Parameters<AppStateLate['revealLeft']>): ReturnType<AppStateLate['revealLeft']> => late.revealLeft!(...args);
  const saveMeshes = (...args: Parameters<AppStateLate['saveMeshes']>): ReturnType<AppStateLate['saveMeshes']> => late.saveMeshes!(...args);
  const setBearingWiz = (...args: Parameters<AppStateLate['setBearingWiz']>): ReturnType<AppStateLate['setBearingWiz']> => late.setBearingWiz!(...args);
  const setBikeWiz = (...args: Parameters<AppStateLate['setBikeWiz']>): ReturnType<AppStateLate['setBikeWiz']> => late.setBikeWiz!(...args);
  const setFrameWiz = (...args: Parameters<AppStateLate['setFrameWiz']>): ReturnType<AppStateLate['setFrameWiz']> => late.setFrameWiz!(...args);
  const setImpWiz = (...args: Parameters<AppStateLate['setImpWiz']>): ReturnType<AppStateLate['setImpWiz']> => late.setImpWiz!(...args);
  const setKnurlWiz = (...args: Parameters<AppStateLate['setKnurlWiz']>): ReturnType<AppStateLate['setKnurlWiz']> => late.setKnurlWiz!(...args);
  const setLeftTab = (...args: Parameters<AppStateLate['setLeftTab']>): ReturnType<AppStateLate['setLeftTab']> => late.setLeftTab!(...args);
  const setPropWiz = (...args: Parameters<AppStateLate['setPropWiz']>): ReturnType<AppStateLate['setPropWiz']> => late.setPropWiz!(...args);
  const setScrewWiz = (...args: Parameters<AppStateLate['setScrewWiz']>): ReturnType<AppStateLate['setScrewWiz']> => late.setScrewWiz!(...args);
  const setSk3dWiz = (...args: Parameters<AppStateLate['setSk3dWiz']>): ReturnType<AppStateLate['setSk3dWiz']> => late.setSk3dWiz!(...args);
  const setWasherWiz = (...args: Parameters<AppStateLate['setWasherWiz']>): ReturnType<AppStateLate['setWasherWiz']> => late.setWasherWiz!(...args);

  const host = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState('Home');
  const [theme, setTheme] = useState<Theme>(savedTheme);
  const [iconSet, setIconSetState] = useState<IconSet>(savedIconSet);
  const [guard, setGuard] = useState<(() => void) | null>(null);
  const [guardSave, setGuardSave] = useState<(() => Promise<void>) | null>(null);   // what Save does in the unsaved-changes dialog when it is not the file save (a component tab: write back)
  const [update, setUpdate] = useState<{ version?: string } | null>(null);   // a newer build was published while this tab was open
  const updateWatch = useRef<UpdateWatch | null>(null);
  const anyDirtyRef = useRef<() => boolean>(() => false);
  const [alertsOpen, setAlertsOpen] = useState(false);   // the notification history (the status-bar chip and the More menu open it)
  useEffect(() => { if (alertsOpen) store.alerts.markRead(); }, [alertsOpen, store.alerts.history.value]);   // what is on screen in the history counts as read
  const [installEv, setInstallEv] = useState<InstallEvent | null>(null);   // the browser can install the site as an app: the top bar then shows an Install button (see installPrompt.ts)
  const cleanSig = useRef<string | null>(null);
  const sigCache = useRef(new WeakMap<object, string>());
  /** The picture written into a file on Save: kept outside the document, so it never counts as a change or a history step. */
  const saveThumbs = useMemo(() => createSaveThumbs({ render: makeThumbRenderer(controller), hasSolid: () => controller.hasSolid(), idle: whenIdle }), []);
  const [refSel, setRefSel] = useState<string | null>(null);
  const [refHover, setRefHover] = useState<string | null>(null);
  const [ortho, setOrthoState] = useState<boolean>(() => { try { return localStorage.getItem('cad.ortho') === '1'; } catch { return false; } });
  const [codeMode, setCodeMode] = useState<CodeMode>('tab');   // the code editor in the left tab, beside the model (split) or over it (full)
  const [leftTab, setLeftTabState] = useState<'Outliner' | 'Features' | 'Editor' | 'Catalog' | 'Variables' | 'Script' | 'Bodies' | 'Chat' | 'Render'>('Features');
  const [asmSection, setAsmSection] = useState<AsmSection>('parts');
  const [drawerTab, setDrawerTab] = useState('history');
  /** Phone: which sheet is open (tree, properties or editor, diagnostics and the rest of the drawer) and how high it stands. */
  const [sheet, setSheet] = useState<'tree' | 'props' | 'diag' | 'motion' | null>(null);
  // one sheet at a time on a narrow screen (SPEC 3.5): the Display panel is a bottom sheet under 600 px, so it and the left column's sheet close each other
  useEffect(() => { if (sheet && displayPanel.peek()) displayPanel.value = false; }, [sheet]);
  useEffect(() => displayPanel.subscribe((open) => { if (open && typeof matchMedia === 'function' && matchMedia('(max-width: 599.98px)').matches) setSheet(null); }), []);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('half');
  const [navH, setNavH] = useState(56);
  /** Phone: the tool strip (the ribbon's tools in one row above the bottom bar) is open, and the document list of the top bar. */
  const [tray, setTray] = useState(false);
  const [phoneCat, setPhoneCat] = useState<string | null>(null);   // the open category grid of a phone's bottom bar
  const [docList, setDocList] = useState(false);
  const skpOrient = useRef<SkpOrient>(SKP_DEFAULT_ORIENT);   // the last SketchUp orientation chosen this session
  const skpShown = useRef<{ bytes: Uint8Array; file: string; hidden: boolean; /** set when it went into the part as a reference mesh */ meshId?: string } | null>(null);   // the SketchUp file on screen, for Flip orientation
  /** The STEP file imported last (its text and the imported body's mesh), kept so Recognise features can look at it. */
  const lastStep = useRef<{ text: string; name: string; positions: ArrayLike<number>; box: { min: number[]; max: number[] } } | null>(null);
  const [recogOpen, setRecogOpen] = useState(false);
  const [kindDlg, setKindDlg] = useState<{ kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean } | null>(null);   // STEP / SketchUp: a saved thing or view only?
  const measureRef = useRef(false);   // the Measure tool is on: picks add up instead of replacing
  const [histFilter, setHistFilter] = useState<HistoryFilter>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoPick, setAutoPickState] = useState(() => { try { return localStorage.getItem('cad.autopick') !== '0'; } catch { return true; } });   // hover and click take the corner, edge or face nearest the pointer
  const autoPickRef = useRef(autoPick);
  autoPickRef.current = autoPick;
  const startSketchRef = useRef<(plane: PlaneId) => void>(() => {});   // the viewport callbacks are created once
  const subdActiveRef = useRef(false);   // Edit SubD is on: a click on the body does not select it or leave the mode
  const editingIdRef = useRef<string | null>(null);   // read by the viewport callbacks, which are created once
  // a feature (a new Plane after OK, a clicked plane) and a Front / Top / Right row are never both selected: the Plane tool reads ONE base from the tree
  useEffect(() => { if (selectedId) setRefSel(null); }, [selectedId]);
  const [editingId, setEditingId] = useState<string | null>(null);
  editingIdRef.current = editingId;
  // the plugin manager lives at module level (below), because the agent link needs its registry too
  const pluginRegistry = pluginManager.registry;
  const [hubOpen, setHubOpen] = useState(false);
  const [, setPluginTick] = useState(0);   // the manager registered or removed generators
  useEffect(() => { void pluginManager.load().then(() => setPluginTick((n) => n + 1)); }, [pluginManager]);   // installed plugins are there from the start, so their menu entries are too
  // Convert mesh to solid: a preview on a kernel tag of its own, drawn beside the part (meshes/useMeshSolid.ts); closing it leaves the part as it was
  const meshSolid = useMeshSolid({
    doc: () => controller.document(),
    kernel: () => controller.meshSolidKernel(),
    pickFile: async () => { const f = await platform.openFile({ accept: ['.stl', '.obj', '.glb', '.3mf'] }); return f ? { name: f.name, bytes: f.bytes ?? new TextEncoder().encode(f.text) } : null; },
    notify: (text, level) => store.notify(text, level),
    refresh: () => refreshMeshes(),
    setHandles: (specs) => app.viewport?.setHandles(specs, null),
    worldPerPixel: (p) => app.viewport?.worldPerPixel(p) ?? 1,
    centreOn: (p) => { const c = app.viewport?.cameraState(); if (!c) return; const d = [p[0] - c.target[0], p[1] - c.target[1], p[2] - c.target[2]]; app.viewport?.setCameraState({ ...c, pos: [c.pos[0] + d[0], c.pos[1] + d[1], c.pos[2] + d[2]], target: [p[0], p[1], p[2]] }); },
    showEditor: () => {
      if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
      closeMeshPanel(); revealLeft();
      setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null); setFrameWiz(null); setSk3dWiz(null);
      setLeftTab('Editor');
    },
    unit: () => readout.unit.value,
    apply: (patch, reason) => controller.applyDocPatch(patch, reason),
    hideMesh: (id) => saveMeshes(meshesOf(controller.document()).map((m) => (m.id === id ? { ...m, visible: false } : m))),
  });
  const [pickingPath, setPickingPath] = useState<string | null>(null);
  const [holeCorner, setHoleCorner] = useState<{ plate: PlateInfo; rec: CornerRecord } | null>(null);   // the Corner holes control of the open Hole-on-face sketch
  const holeSketchRef = useRef(false);   // the sketch being drawn is for a hole: Point tool, and a hole is added on confirm
  const [picked, setPicked] = useState<{ path: string; value: unknown; once?: boolean } | null>(null);
  useEffect(() => { if (picked?.once) setPicked(null); }, [picked]);   // a one-click fix lands in the draft once; later typing in that field is not overridden
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const draftRef = useRef(draft);
  draftRef.current = draft;
  /** Set while an edge or face list field of the open editor is active: the viewport's picks go to it (see listPick.ts). */
  const listPickRef = useRef<((names: string[], addOnly: boolean) => void) | null>(null);
  const pluginPickRef = useRef<((names: string[], addOnly: boolean) => void) | null>(null);
  const cornerPickRef = useRef(false);   // a sheet corner's corners field is picking: a click or tap on a vertex adds it or takes it out, no modifier key
  const listSelRef = useRef<{ path: string | null; sel: string[] }>({ path: null, sel: [] });
  const cornerSelRef = useRef<string[]>([]);   // the vertices selected while a sheet corner's corners field is picking
  const pickQueueRef = useRef<Promise<void>>(Promise.resolve());   // list picks apply in order, each after the body it is read on is ready
  const [, setBeforeVer] = useState(0);   // bumped when beforeRef is filled, so the edge list regroups its runs
  const beforeRef = useRef<{ id: string; edges: ViewEdge[] } | null>(null);   // the edges of the body the edited feature is applied to (edgesBeforeCached)
  const [previewHint, setPreviewHintRaw] = useState<string | null>(null);
  // the live preview's failure: its cause/consequence sort, and whether it is breakage the committed model did not have
  const [previewDiag, setPreviewDiag] = useState<{ d: Diagnosis; fresh: DiagRoot[] } | null>(null);
  /** Guidance that is not an error (nothing picked yet, a value limited to what the model allows): the hint stays a plain note, never the alert icon. */
  const neutralHint = (h: string): boolean => h === t('ui.editor.pickEdgesNote') || h.startsWith(t('tip.limited', { h: '\u0000' }).split('\u0000')[0]);
  useEffect(() => { controller.refusalToastQuiet = !!editingId; return () => { controller.refusalToastQuiet = false; }; }, [editingId]);
  const [problemPoke, setProblemPoke] = useState(0);   // a refused confirm opens the editor's problem popover
  const [previewIsChecking, setPreviewIsChecking] = useState(previewChecking.peek());
  useEffect(() => previewChecking.subscribe(setPreviewIsChecking), []);
  const setPreviewHint = (h: string | null) => { setPreviewHintRaw(h); if (h === null) setPreviewDiag(null); };
  const onPreviewResult = (r: { ok: boolean; hint?: string; diagnosis?: Diagnosis | null; stale?: boolean }) => {
    if (r.stale) return;   // a newer preview is on its way: an older answer must not replace what is shown
    setPreviewHint(r.ok ? null : (r.hint ?? null));
    if (!r.ok && r.diagnosis?.roots.length) setPreviewDiag({ d: r.diagnosis, fresh: newBreakage(r.diagnosis, controller.diagnosis()) });
  };
  const [sketching, setSketching] = useState<{ id: string; name: string; plane?: string } | null>(null);
  const [offsetFace, setOffsetFace] = useState<string | null>(null);   // 'At an offset...' on the Sketch on this face chip: the face the offset sketch plane is made from
  const [offsetVal, setOffsetVal] = useState('-5');
  const [lookChip, setLookChip] = useState(false);   // the 'Look normal (N)' chip of the sketch bar: shown when a sketch is entered with the view angled to its plane
  const [sketchHint, setSketchHint] = useState<string | null>(null);
  // Per-sketch mode: new geometry from the draw tools is made as construction (dashed, never extruded). UI state, not saved.
  const [constructionMode, setConstructionMode] = useState(false);
  const constructionModeRef = useRef(false);
  // For the project tool: what was selected in the 3D view before the sketch opened, and the pointer's pick radius in sketch units.
  const projectSelRef = useRef<string[]>([]);
  const toolTolRef = useRef(0);
  constructionModeRef.current = constructionMode;
  // The viewport is constructed once, so its sketch callbacks read these refs
  // instead of closing over state from the render they were created in.
  const sketchMoveRef = useRef<((pointId: string, u: number, v: number) => void) | null>(null);
  const sketchDragEndRef = useRef<(() => void) | null>(null);
  const sketchConfirmRef = useRef<(() => void) | null>(null);
  const sketchingRef = useRef(false);
  const lastPressOnCanvas = useRef(false);   // the last pointer press was on the 3D canvas (which takes no focus)
  const scriptTabRef = useRef(false);   // the Script tab is showing (read by the key handler)
  const ctxMenuRef = useRef<((n: string | null, x: number, y: number, m: import('@kit/viewport').PickMode) => void) | null>(null);
  const sketchCancelRef = useRef<((fromKey?: boolean) => void) | null>(null);
  // Sketch tools: the active tool, its state and its last output live in refs because the viewport and the
  // key handler are created once; the React state below only drives what is drawn.
  const [sketchToolId, setSketchToolId] = useState<string | null>(null);
  const [toolOut, setToolOut] = useState<{ fields: FieldSpec[]; panel?: PanelSpec; x: number; y: number; pending?: string[]; snapLabel?: string; snapModel?: boolean } | null>(null);
  const dwellRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean }>({ timer: null, fired: false });
  const sketchToolRef = useRef<string | null>(null);
  /** Characters typed while no typed-entry field had focus yet (see the digit branch of the sketch keys), and the seed the fields component puts in the first field. */
  const seedBufRef = useRef('');
  /** When the last seeded key came (ms): a buffer older than SEED_STALE_MS is an earlier entry and is dropped, not extended. */
  const seedAtRef = useRef(0);
  /** The coordinate box (a first point typed as x,y) and the typed point waiting for the tool to make its point (then it gets its dimensions). */
  const [coordBox, setCoordBox] = useState<{ initial: string } | null>(null);
  // the picture to trace on the open sketch (underlay.ts, UnderlayPanel.tsx) and its calibration (two clicks, then the real distance)
  const [underlayOpen, setUnderlayOpen] = useState<string | null>(null);
  const underlayMoveRef = useRef<((id: string, x: number, y: number, commit: boolean) => void) | null>(null);
  const [calib, setCalibState] = useState<Calibration | null>(null);
  const calibRef = useRef<Calibration | null>(null);
  const pendingTypedRef = useRef<TypedPoint | null>(null);
  /** typed variables / expressions of committed tool fields, by value (x1e6): put on the dimension the tool creates */
  const typedExprRef = useRef(new Map<string, string>());
  /** The kind of pointer behind the last sketch pointer event (a finger or pen lift may need the keyboard raised from the handler itself). */
  const lastPointerTypeRef = useRef<'mouse' | 'pen' | 'touch'>('mouse');
  const [fieldSeed, setFieldSeed] = useState<{ n: number; text: string | null }>({ n: 0, text: '' });
  // Select mode: the picked entity and the size field shown beside it.
  const textPickRef = useRef<string | null>(null);
  const textPickKindRef = useRef<'centre' | 'path'>('centre');   // what the next sketch click gives the text being edited: its arc centre or the curve it follows
  /** The kernel's verdict on the equation curve being edited, for the fields it was asked about (`key`). */
  const eqResultRef = useRef<{ key: string; r: EquationResult | null }>({ key: '', r: null });
  const [entityOut, setEntityOut] = useState<{ fields: FieldSpec[]; x: number; y: number } | null>(null);
  const selEntityRef = useRef<{ kind: 'entity' | 'point'; id: string; x: number; y: number } | null>(null);
  // Hover and constraint highlights, a dimension being edited in place, and a tick that re-projects labels when the camera moves.
  const hoverRef = useRef<{ entity?: string; point?: string; constraint?: string }>({});
  const [sketchPrefs, setSketchPrefs] = useState<SketchPrefs>(loadSketchPrefs);
  const [triPrefs, setTriPrefs] = useState<TriPrefs>(loadTriPrefs);
  const [navPrefs, setNavPrefs] = useState<NavPrefs>(loadNavPrefs);
  const [piePrefs, setPiePrefs] = useState<PiePrefs>(loadPiePrefs);
  setPiesEnabled(piePrefs.enabled);   // the pie store is what the command and the host read
  const changePie = (patch: Partial<PiePrefs>) => { const next = { ...piePrefs, ...patch }; setPiePrefs(next); savePiePrefs(next); };
  setPlaneUp(navPrefs.upAxis);   // plane names follow the view: Z-up calls the horizontal plane Top
  const [massPrefs, setMassPrefsState] = useState<MassPrefs>(() => { const v = loadMassPrefs(); setMassPrefs(v); return v; });
  const changeMass = (patch: Partial<MassPrefs>) => { const next = { ...massPrefs, ...patch }; setMassPrefs(next); setMassPrefsState(next); saveMassPrefs(next); };
  const [exportPrefs, setExportPrefs] = useState<ExportPrefs>(loadExportPrefs);
  const changeExport = (patch: Partial<ExportPrefs>) => { const next = { ...exportPrefs, ...patch }; setExportPrefs(next); saveExportPrefs(next); };
  const [knurlAsk, setKnurlAsk] = useState<{ count: number; resolve(c: 'include' | 'plain' | 'cancel'): void } | null>(null);
  const [knurlFail, setKnurlFail] = useState<{ reason: 'timeout' | 'failed'; message: string; resolve(c: 'plain' | 'cancel'): void } | null>(null);
  /** The 3D ground grid's spacing in mm (0 = automatic: it follows the zoom); kept per browser. */
  const [groundSpacing, setGroundSpacing] = useState<number>(() => { try { const v = Number(localStorage.getItem('cad.groundgrid')); return v > 0 ? v : 0; } catch { return 0; } });
  const changeGroundSpacing = (mm: number) => { setGroundSpacing(mm); try { if (mm > 0) localStorage.setItem('cad.groundgrid', String(mm)); else localStorage.removeItem('cad.groundgrid'); } catch { /* private window */ } };
  useEffect(() => { app.viewport?.setGroundGridSpacing(groundSpacing); }, [app.viewport, groundSpacing]);
  const changeNav = (patch: Partial<NavPrefs>) => { const next = { ...navPrefs, ...patch }; setNavPrefs(next); saveNavPrefs(next); app.viewport?.setNavigation(next); };
  /** A document's own up axis (stamped when it is made, or set by its script) is shown for as long as it is open; an empty document shows the user's saved setting and an older one with content stands up the Y way. Camera only: nothing is saved. */
  /** A new document is stamped with the view's up axis, so it keeps it when it is saved and reopened (its Front and Right planes are the upright ones in a Z-up view). */
  const blankPart = (name: string): PartDoc => ({ ...emptyPart(name), upAxis: app.viewport?.getUpAxis() ?? navPrefs.upAxis } as unknown as PartDoc);
  /** What is written to a file: the document with the up axis the view has now, so a file saved after the view was turned (Y up to Z up, or back) opens the way it was saved. Camera only: the open document is left as it is. */
  const withViewUp = (d: PartDoc): PartDoc => { const up = app.viewport?.getUpAxis(); return up && docUpAxis(d) !== up ? ({ ...d, upAxis: up } as unknown as PartDoc) : d; };
  const showDocUpAxis = (d: unknown, tabUp: UpAxis | null = null): void => {
    const want = upAxisToShow(tabUp, d, loadNavPrefs().upAxis);
    if (want === navPrefs.upAxis) return;
    const next = { ...navPrefs, upAxis: want };
    setNavPrefs(next); app.viewport?.setNavigation(next);
  };
  const triRef = useRef<ReturnType<typeof useTriBall> | null>(null);
  const updatePrefs = (patch: Partial<SketchPrefs>) => { const next = { ...prefsRef.current, ...patch }; setSketchPrefs(next); saveSketchPrefs(next); };
  const prefsRef = useRef(sketchPrefs);
  prefsRef.current = sketchPrefs;
  const [hotConstraint, setHotConstraint] = useState<string | null>(null);
  /** The entity or point under the pointer in Select mode, kept a moment after it leaves so a constraint chip beside it can be reached. */
  const [hoverFocus, setHoverFocus] = useState<string | null>(null);
  const hoverFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The constraint chip last clicked on the canvas: Delete removes it. */
  const [selConstraint, setSelConstraint] = useState<string | null>(null);
  /** Show freedom: what can still move (amber in the sketch, listed in the badge's popover) and the constraints that would pin it. */
  const [showFree, setShowFree] = useState(false);
  const [freeState, setFreeState] = useState<{ items: FreeItem[]; suggestions: Suggestion[] } | null>(null);
  const freeSeq = useRef(0);
  /** The constraints attached to the point or entity under the pointer, in a small list that stays put so an item can be clicked. */
  const [conTip, setConTip] = useState<{ target: string; x: number; y: number } | null>(null);
  /** The constraint tooltip keeps clear of the dimension labels: after it is drawn at the pointer, it is moved to the nearest spot no label covers. */
  const placeConTip = (el: HTMLDivElement | null) => {
    const host = el?.offsetParent as HTMLElement | null;
    if (!el || !host || !conTip) return;
    const hb = host.getBoundingClientRect();
    const avoid = [...host.querySelectorAll('.annot')].map((n) => { const r = n.getBoundingClientRect(); return { x: r.left - hb.left, y: r.top - hb.top, w: r.width, h: r.height }; });
    const p = placeTip({ x: conTip.x - 14, y: conTip.y - 16 }, { w: el.offsetWidth, h: el.offsetHeight }, avoid, { w: host.clientWidth, h: host.clientHeight });
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  };
  const conTipOver = useRef(false);
  const [reportOpen, setReportOpen] = useState(false);
  /** Starting a sketch with nothing chosen: the three origin planes are drawn in the 3D view to pick from (a click on one, on a flat face or on a datum plane starts the sketch). */
  const [planePick, setPlanePick] = useState(false);
  const planePickRef = useRef(false);
  const redefinePlaneRef = useRef<string | null>(null);   // the sketch whose plane the next plane or face pick replaces (Redefine Sketch Plane)
  planePickRef.current = planePick;
  const startOnFeatureRef = useRef<(id: string) => void>(() => {});
  const [reportSnap, setReportSnap] = useState<SheetSnap>('half');
  // a small tip beside the pointer in Select mode: the value of what is under it, and that it can be edited
  const [hoverTip, setHoverTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [dimMenu, setDimMenu] = useState<{ id: string; type: string; driven: boolean; placed: boolean; x: number; y: number } | null>(null);
  /** A dimension label being dragged: where it would be placed (level and side) until the pointer is let go. */
  const dimDragRef = useRef<{ id: string; place: { level: number; side: 1 | -1 } } | null>(null);
  /** A glyph chip (or a dimension with no drawn shape) being dragged: its offset from the automatic place, in sketch units. */
  const markDragRef = useRef<{ id: string; off: { du: number; dv: number } } | null>(null);
  const [dimEdit, setDimEdit] = useState<{ id: string; x: number; y: number; value: number; expr?: string } | null>(null);
  const dimTabRef = useRef<1 | -1 | 0>(0);   // Tab / Shift+Tab pressed in the dimension box: the next box opens once the value is applied
  const [, viewTick] = useState(0);
  useEffect(() => subscribeKeymap(() => viewTick((n) => n + 1)), []);   // a key was rebound: rebuild the command tables
  // Select mode, several entities: Ctrl or Shift click toggles, a rubber band replaces (or adds with Shift/Ctrl). The transform tools act on these.
  const multiSelRef = useRef<string[]>([]);
  const toolEntitiesRef = useRef<string[]>([]);
  const [boxRect, setBoxRect] = useState<{ x0: number; y0: number; x1: number; y1: number; crossing: boolean } | null>(null);
  const [defining, setDefining] = useState(false);
  const sketchBoxRef = useRef<((ev: import('@kit/viewport').SketchBoxEvent) => void) | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [printPlateDlg, setPrintPlateDlg] = useState<{ bodies: PlateBodyInput[]; partName: string } | null>(null);
  const [renderDlg, setRenderDlg] = useState<RenderInput | null>(null);
  const [exportVisible, setExportVisibleState] = useState<boolean>(() => { try { return localStorage.getItem('cad.export.visible') === '1'; } catch { return false; } });
  const setExportVisible = (v: boolean) => { setExportVisibleState(v); try { localStorage.setItem('cad.export.visible', v ? '1' : '0'); } catch { /* private window */ } };
  const [exportQuality, setExportQualityState] = useState<MeshQuality>(() => { try { const q = localStorage.getItem('cad.export.quality'); return MESH_QUALITIES.includes(q as MeshQuality) ? (q as MeshQuality) : 'normal'; } catch { return 'normal'; } });
  const setExportQuality = (q: MeshQuality) => { setExportQualityState(q); try { localStorage.setItem('cad.export.quality', q); } catch { /* private window */ } };
  // reference meshes in the mesh exports: not kept between sessions (default Not included, as before the choice existed); a ref so the command's enabled test reads it
  const [exportRefMeshes, setExportRefMeshesState] = useState<RefMeshExport>('none');
  const exportRefMeshesRef = useRef<RefMeshExport>('none');
  const setExportRefMeshes = (v: RefMeshExport) => { exportRefMeshesRef.current = v; setExportRefMeshesState(v); };
  const [exportChord, setExportChord] = useState('');   // mm, empty: the quality preset's own chord (not kept between sessions: an absolute tolerance belongs to one part)
  const bodyDoubleRef = useRef<((face: string) => void) | null>(null);
  const treeKeyRef = useRef<(e: KeyboardEvent, onCanvas: boolean) => boolean>(() => false);
  const sketchHoverRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const sketchDoubleRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const sketchSelectRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const toolStateRef = useRef<unknown>(null);
  const lastOutRef = useRef<ToolOutput<unknown> | null>(null);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const sketchPointerRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const sketchKeyRef = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const sketchUndoRef = useRef<(() => void) | null>(null);
  const sketchRedoRef = useRef<(() => void) | null>(null);
  /** A finger is drawing with a sketch tool: the tool's state when it went down (a cancelled gesture goes back to it) and whether it became a drag. */
  const touchRef = useRef<{ state: unknown; out: ToolOutput<unknown> | null; dragged: boolean } | null>(null);
  /** A circle was just dragged out by a finger: the entities there were before it, so the new one can be picked and its radius typed. */
  const touchPlaceRef = useRef<Set<string> | null>(null);
  const [samples, setSamples] = useState<SampleEntry[] | null>(null);
  const [restore, setRestore] = useState<Autosave | null>(startupAutosave);
  const [recoverOpen, setRecoverOpen] = useState(false);
  /** The notes of a Python CAD import on screen (opened from the Details link of its notice). */
  const [pyNotes, setPyNotes] = useState<PyImportNotes | null>(null);
  /** The import report on screen (what became of each part of the imported file), with its Repair action. */
  const [importReport, setImportReport] = useState<{ name: string; parts: ImportPart[]; viewOnly: boolean; repair: () => void } | null>(null);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [palette, setPalette] = useState(false);
  const [shortcutSheet, setShortcutSheet] = useState(false);
  const [settings, setSettings] = useState(false);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [, redraw] = useState(0);
  useSignals(() => { progress.value; importing.value; kernelRouter.status.value; kernelRouter.prefs.value; store.busy.value; busyNote.value; store.cached.value; pyPreview.value; store.notices.value; store.alerts.history.value; store.alerts.unread.value; store.featureStatus.value; store.featureWarnings.value; store.mode.value; store.filters.value; store.display.value; store.workspace.value; store.facts.value; store.selection.value; lookStore.look.value; lookStore.hidden.value; analysisStore.opts.value; analysisStore.legend.value; feaStore.state.value; continuityStore.on.value; continuityStore.view.value; continuityStore.whole.value; continuityStore.required.value; netStore.on.value; netStore.view.value; faceHistoryStore.on.value; faceHistoryStore.open.value; shaderStore.body.value; shaderStore.sky.value; asmState.hidden.value; asmState.explode.value; motionState.playing.value; motionState.drivers.value; motionState.motion.value; motionState.studyId.value; pluginJointValues.value; rejections.value; editSummaries.value; viewportContentRev.value; photoPreviewOn.value; startDismissed.value; localeSignal.value; layout.value; layoutPref.value; phoneViewport.value; narrowTablet.value; });   // not viewportInfo or safeArea: they change every frame of a window drag (see phoneViewport, SafeStartCard)
  const stored = store.workspace.value;   // what Settings edits and what is saved; the layout draws a variant of it
  const phone = layout.value === 'phone';
  // on a phone the Motion timeline lives in the bottom sheet (it would sit under the tool tray as an overlay): the Motion tab opens it, another tab closes it
  useEffect(() => { if (phone && tab === 'Motion' && controller.document()) { setTray(false); setSheet('motion'); } else if (sheet === 'motion') setSheet(null); }, [phone, tab]);
  const phoneOrTablet = layout.value !== 'desktop';
  const ws = effectiveWorkspace(stored, layout.value, narrowTablet.value, !!sketching);
  const safeFolded = useRef(false), safeRefresh = useRef<(() => void) | null>(null);
  useEffect(() => {
    const vp = new Viewport(host.current!, {
      onPick: (names, additive, mode) => {
        if (pickBlocked()) return;
        if (subdActiveRef.current) return;   // Edit SubD: a click that misses the cage leaves the solid and the feature alone
        // the Stress panel is picking faces: a click adds or takes out a face, and nothing else is selected
        if (feaStore.state.value.picking !== null) { const faces = controller.bodyFaces()?.faceIds; feaStore.pick(names.filter((n) => faces?.includes(n))); return; }
        // auto pick: the selection takes the kind of what was clicked, and does not mix kinds
        if (autoPickRef.current && mode !== store.mode.value) { store.mode.value = mode; app.viewport?.setPickMode(mode); additive = false; }
        // an active edge or face list field: a click or tap adds to it or takes out, with or without a modifier key; empty space changes nothing
        if (listPickRef.current) { listPickRef.current(names, false); return; }
        // an active plugin x-solidcraft-selection field: a click toggles the picked body/face/edge directly into the field
        if (pluginPickRef.current) { pluginPickRef.current(names, false); return; }
        if (cornerPickRef.current) {
          const sel = store.selection.value, hit = names.filter((n) => n.startsWith('v:'));
          if (hit.length) store.select([...sel.filter((n) => !hit.includes(n)), ...hit.filter((n) => !sel.includes(n))]);
          return;
        }
        store.select(names, additive || measureRef.current);
        // a click on empty space also lets go of the selected feature: the properties panel and the handles close.
        // An open editor (editingId) keeps its feature, and a measuring click never deselects.
        if (!names.length && !additive && !measureRef.current && !editingIdRef.current) { setSelectedId(null); setRefSel(null); }
      },
      onHover: (n) => { if (!store.cached.value && !pyPreview.value?.failed) store.hover.value = n; },
      onSketchMove: (pointId, u, v) => sketchMoveRef.current?.(pointId, u, v),
      onSketchDragEnd: () => sketchDragEndRef.current?.(),
      onUnderlayMove: (id, x, y, commit) => underlayMoveRef.current?.(id, x, y, commit),
      onSketchPointer: (ev) => sketchPointerRef.current?.(ev),
      onSketchSelect: (ev) => sketchSelectRef.current?.(ev),
      onSketchHover: (ev) => sketchHoverRef.current?.(ev),
      onSketchDouble: (ev) => sketchDoubleRef.current?.(ev),
      onSketchBox: (ev) => sketchBoxRef.current?.(ev),
      onSketchView: () => viewTick((n) => n + 1),
      onHoverPoint: (p) => { readout.model.value = p; },
      onSketchZoom: (v) => { readout.view.value = v; },
      onPlaneCursor: (c) => { readout.cursor.value = c; if (!c) { readout.snapAt.value = null; readout.snapName.value = null; } },
      onAnalysisLegend: (l) => { analysisStore.legend.value = l; },
      onContextMenu: (n, x, y, m) => ctxMenuRef.current?.(n, x, y, m),
      onBodyDouble: (face) => bodyDoubleRef.current?.(face),
      onEmptyDouble: () => app.viewport?.fit(),
      onBoxSelect: (names, additive, mode) => {
        if (pickBlocked()) return;
        if (autoPickRef.current && mode !== store.mode.value) { store.mode.value = mode; app.viewport?.setPickMode(mode); additive = false; }
        if (!store.filters.value[MODE_FILTER[store.mode.value]]) return;
        if (feaStore.state.value.picking !== null) { const faces = controller.bodyFaces()?.faceIds; feaStore.pick(names.filter((n) => faces?.includes(n) && !feaStore.facesOf(feaStore.state.value.picking!).includes(n))); return; }
        if (listPickRef.current) { listPickRef.current(names, true); return; }   // a box adds to an active list field, never takes out
        if (pluginPickRef.current) { pluginPickRef.current(names, true); return; }
        store.select(names, additive);
      },
      onPlaneFeaturePick: (id) => { if (listPickRef.current || pluginPickRef.current) return; if (planePickRef.current) { startOnFeatureRef.current(id); return; } if (!store.filters.value.planes) return; setRefSel(null); store.select([]); setSelectedId(id); },
      // hovering lights a plane up; a plain click on it starts the sketch (while something else is being edited or measured, it only selects)
      onRefPlaneHover: (id) => setRefHover(id),
      onRefPlanePick: (id) => {
        if (!store.filters.value.planes || listPickRef.current || pluginPickRef.current) return;   // an empty-space tap while edges are being picked must not clear them
        if (redefinePlaneRef.current !== null) { startSketchRef.current(id); return; }
        if (!editingIdRef.current && !measureRef.current) { setSelectedId(null); store.select([]); startSketchRef.current(id); return; }
        setRefSel(id); setSelectedId(null); store.select([]);
      },
    });
    app.viewport = vp;
    (window as unknown as { __ckTurntable?: unknown }).__ckTurntable = { start: (secondsPerRev = 12, clockwise = false, loop = false) => vp.turntable({ secondsPerRev, clockwise, loop }), stop: () => vp.stopTurntable(), running: () => vp.turntableRunning };   // the clip recorder (tools/clips/clipkit.mjs turntable) drives one full turn
    (window as unknown as { __ckBench?: unknown }).__ckBench = { camera: () => vp.cameraState(), rebuild: (n?: number) => vp.timeRebuild(n), analysis: (o: Record<string, unknown>) => vp.setAnalysis(o as never) };   // frame-cost measurement (tools/ux/view_tools_bench.mjs)
    vp.setAutoPick(autoPickRef.current);
    // asked for every face of the view on each rebuild (several times: colours, section, hidden bodies): the answers are kept per name
    // until the document's components change (viewOwner runs regexes: 0.2 s per rebuild on a 7500-face assembly without this)
    let ownerDoc: unknown = null, ownerInserts: ReadonlySet<string> = new Set(), ownerKey = '', owners = new Map<string, string | null>();
    vp.setOwnerFn((n) => {
      const d = controller.document();
      if (d !== ownerDoc) {
        ownerDoc = d; ownerInserts = d ? insertIds(d as never) : new Set();
        const key = [...ownerInserts].join(',');
        if (key !== ownerKey || owners.size > 200_000) { ownerKey = key; owners = new Map(); }
      }
      let o = owners.get(n);
      if (o === undefined) { o = viewOwner(n, ownerInserts); owners.set(n, o); }
      return o;
    });
    try { if (localStorage.getItem('cad.ortho') === '1') vp.setOrtho(true); } catch { /* private window */ }
    vp.setNavigation(loadNavPrefs());
    const ro = new ResizeObserver(() => vp.resize());
    ro.observe(host.current!);
    // floating panels cover part of the canvas: the view centre goes to the middle of the free part (see safeInsets.ts)
    const safe = watchSafeInsets(host.current!, { layout: () => layout.value, folded: () => safeFolded.current, apply: (i) => vp.setSafeInsets(i) });
    safeRefresh.current = safe.refresh;
    return () => { safe.stop(); safeRefresh.current = null; ro.disconnect(); vp.dispose(); app.viewport = null; };
  }, []);
  useEffect(() => { safeFolded.current = ws.leftCollapsed; safeRefresh.current?.(); });   // after every render: a panel or editor card opened, closed or folded
  // With edges picked and no editor open, the edges a Fillet or Chamfer would add through the tangent chain are lit as well, so they show before the command runs
  useEffect(() => {
    const sel = store.selection.value;
    const chain = store.mode.value === 'edge' && (!editingId || pickingPath === 'edges') && !sketching && sel.length && tangentChainOn() ? chainSelection(sel, controller.bodyEdges()).extras : [];
    const comp = !editingId && !sketching && selectedId && controller.document()?.features.some((x) => x.id === selectedId && x.type === 'insertPart') ? selectedId : null;
    app.compSel = comp;
    const base = chain.length ? [...sel, ...chain] : sel;
    app.viewport?.setHighlight(comp ? [...new Set([...base, ...hlNames()])] : base);
  }, [store.selection.value, store.mode.value, editingId, pickingPath, sketching, selectedId]);
  // The Plane being edited (or selected in the tree) is drawn as a sheet so its offset can be seen.
  useEffect(() => {
    const id = editingId ?? selectedId;
    const f = id ? controller.document()?.features.find((x) => x.id === id) : undefined;
    app.viewport?.setActivePlane(f?.type === 'plane' ? f.id : null);
  }, [app.viewport, editingId, selectedId]);
  // A sketch selected in the tree (and not being edited) is drawn thicker and blue in the view.
  useEffect(() => {
    const f = !editingId && !sketching && selectedId ? controller.document()?.features.find((x) => x.id === selectedId) : undefined;
    app.viewport?.setSelectedSketch(f?.type === 'sketch' ? f.id : null);
  }, [app.viewport, editingId, selectedId, sketching]);
  // A selection made while a reference field is in the picking state lands in that field's draft. A list field (edges, faces) takes the
  // viewport's picks itself (listPickRef); what other tools add to the selection meanwhile (select a loop, select all) is added to it.
  useEffect(() => {
    if (!pickingPath) return;
    const sel = store.selection.value;
    if (pickingPath === 'span') return;   // two points clicked in the view (flangeActions.pickSpan), not a selection
    if (pickingPath === 'corners') {   // a sheet corner: each vertex picked is added to the corners (and a deselected one taken out) until Done
      const prev = cornerSelRef.current;
      cornerSelRef.current = sel;
      const cur = fieldNow(editingIdRef.current, 'corners');
      const next = applyCornerPick(Array.isArray(cur) ? cur : [], prev, sel);
      if (next) { draftRef.current = { ...draftRef.current, corners: next }; setPicked({ path: 'corners', value: next }); }
      return;
    }
    if (pickingPath === 'surfaces') {   // a Thicken's list: a click on a sheet (or on its wall) adds it, a second takes it out
      if (!sel.length) return;
      const feats = (controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>;
      const cur = fieldNow(editingId, 'surfaces');
      let list = Array.isArray(cur) ? (cur as string[]) : thickenSurfaces(feats, thickenGroup(thickenMade.current, editingId ?? ''), {});
      for (const id of new Set(sel.map((n) => thickenSurfaceOf(n, feats)))) if (id) list = toggleSurface(list, id);
      draftRef.current = { ...draftRef.current, surfaces: list };
      setPicked({ path: 'surfaces', value: list });
      store.select([]);
      return;
    }
    if (LIST_PATHS.has(pickingPath)) {
      const prev = listSelRef.current;
      listSelRef.current = { path: pickingPath, sel };
      const added = prev.path === pickingPath ? sel.filter((n) => !prev.sel.includes(n)) : [];
      if (added.length) listPickRef.current?.(added, true);
      return;
    }
    const side = /^boundaries\.(\d)$/.exec(pickingPath);
    if (side && editingId) {   // one curve of a boundary surface: it goes in its row, and the next empty row asks for its curve
      const ref = pickedSide(sel[0], controller.bodyEdges(), editingId);
      if (!ref) return;
      const k = Number(side[1]), cur = toSlots({ boundaries: fieldNow(editingId, 'boundaries'), continuity: fieldNow(editingId, 'continuity'), neighbours: fieldNow(editingId, 'neighbours'), magnitude: fieldNow(editingId, 'magnitude') });
      const slots = placeSide(editingId, cur, k, ref, controller.bodyEdges());
      draftRef.current = { ...draftRef.current, ...slots };
      setPicked({ path: '*', value: slots });
      const next = nextSlot(slots.boundaries);
      setPickingPath(next === null ? null : `boundaries.${next}`);
      store.select([]);
      return;
    }
    const value = pickValue(pickingPath, sel, controller.bodyEdges(), tangentChainOn());
    if (value !== null) {
      setPicked({ path: pickingPath, value });
      setPickingPath(null);
    }
  }, [store.selection.value, pickingPath]);
  // An edges field is read on the body its feature is applied to (the features before it), not the body on screen, which has the
  // feature applied: an edge the feature shortened or split names the edge it was, and the tangent chain runs on the edges as they were
  // (see listPick.ts). Built once when the editor opens; a pick made before it is ready waits for it.
  useEffect(() => { if (editingId && controller.document()?.features.some((f) => f.id === editingId && (f.type === 'fillet' || f.type === 'chamfer' || f.type === 'dome' || f.type === 'shell' || f.type === 'deleteFace'))) void controller.edgesBeforeCached(editingId).then((edges) => { beforeRef.current = { id: editingId, edges }; setBeforeVer((v) => v + 1); }, () => {}); }, [editingId, controller.revision]);
  const fieldNow = (id: string | null, path: string): unknown => {
    if (draftRef.current[path] !== undefined) return draftRef.current[path];
    const f = id ? controller.document()?.features.find((x) => x.id === id) as unknown as Record<string, unknown> | undefined : undefined;
    return f?.[path];
  };
  // the active list field's current value (the draft, else the feature's) with one pick applied; the selection lights up what is in it
  cornerPickRef.current = pickingPath === 'corners';
  listPickRef.current = pickingPath && LIST_PATHS.has(pickingPath) && editingId ? (names, addOnly) => {
    const path = pickingPath, id = editingId, shown = controller.shownEdges();
    pickQueueRef.current = pickQueueRef.current.then(async () => {
      const r = await controller.pickIntoList(id, path, () => fieldNow(id, path), () => store.selection.value, names, tangentChainOn(), addOnly, shown).catch(() => null);
      if (!r || editingIdRef.current !== id) return;
      draftRef.current = { ...draftRef.current, [path]: r.value };
      listSelRef.current = { path, sel: r.selection };   // this selection change is the pick itself, not something to add again
      setPicked({ path, value: r.value });
      store.select(r.selection);
    });
  } : null;
  // an edge taken out of the field with its chip stops being lit
  useEffect(() => {   // a corner taken out of the sheet corner's field with its chip stops being lit
    if (pickingPath !== 'corners' || !Array.isArray(draft.corners)) return;
    const sel = store.selection.value, keep = cornerSelectionKeep(sel, draft.corners);
    if (keep.length !== sel.length) { cornerSelRef.current = keep; store.select(keep); }
  }, [draft, pickingPath]);
  useEffect(() => {
    if (!pickingPath || !LIST_PATHS.has(pickingPath) || draft[pickingPath] === undefined) return;
    const sel = store.selection.value;
    const before = beforeRef.current?.id === editingId ? beforeRef.current.edges : null;
    const keep = selectionInField(pickingPath, sel, draft[pickingPath], controller.shownEdges(), tangentChainOn(), before);
    if (keep.length !== sel.length) { listSelRef.current = { path: pickingPath, sel: keep }; store.select(keep); }
  }, [draft, pickingPath]);
  useEffect(() => {
    const d = store.display.value;
    for (const k of Object.keys(d)) app.viewport?.setLayerVisible(k, d[k as DisplayLayer]);
    write('cad.display', d);
  }, [store.display.value]);
  const lk = lookStore.look.value, hid = lookStore.hidden.value;
  const partName = controller.document()?.name || 'part';
  // the part's colour: the one picked in Display > Appearance, else the material's (when "Use material colour" is on)
  const [useMatColour, setUseMatColour] = useState<boolean>(() => loadUseColour());
  const [editingMaterial, setEditingMaterial] = useState(false);
  const matColor = findMaterial(controller.document()?.material)?.color ?? null;
  const appearance = effectiveAppearance(lk, partName, appearanceOfMaterial(controller.document()?.material), useMatColour);
  // an assembly shows each component in its own material's colour and finish (and the user's override of it)
  const compParts = ((controller.document()?.features ?? []) as Array<{ type: string; id: string; suppressed?: boolean; part?: { material?: string } }>)
    .filter((f) => f.type === 'insertPart' && f.part).map((f) => ({ id: f.id, material: f.part?.material ?? null }));
  const partialIds = controller.components().filter((c) => c.partial === true).map((c) => c.id);   // shown as far as their part builds: drawn in the partial look
  const compKey = compParts.map((c) => c.id + ':' + c.material).join('|') + '|' + JSON.stringify(lk.appearances) + '|' + useMatColour + '|' + partialIds.join(',');
  useEffect(() => {
    const vp = app.viewport;
    if (!vp) return;
    vp.setLook({ style: lk.style, ghostOpacity: lk.ghostOpacity, appearance });
    vp.setComponentLooks(compParts.length ? withPartialLook(componentAppearances(lk, partName, compParts, appearanceOfMaterial, useMatColour), partialIds) : null);
    vp.setLighting(lk.light, lk.intensity, lk.reflections);
    vp.setEnvironment(lk.environment?.id ?? null);
    vp.setEdges(lk.edgeWidth, lk.silhouette);
    vp.setStudioEdges(lk.studioEdges ?? 'none');
    vp.setStudioRender(lk.studio === true);
    vp.setBackground(lk.background);
    write(LOOK_KEY, lk);
  }, [lk, partName, appearance.color, appearance.material, compKey]);
  useEffect(() => { app.viewport?.setSky(shaderStore.sky.value); }, [shaderStore.sky.value, app.viewport]);
  useEffect(() => { app.viewport?.setHidden({ body: hid.body, ids: hid.ids }); }, [hid]);
  // hovering a tree row tints what that feature made (soft, apart from the hover and selection colours); the reverse: the row of the face under the pointer
  const [treeHover, setTreeHover] = useState<string | null>(null);
  const [refFeatureHover, setRefFeatureHover] = useState<string | null>(null);   // a card's reference that is a feature (a sketch, a path, a seed) is under the pointer
  const [folderHover, setFolderHover] = useState<string[] | null>(null);
  useEffect(() => { app.viewport?.setFeatureHover(folderHover ?? (treeHover ? [treeHover] : refFeatureHover ? [refFeatureHover] : []), !!folderHover); }, [treeHover, folderHover, refFeatureHover]);
  const viewOwnerOf = (n: string): string | null => { const d = controller.document(); return d ? viewOwner(n, insertIds(d as never)) : null; };
  const compAppearances = compParts.length ? componentAppearances(lk, partName, compParts, appearanceOfMaterial, useMatColour) : new Map<string, import('@kit/viewport').Appearance>();
  const selOwner = store.selection.value.length ? viewOwnerOf(store.selection.value[0]) : null;
  const selComp = selOwner && compAppearances.has(selOwner) ? { id: selOwner, name: ((controller.document()?.features ?? []) as Array<{ id: string; name?: string }>).find((f) => f.id === selOwner)?.name ?? selOwner } : null;
  /** The tree row that owns the face under the pointer; read inside <HoverScope> so a hover redraws only the tree. */
  /** What a card's reference (a chip, a field) stands for in the view now (see refHover.ts). */
  const refWorld = (): RefWorld => {
    const beforeEdges = beforeRef.current && beforeRef.current.id === editingId && beforeRef.current.edges.length ? beforeRef.current.edges : null;
    const beforeFaces = beforeEdges ? new Set(beforeEdges.flatMap((e) => e.faces ?? [])) : null;
    return {
      canHighlight: (n) => (app.viewport?.canHighlight(n) ?? false) || (beforeFaces?.has(n) ?? false),
      featureIds: new Set((late.doc!?.features ?? []).map((f) => String((f as { id?: unknown }).id))),
      // an edge/face reference names geometry on the body the feature is applied to: for Fillet, Chamfer, Dome, Shell or Delete Face that geometry is consumed from the body on screen
      edges: beforeEdges ?? controller.shownEdges(),
    };
  };
  /** The pointer, the focus or a tap is on a reference of the open card: light it like a model hover; null puts it out. */
  const lightRef = (r: unknown | null, group?: unknown[]): void => {
    const w = r === null ? null : refWorld();
    const l = r === null || !w ? null : refLight(r, w);
    // an edge of the body before a Fillet or Chamfer is no longer in the view: draw it from the edge's own polyline (the whole run for a run chip)
    const polys = w && r !== null && typeof r === 'object' ? edgePolylines(group?.length ? group : [r], w) : null;
    if (polys && (polys.length > 1 || !app.viewport?.canHighlight(l?.kind === 'name' ? l.name : ''))) { app.viewport?.setHover(null, true, polys); setRefFeatureHover(null); return; }
    app.viewport?.setHover(l?.kind === 'name' ? l.name : null, true);
    setRefFeatureHover(l?.kind === 'feature' ? l.id : null);
  };
  const hoverRowOf = (faceHover: string | null) => (!treeHover && faceHover && !sketching ? viewOwnerOf(faceHover) : null);
  // "Hide a sketch once a feature uses it" (Settings, Sketching): the sketch a just-made feature builds from leaves the view; the eye in the tree brings it back
  const hideHintShown = useRef(false);
  const prevFeaturesRef = useRef<Array<Record<string, unknown>> | null>(null);
  const prevDocIdRef = useRef('');
  useEffect(() => {
    const now = (controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>;
    const sameDoc = prevDocIdRef.current === controller.documentId;   // another document has its own F1, F2: its features are never 'added' to this one
    prevDocIdRef.current = controller.documentId;
    const prev = sameDoc ? prevFeaturesRef.current : null;
    prevFeaturesRef.current = now;
    if (!sketchPrefs.hideSketchOnUse) return;
    const hide = sketchesToHide(prev, now);
    if (!hide.length) return;
    const h = lookStore.hidden.value;
    lookStore.hidden.value = { ...h, ids: [...new Set([...h.ids, ...hide])] };
    if (!hideHintShown.current) { hideHintShown.current = true; store.notify(t('app.sketch.hiddenHint'), 'info'); }   // once per session: say why the sketch left the view
  }, [controller.revision]);
  // Suggested mates (F07): two faces of two different parts picked in an assembly, with nothing else going on: a small menu by the pointer lists the mates that fit them
  const lastPointerAt = useRef({ x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2) });   // with no pointer event yet (a selection made by the list or the chat) the menu opens mid-screen, not in the corner
  useEffect(() => {
    const f = (e: PointerEvent): void => { lastPointerAt.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener('pointerup', f, true);
    return () => window.removeEventListener('pointerup', f, true);
  }, []);
  const [mateMenu, setMateMenu] = useState<{ x: number; y: number; a: string; b: string; c?: string; d?: string; kinds: string[]; blocked: Record<string, string> } | null>(null);
  useEffect(() => {
    const d = controller.document() as unknown as { features?: Array<{ type?: string }> } | null;
    const faces = faceNames(store.selection.value);
    // four flat faces: the first two (the walls of a slot, say) on one part, the last two (the faces to centre) on another: one suggestion, Center between
    if (d && store.selection.value.length === 4 && faces.length === 4 && !sketching && !editingId && !mateEditorOpen.value && store.mode.value === 'face') {
      const ins = insertIds(d as never);
      const model4 = controller.selModel();
      const [w1, w2, p1, p2] = faces;
      const flat = !!model4 && faces.every((f) => model4.faceKind(f).type === 'plane');
      if (ins.size && flat && componentOfName(w1, ins) === componentOfName(w2, ins) && componentOfName(p1, ins) === componentOfName(p2, ins) && componentOfName(w1, ins) !== componentOfName(p1, ins)) {
        const blocked4 = blockedMates(d.features ?? [], w1, p1, ['center'], (x, y) => componentOfName(x, ins) === componentOfName(y, ins));
        setMateMenu({ x: lastPointerAt.current.x + 8, y: lastPointerAt.current.y + 8, a: w1, b: w2, c: p1, d: p2, kinds: ['center'], blocked: blocked4 });
        return;
      }
      // two parts, two faces each, but picked in another order: say how to get the Center option (it needs the two walls first, then the part's two faces)
      if (ins.size && flat) {
        const owners = faces.map((f) => componentOfName(f, ins));
        if (new Set(owners).size === 2 && owners.filter((o) => o === owners[0]).length === 2) store.notify(t('app.mate.centerOrder'), 'info');
      }
    }
    if (!d || store.selection.value.length !== 2 || faces.length !== 2 || sketching || editingId || mateEditorOpen.value || store.mode.value !== 'face') { setMateMenu(null); return; }
    const inserts = insertIds(d as never);
    if (!inserts.size) { setMateMenu(null); return; }
    const [a, b] = faces;
    if (componentOfName(a, inserts) === componentOfName(b, inserts)) { setMateMenu(null); return; }
    const model = controller.selModel();
    if (!model) { setMateMenu(null); return; }
    const kinds = suggestMates(model.faceKind(a), model.faceKind(b));
    const blocked = blockedMates(d.features ?? [], a, b, kinds, (x, y) => componentOfName(x, inserts) === componentOfName(y, inserts));
    setMateMenu(kinds.length ? { x: lastPointerAt.current.x + 8, y: lastPointerAt.current.y + 8, a, b, kinds, blocked } : null);
  }, [store.selection.value, store.mode.value, sketching, editingId]);
  const runMateMenu = (kind: string) => {
    const m = mateMenu;
    setMateMenu(null);
    if (!m) return;
    if (m.blocked[kind]) return;
    const draft = { ...newDraft(kind), refs: { a: m.a, b: m.b, ...(m.c && m.d ? { c: m.c, d: m.d } : {}) } };
    const problem = draftProblem(draft);
    if (problem) { store.notify(t(problem), 'error'); return; }
    void timed(() => controller.commit([{ op: 'add', feature: mateFeature(draft) } as never], 'mate')).then((r) => { if (r.ok) store.select([]); redraw((n) => n + 1); });   // a refused mate keeps the two faces picked, so another kind can be tried
  };
  const toggleHideFeature = (id: string) => {
    const h = lookStore.hidden.value;
    lookStore.hidden.value = { ...h, ids: h.ids.includes(id) ? h.ids.filter((x) => x !== id) : [...h.ids, id] };
  };
  const an = analysisStore.opts.value;
  useEffect(() => { app.viewport?.setAnalysis(an); refreshExactCurvature(); }, [an]);
  // hidden components and the exploded view: only the drawn body changes; the exploded arrangement is kept with the file
  const asmHidden = asmState.hidden.value, asmExplode = asmState.explode.value;
  useEffect(() => {
    controller.setDocExtra('explode', isExploded(asmExplode) ? asmExplode : null);
    if (!app.viewport || !app.lastBody) return;
    app.viewport.setHoldView(true);
    try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); }
  }, [asmHidden, asmExplode]);
  // Motion trail: the path of a picked point while the study plays is a line over the model; the next vertex or face picked while Trail is on is the point
  useEffect(() => effect(() => {
    const path = motionState.trailPath.value, tg = motionState.trailTarget.value;
    app.viewport?.setTrail(path.length > 1 ? path : null, tg ? trailColour(tg.comp) : undefined);
  }), []);
  useEffect(() => effect(() => {
    if (!motionState.trailPicking.value) return;
    const name = store.selection.value.at(-1), d = controller.document(), mesh = controller.bodyFaces();
    if (!name || !d || !mesh) return;
    const pick = trailPick(name, mesh as never, insertIds(d as never));
    if (pick) { store.select([]); motionState.setTrail(pick.comp, pick.point); }
  }), []);
  // Suspension: the next vertex or face picked while a hardpoint or a role is waiting for one is that point, or that part
  useEffect(() => effect(() => {
    if (!mechState.picking.value) return;
    const name = store.selection.value.at(-1), d = controller.document(), mesh = controller.bodyFaces();
    if (!name || !d || !mesh) return;
    const pick = trailPick(name, mesh as never, insertIds(d as never));
    if (pick) { store.select([]); void mechState.picked({ comp: pick.comp, point: [pick.point[0]!, pick.point[1]!, pick.point[2]!] }); }
  }), []);
  // Effort curve: the same for its weight and handle points, taking faces while it waits
  useEffect(() => {
    let back: (() => void) | null = null;
    return effect(() => {
      const waiting = !!pressState.state.value.picking;
      if (waiting === !!back) return;
      // not subscribed to the filter this changes
      queueMicrotask(() => {
        if (pressState.state.peek().picking) back ??= takeFacePicking(store, app.viewport, localStorage.getItem('cad.autopick') !== '0');
        else { back?.(); back = null; }
      });
    });
  }, []);
  useEffect(() => effect(() => {
    if (!pressState.state.value.picking) return;
    const name = store.selection.value.at(-1), d = controller.document(), mesh = controller.bodyFaces();
    if (!name || !d || !mesh) return;
    const pick = trailPick(name, mesh as never, insertIds(d as never));
    if (pick) { const q = pickedPoint(name, pick.point, app.viewport?.lastPickPoint() ?? null); store.select([]); void pressState.picked({ comp: pick.comp, point: [q[0]!, q[1]!, q[2]!] }); }
  }), []);
  // the posed badge's Reset puts the parts back: the effort panel follows
  useEffect(() => effect(() => { if (!motionState.pose.value) pressState.poseCleared(); }), []);
  // a motion pose changes only the drawn body, so it is followed by a signals effect made once: a playing study does not redraw App per frame.
  // The pose is drawn with matrices only (the body is built once, each frame writes the placements of the parts); when the poses stop for a moment the exact posed body
  // is built, so picking, highlights and sections see the parts where they are.
  useEffect(() => {
    let first = true, settle: ReturnType<typeof setTimeout> | null = null;
    let rest: { lb: ViewBody; d: unknown; key: string; body: ViewBody | null; keyOf: (n: string) => string | null } | null = null;
    const exact = () => {
      settle = null;
      if (!app.viewport || !app.lastBody) return;
      app.viewport.setHoldView(true);
      try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); }
    };
    const stop = effect(() => {
      const pose = motionState.pose.value;
      pluginJointValues.value;
      if (first) { first = false; return; }
      if (!app.viewport || !app.lastBody) return;
      if (settle) { clearTimeout(settle); settle = null; }
      const d = controller.document();
      const plugin = d ? readPluginJoints((d as unknown as { pluginRuns?: Record<string, { meta?: Record<string, unknown> }> }).pluginRuns).length > 0 && Object.values(pluginJointValues.value).some((v) => Math.abs(v) > 1e-12) : false;
      if (pose && pose.size > 0 && d && !plugin && !isExploded(asmState.explode.value)) {
        const key = [...pose.keys()].sort().join('|') + '#' + [...asmState.hidden.value].sort().join('|');
        if (!rest || rest.lb !== app.lastBody || rest.d !== d || rest.key !== key) {
          const body = shownBody(app.lastBody, true), inserts = insertIds(d as never);
          rest = { lb: app.lastBody, d, key, body, keyOf: (n) => poseKeyOfName(n, inserts, pose, d as never) };
        }
        if (rest.body && app.viewport.setPosed(rest.body, pose, rest.keyOf)) { settle = setTimeout(exact, 300); return; }
      }
      rest = null;
      app.viewport.endPosed();
      exact();
    });
    return () => { stop(); if (settle) clearTimeout(settle); };
  }, []);
  useEffect(() => {
    write('cad.workspace', stored);
    app.viewport?.setHighlightWidth(stored.lineWidth);
    const r = document.documentElement.style;
    r.setProperty('--alpha', String(stored.opacity));
    r.setProperty('--blur', `${stored.blur}px`);
    requestAnimationFrame(() => app.viewport?.resize());
  }, [stored]);
  useEffect(() => { requestAnimationFrame(() => app.viewport?.resize()); }, [layout.value]);
  useEffect(() => { const n = document.querySelector<HTMLElement>('.bottom-nav'); if (n) setNavH(n.offsetHeight); }, [phone, phoneViewport.value]);
  useEffect(() => { if (!phone) { setSheet(null); setTray(false); } }, [phone]);
  useEffect(() => { setSheetSnap('half'); }, [sheet]);   // each sheet opens at its own first snap, not wherever the last one was left

  return {
    host,
    tab,
    setTab,
    theme,
    setTheme,
    iconSet,
    setIconSetState,
    guard,
    setGuard,
    guardSave,
    setGuardSave,
    update,
    setUpdate,
    updateWatch,
    anyDirtyRef,
    alertsOpen,
    setAlertsOpen,
    installEv,
    setInstallEv,
    cleanSig,
    sigCache,
    saveThumbs,
    refSel,
    setRefSel,
    refHover,
    setRefHover,
    ortho,
    setOrthoState,
    codeMode,
    setCodeMode,
    leftTab,
    setLeftTabState,
    asmSection,
    setAsmSection,
    drawerTab,
    setDrawerTab,
    sheet,
    setSheet,
    sheetSnap,
    setSheetSnap,
    navH,
    tray,
    setTray,
    phoneCat,
    setPhoneCat,
    docList,
    setDocList,
    skpOrient,
    skpShown,
    lastStep,
    recogOpen,
    setRecogOpen,
    kindDlg,
    setKindDlg,
    measureRef,
    histFilter,
    setHistFilter,
    selectedId,
    setSelectedId,
    autoPick,
    setAutoPickState,
    autoPickRef,
    startSketchRef,
    subdActiveRef,
    editingIdRef,
    editingId,
    setEditingId,
    pluginRegistry,
    hubOpen,
    setHubOpen,
    setPluginTick,
    meshSolid,
    pickingPath,
    setPickingPath,
    holeCorner,
    setHoleCorner,
    holeSketchRef,
    picked,
    setPicked,
    draft,
    setDraft,
    draftRef,
    pluginPickRef,
    cornerSelRef,
    pickQueueRef,
    beforeRef,
    previewHint,
    previewDiag,
    setPreviewDiag,
    neutralHint,
    problemPoke,
    setProblemPoke,
    previewIsChecking,
    setPreviewHint,
    onPreviewResult,
    sketching,
    setSketching,
    offsetFace,
    setOffsetFace,
    offsetVal,
    setOffsetVal,
    lookChip,
    setLookChip,
    sketchHint,
    setSketchHint,
    constructionMode,
    setConstructionMode,
    constructionModeRef,
    projectSelRef,
    toolTolRef,
    sketchMoveRef,
    sketchDragEndRef,
    sketchConfirmRef,
    sketchingRef,
    lastPressOnCanvas,
    scriptTabRef,
    ctxMenuRef,
    sketchCancelRef,
    sketchToolId,
    setSketchToolId,
    toolOut,
    setToolOut,
    dwellRef,
    sketchToolRef,
    seedBufRef,
    seedAtRef,
    coordBox,
    setCoordBox,
    underlayOpen,
    setUnderlayOpen,
    underlayMoveRef,
    calib,
    setCalibState,
    calibRef,
    pendingTypedRef,
    typedExprRef,
    lastPointerTypeRef,
    fieldSeed,
    setFieldSeed,
    textPickRef,
    textPickKindRef,
    eqResultRef,
    entityOut,
    setEntityOut,
    selEntityRef,
    hoverRef,
    sketchPrefs,
    setSketchPrefs,
    triPrefs,
    setTriPrefs,
    navPrefs,
    setNavPrefs,
    piePrefs,
    changePie,
    massPrefs,
    changeMass,
    exportPrefs,
    changeExport,
    knurlAsk,
    setKnurlAsk,
    knurlFail,
    setKnurlFail,
    groundSpacing,
    changeGroundSpacing,
    changeNav,
    blankPart,
    withViewUp,
    showDocUpAxis,
    triRef,
    updatePrefs,
    prefsRef,
    hotConstraint,
    setHotConstraint,
    hoverFocus,
    setHoverFocus,
    hoverFocusTimer,
    selConstraint,
    setSelConstraint,
    showFree,
    setShowFree,
    freeState,
    setFreeState,
    freeSeq,
    conTip,
    setConTip,
    placeConTip,
    conTipOver,
    reportOpen,
    setReportOpen,
    planePick,
    setPlanePick,
    redefinePlaneRef,
    startOnFeatureRef,
    reportSnap,
    setReportSnap,
    hoverTip,
    setHoverTip,
    dimMenu,
    setDimMenu,
    dimDragRef,
    markDragRef,
    dimEdit,
    setDimEdit,
    dimTabRef,
    viewTick,
    multiSelRef,
    toolEntitiesRef,
    boxRect,
    setBoxRect,
    defining,
    setDefining,
    sketchBoxRef,
    exportOpen,
    setExportOpen,
    printPlateDlg,
    setPrintPlateDlg,
    renderDlg,
    setRenderDlg,
    exportVisible,
    setExportVisible,
    exportQuality,
    setExportQuality,
    exportRefMeshes,
    exportRefMeshesRef,
    setExportRefMeshes,
    exportChord,
    setExportChord,
    bodyDoubleRef,
    treeKeyRef,
    sketchHoverRef,
    sketchDoubleRef,
    sketchSelectRef,
    toolStateRef,
    lastOutRef,
    lastPosRef,
    sketchPointerRef,
    sketchKeyRef,
    sketchUndoRef,
    sketchRedoRef,
    touchRef,
    touchPlaceRef,
    samples,
    setSamples,
    restore,
    setRestore,
    recoverOpen,
    setRecoverOpen,
    pyNotes,
    setPyNotes,
    importReport,
    setImportReport,
    saveAsOpen,
    setSaveAsOpen,
    dragging,
    setDragging,
    palette,
    setPalette,
    shortcutSheet,
    setShortcutSheet,
    settings,
    setSettings,
    drawingOpen,
    setDrawingOpen,
    redraw,
    stored,
    phone,
    phoneOrTablet,
    ws,
    fieldNow,
    lk,
    hid,
    partName,
    useMatColour,
    setUseMatColour,
    editingMaterial,
    setEditingMaterial,
    appearance,
    setTreeHover,
    setFolderHover,
    compAppearances,
    selComp,
    refWorld,
    lightRef,
    hoverRowOf,
    mateMenu,
    setMateMenu,
    runMateMenu,
    toggleHideFeature,
    an,
  };
}
