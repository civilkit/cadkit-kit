// The dialogs and sheets over the workspace (WorkspaceDialogs), moved from main.tsx's JSX return.
import { openSuspensionSample } from './mech/openSample';
import { applyAccent, saveAccent, savedAccent } from './accentColour';
import { WhatsNewCallout } from './WhatsNewCallout';
import { availableLocales, locale as localeSignal, PSEUDO, setLocale } from '@kit/i18n';
import { type Workspace } from '@kit/store';
import { CommandPalette, Icon, StatusBar, Toast, NotificationHistory, Sheet, BottomNav, ToolTray, SPLIT_FRACTION, BROWSE_FRACTION } from '@kit/ui';
import { PhoneEditBar } from './PhoneEdit';
import { ToolGrid } from './ToolGrid';
import { exportPrintPlate3mf, type PlateLayoutResult } from './printPlate';
import { PrintPlateDialog } from './PrintPlateDialog';
import { RenderDialog } from './render/RenderDialog';
import { LibraryDialog } from './LibraryDialog';
import { HubDialog } from './hub/HubDialog';
import { partItem } from './library/entries';
import { DiscardDialog } from './DiscardDialog';
import { KnurlExportAsk, KnurlExportFailed } from './KnurlExportDialog';
import { browserKV } from './files/storage';
import { chipOf } from './kernelService';
import { retireSlot } from './files/retire';
import { RestoreDialog, RecoverDialog, SaveAsDialog, DropOverlay } from './files/FileDialogs';
import { ImportReportDialog } from './files/ImportReportDialog';
import { PyImportNotesDialog } from './files/PyImportNotesDialog';
import { embedModeAfterSaveAs } from './files/viewCache';
import { cachedChip } from './files/cachedChip';
import { pyPreview } from './files/pycadPreview';
import { MoveGroupDialog } from './MoveGroupDialog';
import { RefTieDialog } from './RefTieDialog';
import { TeardropDialog } from './TeardropDialog';
import { HelpButton, HelpHost } from './HelpButton';
import { ShortcutSheet } from './ShortcutSheet';
import { MeshImportDialog } from './meshes/MeshImportDialog';
import { ImportKindDialog, readChoice } from './files/ImportKindDialog';
import { SldasmHost } from './files/openAssembly';
import { RecogniseDialog } from './recognise/RecogniseDialog';
import { type PlaneKind } from './meshes/meshEdit';
import { SKETCH_TAB, activeRibbonTab } from './toolbarModel';
import { SketchReadout, ModelReadout } from './sketchReadout';
import { uppForPercent } from './sketchStatus';
import { saveSketchPrefs } from './sketchPrefs';
import { SketchNotes } from './SketchBar';
import { SketchReportSheet } from './SketchReport';
import { sketchReport } from './reportData';
import { SettingsDialog } from './SettingsDialog';
import { applyTheme } from './theme';
import { chooseIconSet } from './iconSetPref';
import { t } from './i18n';
import { CatalogGhost } from './catalog/CatalogPanel';
import { libraryRegistry } from './library';
import { PieHost } from './PieRing';
import { docUpAxis, loadNavPrefs } from './navPrefs';
import { cacheSize, clearOnlineCache, online, setOnlineEnabled } from './onlineRuntime';
import { saveTriPrefs } from './triball/triballPrefs';
import { MotionTimeline } from './motion/MotionTimeline';
import { DrawingWorkspace } from './drawing/DrawingWorkspace';
import { resetLayout } from './useLayout';
import { LAYOUT_KEY, layoutPref } from './layoutMode';
import { makeDrawingHost } from './drawing/host';
import { HoverScope } from './appChrome';
import { agentLink, app, base, controller, files, hubStore, importing, kernelRouter, mechState, motionState, platform, pluginManager, siteLinks, snapshots, store, tabSet, timed, write } from './appContext';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { TeardropChoice } from './TeardropDialog';
import type { CatalogItem } from './catalog/shapes';
import type { JSX } from 'preact';
import type { ExportPrefs } from './exportPrefs';
import type { MassPrefs } from './massPrefs';
import type { NavPrefs } from './navPrefs';
import type { PiePrefs } from './piePrefs';
import type { DesignCheckProps } from './CheckPanel';
import type { StatusItem, Command, SheetSnap, RibbonEntry, RibbonGroup, FeatureRow } from '@kit/ui';
import type { EmbedMode, ViewData } from './files/viewCache';
import type { SketchChrome } from './toolbarModel';
import type { StlUnit } from '@kit/io';
import type { PartDoc, SketchSolverStatus } from '@ck/part-model';
import type { FastenerWizardState } from './fasteners';
import type { MeshRec } from './meshes/meshDoc';
import type { PropParams } from './propData';
import type { MarineParams } from './marineData';
import type { ImpellerParams } from './impellerData';
import type { KnurlParams } from './knurl';
import type { KnurlOwner } from './knurlEdit';
import type { ScrewParams } from './screw';
import type { WasherParams } from './washer';
import type { SpringParams } from './spring';
import type { CaseParams } from './case';
import type { PluginSel } from './pluginRun';
import type { TrayParams } from './tray';
import type { FastenHole, HoleIndex } from './fastenHole';
import type { BearingParams } from './bearing';
import type { BikeParams } from './bikeGear';
import type { BikeFrameParams } from './bikeFrame';
import type { FrameParams } from './frame/frameLib';
import type { Draft3, P3 as P3d } from './sketch3d/model';
import type { EmbeddedView } from '@kit/viewdata';
import type { FieldSpec, SketchDraft } from '@kit/sketch';
import type { FeatureStatus } from '@kit/store';
import type { FileManager } from './files/fileManager';
import type { ImportPart } from './files/importReport';
import type { SkpOrient } from './files/skpImport';
import type { ImportKind } from './files/ImportKindDialog';
import type { LibraryActions } from './library/LibraryBrowser';
import type { MeshKind, MeshProbe } from './meshes/meshImport';
import type { EditOp } from '@ck/session';
import type { Diagnosis } from './errorSummary';
import type { RecentEntry } from './files/recent';
import type { PhoneCategory } from './phoneTools';
import type { PlateBodyInput } from './printPlate';
import type { PyImportNotes } from './files/PyImportNotesDialog';
import type { RenderInput } from './render/renderInput';
import type { Autosave } from './files/autosave';
import type { Stage, Outcome } from './recognise/RecogniseDialog';
import type { SampleEntry } from './LibraryDialog';
import type { SaveThumbs } from './files/saveThumb';
import type { SketchPrefs } from './sketchPrefs';
import type { Theme } from './theme';
import type { TriPrefs } from './triball/triballPrefs';
import type { SheetActions } from './sheet/sheetCommands';
import type { ExportNotice } from './exportFiles';
import type { SketchControls } from './SketchBar';
import type { UpdateWatch } from './updateCheck';
import type { WarningEntry } from './featureWarnings';

export interface WorkspaceDialogsProps {
  addTeardrop: (choice: TeardropChoice) => Promise<void>;
  alertsOpen: boolean;
  answerKnurl: (a: { choice: "include" | "plain" | "cancel"; remember: boolean; }) => void;
  autoUpdate: boolean;
  catalog: { onItemDown: (item: CatalogItem, e: JSX.TargetedPointerEvent<HTMLElement>) => void; onItemKey: (item: CatalogItem) => void; disarm: () => void; arm: (id: string) => void; };
  changeAutoUpdate: (v: boolean) => void;
  changeExport: (patch: Partial<ExportPrefs>) => void;
  changeMass: (patch: Partial<MassPrefs>) => void;
  changeNav: (patch: Partial<NavPrefs>) => void;
  changePie: (patch: Partial<PiePrefs>) => void;
  check: { props: DesignCheckProps; chip: StatusItem | null; badge: number; };
  chooseEmbed: (m: EmbedMode) => void;
  chooseKnurl: (c: "plain" | "cancel") => void;
  chrome: SketchChrome;
  commands: Command[];
  commandsRef: { current: Command[] };
  commitMeshImport: (unit: StlUnit, ground: boolean, scale?: number) => void;
  confirmSketch: () => Promise<string | null>;
  doc: PartDoc | null;
  dragging: boolean;
  drawerEl: () => JSX.Element;
  drawingOpen: boolean;
  editingFeature: Record<string, unknown> | null;
  editingNow: boolean | FastenerWizardState | Record<string, unknown> | MeshRec | { params: PropParams; roles: Record<string, string> | null; hubId?: string; marine?: MarineParams; } | { params: ImpellerParams; roles: Record<string, string> | null; hubId?: string; } | { params: KnurlParams; reason: string | null; edit?: { owner: KnurlOwner; } | { cosmeticIndex: number; }; refusal?: string | null; } | { params: ScrewParams; } | { params: WasherParams; } | { params: SpringParams; } | { params: CaseParams; } | { sel: PluginSel | null; } | { params: TrayParams; } | { pick: string; all: FastenHole[]; selected: FastenHole[]; pattern: FastenHole[]; ix: HoleIndex; } | { params: BearingParams; } | { params: BikeParams; } | { frame: BikeFrameParams; } | { params: FrameParams; editId: string | null; } | { editId: string | null; draft: Draft3; };
  editorGone: boolean;
  embedMode: EmbedMode;
  embedNow: () => boolean;
  embedOpt: (on: boolean, v: ViewData | null) => { embed: (w: { name: string; }) => Promise<EmbeddedView | null>; } | { embed?: undefined; };
  entityOut: { fields: FieldSpec[]; x: number; y: number; } | null;
  exportPrefs: ExportPrefs;
  facts: { faces: number; triangles: number; rebuildMs: number | null; };
  failures: FeatureStatus[];
  fileIds: Set<string>;
  finishSave: (r: Awaited<ReturnType<FileManager["save"]>>, saved: PartDoc | null, written?: PartDoc | null) => void;
  guard: (() => void) | null;
  guardSave: (() => Promise<void>) | null;
  guarded: (go: () => void | Promise<void>) => Promise<void>;
  helpContext: () => { sketch3d: boolean; wizard: string | null; feature: string | null; sketching: boolean; tool: string | null; };
  hoverLabel: (n: string | null) => string | null;
  hubOpen: boolean;
  iconSet: "solidcraft" | "default";
  importReport: { name: string; parts: ImportPart[]; viewOnly: boolean; repair: () => void; } | null;
  importSkpBytes: (bytes: Uint8Array, file: string, hidden?: boolean, orient?: SkpOrient) => Promise<void>;
  importSkpMesh: (bytes: Uint8Array, file: string, hidden?: boolean, replaceId?: string) => Promise<void>;
  importStepFeature: (text: string, file: string) => Promise<void>;
  importStepText: (text: string, file: string) => Promise<void>;
  isDirty: () => boolean;
  kindDlg: { kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean; } | null;
  knurlAsk: { count: number; resolve(c: "include" | "plain" | "cancel"): void; } | null;
  knurlFail: { reason: "timeout" | "failed"; message: string; resolve(c: "plain" | "cancel"): void; } | null;
  lastStep: { current: { text: string; name: string; positions: ArrayLike<number>; box: { min: number[]; max: number[]; }; } | null };
  left: JSX.Element | null;
  libraryActions: LibraryActions;
  load: (text: string, o?: Parameters<(text: string, o?: { file?: string | null; keep?: boolean; restored?: boolean; keepView?: boolean; quiet?: boolean; preview?: ViewData; }) => Promise<boolean>>[1]) => Promise<boolean>;
  massPrefs: MassPrefs;
  meshDlg: { name: string; kind: MeshKind; bytes: Uint8Array; mtl?: string; buffers?: Record<string, Uint8Array>; probe: MeshProbe; unit: StlUnit; } | null;
  meshPick: { stage: "aim"; } | { stage: "plane"; pos: P3d; normal: P3d; } | null;
  moveDelta: (refs: Array<{ body: string; }>, v: [number, number, number]) => EditOp[];
  moveDlg: { name: string; refs: Array<{ body: string; }>; } | null;
  multiSelRef: { current: string[] };
  navH: number;
  navPrefs: NavPrefs;
  onPreviewResult: (r: { ok: boolean; hint?: string; diagnosis?: Diagnosis | null; stale?: boolean; }) => void;
  openBearing: () => void;
  openDrawer: () => void;
  openRecent: (e: RecentEntry) => void;
  openRecognised: (script: string) => Promise<void>;
  openScrew: () => void;
  palette: boolean;
  phone: boolean;
  phoneCat: string | null;
  phoneCats: PhoneCategory[];
  phoneOrTablet: boolean;
  pickMtlForDialog: () => undefined;
  piePrefs: PiePrefs;
  printPlateDlg: { bodies: PlateBodyInput[]; partName: string; } | null;
  propsBody: JSX.Element;
  pyNotes: PyImportNotes | null;
  recogOpen: boolean;
  recoverOpen: boolean;
  redraw: Dispatch<StateUpdater<number>>;
  renderDlg: RenderInput | null;
  reportOpen: boolean;
  reportSnap: SheetSnap;
  restore: Autosave | null;
  restoreSession: (a: Autosave) => Promise<boolean>;
  ribbonCommands: Command[];
  ribbonLayout: Record<string, { id: string; entries: RibbonEntry[]; }[]> | { Sketch: RibbonGroup[]; };
  right: JSX.Element | null;
  rightMode: "docked" | "floating" | "off";
  rows: FeatureRow[];
  runRecognise: (stage: (s: Stage) => void) => Promise<Outcome>;
  samples: SampleEntry[] | null;
  saveAsOpen: boolean;
  saveThumbs: SaveThumbs;
  selText: string;
  selectConstraintTargets: (id: string) => void;
  setAlertsOpen: Dispatch<StateUpdater<boolean>>;
  setDrawerTab: Dispatch<StateUpdater<string>>;
  setDrawingOpen: Dispatch<StateUpdater<boolean>>;
  setGuard: Dispatch<StateUpdater<(() => void) | null>>;
  setGuardSave: Dispatch<StateUpdater<(() => Promise<void>) | null>>;
  setHubOpen: Dispatch<StateUpdater<boolean>>;
  setIconSetState: Dispatch<StateUpdater<"solidcraft" | "default">>;
  setImportReport: Dispatch<StateUpdater<{ name: string; parts: ImportPart[]; viewOnly: boolean; repair: () => void; } | null>>;
  setKindDlg: Dispatch<StateUpdater<{ kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean; } | null>>;
  setMeshDlg: Dispatch<StateUpdater<{ name: string; kind: MeshKind; bytes: Uint8Array; mtl?: string; buffers?: Record<string, Uint8Array>; probe: MeshProbe; unit: StlUnit; } | null>>;
  setMoveDlg: Dispatch<StateUpdater<{ name: string; refs: Array<{ body: string; }>; } | null>>;
  setPalette: Dispatch<StateUpdater<boolean>>;
  setPhoneCat: Dispatch<StateUpdater<string | null>>;
  setPluginTick: Dispatch<StateUpdater<number>>;
  setPrintPlateDlg: Dispatch<StateUpdater<{ bodies: PlateBodyInput[]; partName: string; } | null>>;
  setPyNotes: Dispatch<StateUpdater<PyImportNotes | null>>;
  setRecogOpen: Dispatch<StateUpdater<boolean>>;
  setRecoverOpen: Dispatch<StateUpdater<boolean>>;
  setRenderDlg: Dispatch<StateUpdater<RenderInput | null>>;
  setReportOpen: Dispatch<StateUpdater<boolean>>;
  setReportSnap: Dispatch<StateUpdater<SheetSnap>>;
  setRestore: Dispatch<StateUpdater<Autosave | null>>;
  setSamples: Dispatch<StateUpdater<SampleEntry[] | null>>;
  setSaveAsOpen: Dispatch<StateUpdater<boolean>>;
  setSettings: Dispatch<StateUpdater<boolean>>;
  setSheet: Dispatch<StateUpdater<"tree" | "props" | "diag" | "motion" | null>>;
  setSheetSnap: Dispatch<StateUpdater<SheetSnap>>;
  setShortcutSheet: Dispatch<StateUpdater<boolean>>;
  setSketchPrefs: Dispatch<StateUpdater<SketchPrefs>>;
  setTab: Dispatch<StateUpdater<string>>;
  setTeardrop: Dispatch<StateUpdater<{ hole: FastenHole; others: FastenHole[]; } | null>>;
  setTheme: Dispatch<StateUpdater<Theme>>;
  setTray: Dispatch<StateUpdater<boolean>>;
  setTriPrefs: Dispatch<StateUpdater<TriPrefs>>;
  settings: boolean;
  sheet: "tree" | "props" | "diag" | "motion" | null;
  sheetSnap: SheetSnap;
  sheetUi: { actions: SheetActions; nodes: JSX.Element | null; isSheet: boolean; flatOpen: boolean; };
  shortcutSheet: boolean;
  showNotices: (ns: ExportNotice[]) => void;
  sketchCommands: Command[];
  sketchControls: SketchControls | null;
  sketchDraftNow: SketchDraft | null;
  sketchKeyRef: { current: ((e: KeyboardEvent) => boolean) | null };
  sketchOnMeshPlane: (kind: PlaneKind) => Promise<void>;
  sketchPrefs: SketchPrefs;
  sketchUndoRef: { current: (() => void) | null };
  sketching: { id: string; name: string; plane?: string; } | null;
  stNow: SketchSolverStatus | null;
  stopMeshPick: () => void;
  stored: Workspace;
  tab: string;
  teardrop: { hole: FastenHole; others: FastenHole[]; } | null;
  theme: Theme;
  toggleAlerts: () => void;
  toggleDrawer: () => void;
  toggleSheet: (id: "tree" | "props" | "diag") => void;
  tray: boolean;
  triPrefs: TriPrefs;
  updatePrefs: (patch: Partial<SketchPrefs>) => void;
  updateWatch: { current: UpdateWatch | null };
  warnEntries: WarningEntry[];
  withViewUp: (d: PartDoc) => PartDoc;
  ws: Workspace;
}

export function WorkspaceDialogs(props: WorkspaceDialogsProps) {
  const { addTeardrop, alertsOpen, answerKnurl, autoUpdate, catalog, changeAutoUpdate, changeExport, changeMass, changeNav, changePie, check, chooseEmbed, chooseKnurl, chrome, commands, commandsRef, commitMeshImport, confirmSketch, doc, dragging, drawerEl, drawingOpen, editingFeature, editingNow, editorGone, embedMode, embedNow, embedOpt, entityOut, exportPrefs, facts, failures, fileIds, finishSave, guard, guardSave, guarded, helpContext, hoverLabel, hubOpen, iconSet, importReport, importSkpBytes, importSkpMesh, importStepFeature, importStepText, isDirty, kindDlg, knurlAsk, knurlFail, lastStep, left, libraryActions, load, massPrefs, meshDlg, meshPick, moveDelta, moveDlg, multiSelRef, navH, navPrefs, onPreviewResult, openBearing, openDrawer, openRecent, openRecognised, openScrew, palette, phone, phoneCat, phoneCats, phoneOrTablet, pickMtlForDialog, piePrefs, printPlateDlg, propsBody, pyNotes, recogOpen, recoverOpen, redraw, renderDlg, reportOpen, reportSnap, restore, restoreSession, ribbonCommands, ribbonLayout, right, rightMode, rows, runRecognise, samples, saveAsOpen, saveThumbs, selText, selectConstraintTargets, setAlertsOpen, setDrawerTab, setDrawingOpen, setGuard, setGuardSave, setHubOpen, setIconSetState, setImportReport, setKindDlg, setMeshDlg, setMoveDlg, setPalette, setPhoneCat, setPluginTick, setPrintPlateDlg, setPyNotes, setRecogOpen, setRecoverOpen, setRenderDlg, setReportOpen, setReportSnap, setRestore, setSamples, setSaveAsOpen, setSettings, setSheet, setSheetSnap, setShortcutSheet, setSketchPrefs, setTab, setTeardrop, setTheme, setTray, setTriPrefs, settings, sheet, sheetSnap, sheetUi, shortcutSheet, showNotices, sketchCommands, sketchControls, sketchDraftNow, sketchKeyRef, sketchOnMeshPlane, sketchPrefs, sketchUndoRef, sketching, stNow, stopMeshPick, stored, tab, teardrop, theme, toggleAlerts, toggleDrawer, toggleSheet, tray, triPrefs, updatePrefs, updateWatch, warnEntries, withViewUp, ws } = props;
  mechState.sampleOpener(() => void guarded(() => openSuspensionSample({   // the Suspension section's one-click sample
    list: async () => platform.listSamples?.(), read: async (url) => (await fetch(url)).text(),
    load: (text) => load(text, { file: null }), note: (x) => files.noteSample(x.id, x.title, x.url),
    showPanel: () => commandsRef.current.find((c) => c.id === 'motion-suspension')?.run(),
  })));
  return (
    <>
      {rightMode === 'docked' ? right : null}
      {ws.drawerOpen ? drawerEl() : null}
      {drawingOpen && doc ? (() => {
        const h = makeDrawingHost(controller, { save: (n, d, m) => platform.saveFile(n, d, m), notify: (x, l) => store.notify(x, l ?? 'info'), changed: () => redraw((n) => n + 1), close: () => setDrawingOpen(false), upAxis: app.viewport?.getUpAxis() ?? 'y' });
        return h ? <DrawingWorkspace host={h} /> : null;
      })() : null}
      <Toast notices={store.notices.value} onDismiss={store.alerts.dismiss} />
      {alertsOpen ? <NotificationHistory history={store.alerts.history.value} onClose={() => setAlertsOpen(false)} onClear={() => { store.alerts.clearHistory(); setAlertsOpen(false); }} /> : null}
      <HelpHost context={() => helpContext()} />
      <PieHost commands={() => commandsRef.current} />
      <WhatsNewCallout />
      <div class="status-wrap">
        <HoverScope>{(hv) => (
        <StatusBar help={<HelpButton topic="guide" />} links={siteLinks()} alerts={{ total: store.alerts.history.value.filter((n) => n.level === 'warning' || n.level === 'error').length, unread: store.alerts.unread.value, unreadErrors: store.alerts.unreadErrors.value, open: alertsOpen, onToggle: toggleAlerts }} hover={hoverLabel(hv)} busy={(store.busy.value && !(importing.value && app.importTab !== tabSet.activeId)) || store.cached.value} busyText={store.cached.value && !store.busy.value ? t('app.status.rebuilding') : undefined}
          sketch={sketching ? <><SketchReadout snapOn={sketchPrefs.snapOn} gridOn={sketchPrefs.gridSnap} gridBase={sketchPrefs.gridSpacing}
            onSnap={(on) => updatePrefs({ snapOn: on })} onGrid={(on) => updatePrefs({ gridSnap: on })} onSpacing={(mm) => updatePrefs({ gridSpacing: mm })} onZoom={(pct) => app.viewport?.setSketchZoom(uppForPercent(pct))} />
            {sketchControls && !chrome.bar ? <SketchNotes hint={sketchControls.hint} selected={sketchControls.selected} onClearSelection={sketchControls.onClearSelection} /> : null}</> : <ModelReadout />}
          items={[
            ...(selText ? [{ label: t('app.status.selection'), value: selText }] : []),
            ...(warnEntries.length ? [{ label: t('app.status.warnings'), value: String(warnEntries.length), tone: 'warn' as const, title: t('app.status.warnings.tip'), onClick: () => { setDrawerTab('diagnostics'); openDrawer(); } }] : []),
            { low: true, label: t('app.status.features'), value: String(rows.length) },
            { low: true, label: t('app.status.faces'), value: String(facts.faces) },
            { low: true, label: t('app.status.triangles'), value: String(facts.triangles) },
            ...(cachedChip(store.cached.value, pyPreview.value) ? [cachedChip(store.cached.value, pyPreview.value)!] : []),
            ...(agentLink.state.value.state === 'connected' ? [{ label: t('agent.chip'), value: t(agentLink.allowEdit.value ? 'agent.chip.edit' : 'agent.chip.view'), tone: agentLink.allowEdit.value ? 'warn' as const : 'ok' as const, title: t('agent.chip.tip'), onClick: () => setSettings(true) }] : []),
            ...(check.chip ? [check.chip] : []),
            ...(kernelRouter.prefs.value.mode === 'local' ? [{ label: t('app.status.kernel'), ...chipOf(kernelRouter.status.value), title: t('app.status.kernel.tip'),
              onClick: () => { try { localStorage.setItem('cad.settingsTab', 'kernel'); } catch { /* private window */ } setSettings(true); } }] : []),
            ...(facts.rebuildMs !== null && !store.cached.value ? [{ low: true, label: t('app.status.lastRebuild'), value: t('app.status.secondsUnit', { value: (facts.rebuildMs / 1000).toFixed(1) }) }] : []),
            { label: t('app.status.errors'), value: String(failures.filter((f) => !f.blockedBy).length) + (failures.some((f) => f.blockedBy) ? ' ' + t('app.status.blocked', { n: failures.filter((f) => f.blockedBy).length }) : ''), tone: failures.length ? ('err' as const) : ('ok' as const) },
          ]}
          drawerOpen={phone ? sheet === 'diag' : ws.drawerOpen} onToggleDrawer={toggleDrawer} />
        )}</HoverScope>
      </div>
      {phone && sketching ? (
        <div class="sketch-actions" role="toolbar" aria-label={t('app.sketch.act.label')}>
          <button class="sa-btn sa-done" data-act="done" onClick={() => { setTray(false); void confirmSketch(); }}><Icon name="check" size={22} /><span>{t('app.sketch.act.done')}</span></button>
          <button class="sa-btn" data-act="cancel-shape" onClick={() => sketchKeyRef.current?.({ key: 'Escape', preventDefault() { /* a button, not a key */ } } as KeyboardEvent)}><Icon name="close" size={22} /><span>{t('app.sketch.act.cancelShape')}</span></button>
          <button class="sa-btn" data-act="undo" onClick={() => sketchUndoRef.current?.()}><Icon name="undo" size={22} /><span>{t('app.sketch.act.undo')}</span></button>
          <button class="sa-btn" data-act="delete" disabled={!entityOut && !multiSelRef.current.length} onClick={() => sketchKeyRef.current?.({ key: 'Delete', preventDefault() { /* a button, not a key */ } } as KeyboardEvent)}><Icon name="trash" size={22} /><span>{t('app.sketch.act.delete')}</span></button>
        </div>
      ) : null}
      {phone ? (
        <div class="nav-wrap">
        {tray ? <ToolTray commands={ribbonCommands} activeTab={activeRibbonTab(tab, !!sketching)} onTab={setTab} layout={ribbonLayout} hidden={fileIds} onlyTab={sketching ? SKETCH_TAB : undefined}
          tabLabel={(x) => (x === SKETCH_TAB && sketching ? t('app.sketch.editing', { name: sketching.name }) : undefined)} caption={(c) => t('rb.' + c.id, undefined, c.label)} onDone={() => setTray(false)} /> : null}
        {phoneCat && !sketching && !(editingFeature && !editorGone) ? <ToolGrid category={phoneCats.find((c) => c.id === phoneCat) ?? phoneCats[0]} commands={commands} onDone={() => setPhoneCat(null)} notify={(x) => store.notify(x, 'info')} /> : null}
        {editingFeature && !editorGone && !sketching ? <PhoneEditBar />
          : sketching ? <BottomNav items={[
          { id: 'tools', label: t('app.nav.tools'), icon: <Icon name="tools" size={22} />, pressed: tray },
          { id: 'tree', label: t('app.nav.tree'), icon: <Icon name="folder" size={22} />, pressed: sheet === 'tree' },
          { id: 'props', label: t('app.nav.props'), icon: <Icon name="edit" size={22} />, pressed: sheet === 'props' },
          { id: 'diag', label: t('app.nav.diag'), icon: <Icon name="drawer" size={22} />, pressed: sheet === 'diag', badge: failures.length || (controller.rejection() ? 1 : 0) || warnEntries.length, bad: failures.length > 0 || !!controller.rejection() },
        ]} onPick={(id) => { if (id === 'tools') { setSheet(null); setTray((v) => !v); } else toggleSheet(id as 'tree' | 'props' | 'diag'); }} /> : <BottomNav items={phoneCats.map((c) => ({ id: 'cat:' + c.id, label: t('rail.' + c.id, undefined, c.id), icon: <Icon name={c.icon} size={22} />, pressed: phoneCat === c.id }))}
          onPick={(id) => { setSheet(null); setTray(false); const k = id.slice(4); setPhoneCat((cur) => (cur === k ? null : k)); }} />}
        </div>
      ) : null}
      {phone ? (
        <Sheet open={sheet !== null} onClose={() => setSheet(null)} snap={sheetSnap} onSnap={setSheetSnap} docked fractions={sheet === 'props' ? SPLIT_FRACTION : BROWSE_FRACTION} modal={sheetSnap === 'full' && sheet !== 'props'} bottom={navH} class={sheet === 'props' && editingNow ? 'editing' : undefined}
          title={sheet === 'props' ? (editingFeature && editingNow ? t('feature.' + String(editingFeature.type), undefined, String(editingFeature.type)) : t('app.nav.props')) : sheet === 'diag' ? t('app.nav.diag') : sheet === 'motion' ? t('motion.study.title') : t('app.nav.tree')}>
          {sheet === 'tree' ? left : sheet === 'props' ? propsBody : sheet === 'diag' ? drawerEl() : sheet === 'motion' ? <MotionTimeline store={motionState} hasClip embedded /> : null}
        </Sheet>
      ) : null}
      {sketching && reportOpen && phoneOrTablet && sketchDraftNow ? <SketchReportSheet report={sketchReport(sketchDraftNow, stNow)} onSelect={selectConstraintTargets} onClose={() => setReportOpen(false)} snap={reportSnap} onSnap={setReportSnap} bottom={phone ? navH : 0} /> : null}
      {shortcutSheet ? <ShortcutSheet commands={commands} onClose={() => setShortcutSheet(false)} /> : null}
      {palette ? <CommandPalette commands={sketchCommands.length ? [...commands, ...sketchCommands] : commands} pinned={['view-iso', 'fit', 'undo', 'redo', 'samples', 'settings']} onClose={() => setPalette(false)} /> : null}
      {samples ? <LibraryDialog samples={samples} thumbBase={base} registry={libraryRegistry()} onOpenPart={(data, lib) => { setSamples(null); libraryActions.openNew(data, lib); }} canInsert={!!doc} onInsertPart={(e) => { setSamples(null); catalog.onItemKey(partItem(e)); }} onWizard={(id) => { setSamples(null); if (id === 'screw') openScrew(); else openBearing(); }} onOpenHub={() => { setSamples(null); setHubOpen(true); }} onClose={() => setSamples(null)} recent={files.recent()} recentThumbs={files.recentThumbs()} onPickRecent={openRecent}
        onPick={(s) => { setSamples(null); guarded(async () => { const r = await fetch(s.url); await load(await r.text(), { file: null }); files.noteSample(s.id, s.title, s.url); }); }} /> : null}
      {hubOpen ? <HubDialog store={hubStore} libraryRegistry={libraryRegistry()} pluginManager={pluginManager} onPluginInstalled={() => setPluginTick((n) => n + 1)} onClose={() => setHubOpen(false)} /> : null}
      {moveDlg ? <MoveGroupDialog name={moveDlg.name} count={moveDlg.refs.length} onChange={(v) => { if (v.every((x) => x === 0)) void controller.cancelPreview(); else void controller.preview(moveDelta(moveDlg.refs, v), 250).then(onPreviewResult); }} onCancel={() => { void controller.cancelPreview(); setMoveDlg(null); }} onMove={async (v) => { const d = moveDlg; await controller.cancelPreview(); const c = await timed(() => controller.commit(moveDelta(d.refs, v), 'move folder')); setMoveDlg(null); if (!c.ok) store.notify(c.hints?.map((h) => h.hint).join('; ') || 'move failed'); redraw((n) => n + 1); }} /> : null}
      <RefTieDialog controller={controller} />
      {teardrop ? <TeardropDialog hole={teardrop.hole} others={teardrop.others} up={docUpAxis(doc as never) ?? loadNavPrefs().upAxis} onAdd={(c) => void addTeardrop(c)} onClose={() => setTeardrop(null)} /> : null}
      {renderDlg ? <RenderDialog input={renderDlg} onSave={(name, png) => { void platform.saveFile(name, png, 'image/png'); }} onClose={() => setRenderDlg(null)} /> : null}
      {printPlateDlg ? (
        <PrintPlateDialog
          bodies={printPlateDlg.bodies}
          partName={printPlateDlg.partName}
          detectSlicers={() => (platform.detectSlicers ? platform.detectSlicers() : Promise.resolve([]))}
          onExportPlate={async (layout: PlateLayoutResult) => {
            const r = await exportPrintPlate3mf(layout, printPlateDlg.partName);
            if (r.file) await platform.saveFile(r.file.name, r.file.data, r.file.mime);
            showNotices(r.notices);
          }}
          onSendToSlicer={async (slicerId: string, slicerName: string, layout: PlateLayoutResult) => {
            const r = await exportPrintPlate3mf(layout, printPlateDlg.partName);
            if (!r.file) { showNotices(r.notices); return; }
            const bytes = r.file.data as Uint8Array;
            if (platform.openInSlicer) {
              const res = await platform.openInSlicer(slicerId, bytes, r.file.name);
              if (res.mode === 'launched') store.notify(t('printPlate.sent', { file: r.file.name, slicer: slicerName || slicerId }), 'info');
              else if (res.mode === 'downloaded') store.notify(t('printPlate.browserHint'), 'info');
              else store.notify(t('printPlate.slicerFailed', { message: res.message }), 'error');
            } else {
              await platform.saveFile(r.file.name, bytes, r.file.mime);
              store.notify(t('printPlate.browserHint'), 'info');
            }
          }}
          onShared={(outcome, message) => { if (outcome === 'shared') store.notify(t('printPlate.shared'), 'info'); else if (outcome === 'failed') store.notify(t('printPlate.shareFailed', { message: message ?? '' }), 'error'); }}
          onClose={() => setPrintPlateDlg(null)}
        />
      ) : null}
      {recogOpen ? <RecogniseDialog name={lastStep.current?.name ?? ''} run={runRecognise} onOpen={openRecognised} onCopy={(code) => { void navigator.clipboard?.writeText(code); store.notify(t('recog.copied')); }} onClose={() => setRecogOpen(false)} /> : null}
      <SldasmHost />
      {kindDlg ? <ImportKindDialog kind={kindDlg.kind} name={kindDlg.name} initial={readChoice(kindDlg.kind)} hidden={kindDlg.hidden} onCancel={() => setKindDlg(null)} onImport={(choice, hidden) => { const d = kindDlg; setKindDlg(null); if (d.kind === 'skp') { if (choice === 'saved') void importSkpMesh(d.bytes!, d.name, hidden); else importSkpBytes(d.bytes!, d.name, hidden); } else if (choice === 'saved') importStepFeature(d.text!, d.name); else importStepText(d.text!, d.name); }} /> : null}
      {meshDlg ? <MeshImportDialog name={meshDlg.name} kind={meshDlg.kind} probe={meshDlg.probe} unit={meshDlg.unit} onImport={commitMeshImport} onCancel={() => setMeshDlg(null)} onPickMtl={meshDlg.kind === 'obj' ? pickMtlForDialog : undefined} /> : null}
      {meshPick ? (
        <div class="mesh-pick-chip" data-testid="mesh-pick" role="group" aria-label={t('mesh.pick.hint')}>
          <span class="mesh-pick-text">{meshPick.stage === 'aim' ? t('mesh.pick.hint') : t('mesh.pick.plane')}</span>
          {meshPick.stage === 'plane' ? (['normal', 'front', 'top', 'right'] as PlaneKind[]).map((k) => (
            <button key={k} type="button" class={'rb-btn' + (k === 'normal' ? ' ok' : '')} data-plane={k} onClick={() => void sketchOnMeshPlane(k)}>{t('mesh.pick.' + k)}</button>
          )) : null}
          <button type="button" class="rb-btn" data-act="mesh-pick-cancel" onClick={stopMeshPick}>{t('mesh.pick.cancel')}</button>
        </div>
      ) : null}
      {pyNotes ? <PyImportNotesDialog notes={pyNotes} onClose={() => setPyNotes(null)} /> : null}
      {importReport ? <ImportReportDialog name={importReport.name} parts={importReport.parts} viewOnly={importReport.viewOnly} onRepair={importReport.repair} onClose={() => setImportReport(null)} /> : null}
      {recoverOpen ? <RecoverDialog load={() => snapshots.list()} onClose={() => setRecoverOpen(false)} onRestore={(sn) => { setRecoverOpen(false); void load(JSON.stringify(sn.doc), { restored: true }); }} /> : null}
      {restore ? <RestoreDialog name={restore.name} savedAt={restore.savedAt}
        onVersions={() => { setRestore(null); setRecoverOpen(true); }}
        onNew={() => { const a = restore; setRestore(null); void retireSlot(browserKV(), snapshots, a).then((kept) => { if (kept) store.notify(t('files.restore.kept'), 'info'); }); }}
        onRestore={() => { const a = restore; setRestore(null); void restoreSession(a).then((all) => (all ? retireSlot(browserKV(), snapshots, a) : false)); }} /> : null}
      {saveAsOpen ? <SaveAsDialog initial={files.partName ?? doc?.name ?? 'Part1'} geometry={embedNow()} onCancel={() => setSaveAsOpen(false)}
        onSave={async (fileName, o) => { setSaveAsOpen(false); chooseEmbed(embedModeAfterSaveAs(embedMode, embedNow(), o.geometry)); const d = controller.document(), v = controller.viewData(); if (d) { const out = withViewUp(d); finishSave(await files.save(out, { saveAs: true, fileName, thumbnail: await saveThumbs.forSave(d), ...embedOpt(o.geometry, v) }), d, out); } }} /> : null}
      {dragging ? <DropOverlay /> : null}
      <CatalogGhost hasSolid={controller.hasSolid()} />
      {guard ? <DiscardDialog name={doc?.name ?? ''} onCancel={() => { setGuard(null); setGuardSave(null); }}
        onDiscard={() => { const go = guard; setGuard(null); setGuardSave(null); void go(); }}
        onSave={async () => { const go = guard, sv = guardSave; setGuard(null); setGuardSave(null); if (sv) { await sv(); return; } await commands.find((c) => c.id === 'save')!.run(); if (!isDirty()) void go(); }} /> : null}
      {sheetUi.nodes}
      {knurlAsk ? <KnurlExportAsk count={knurlAsk.count} onAnswer={answerKnurl} /> : null}
      {knurlFail ? <KnurlExportFailed reason={knurlFail.reason} message={knurlFail.message} onChoose={chooseKnurl} /> : null}
      {settings ? <SettingsDialog workspace={stored} layoutPref={layoutPref.value} onLayoutPref={(v) => { layoutPref.value = v; write(LAYOUT_KEY, v); }} onChange={(p: Partial<Workspace>) => store.setWorkspace(p)} onPreset={(n) => store.applyPreset(n)} onResetLayout={() => resetLayout(store)} onCheckUpdate={updateWatch.current ? () => updateWatch.current!.check(true) : undefined} autoUpdate={updateWatch.current ? { on: autoUpdate, onChange: changeAutoUpdate } : undefined} onClose={() => setSettings(false)}
        locale={localeSignal.value} locales={[...availableLocales(), ...(import.meta.env.DEV ? [PSEUDO] : [])]} pseudo={PSEUDO}
        onLocale={(c) => { setLocale(c); write('cad.locale', c); }}
        navPrefs={navPrefs} onNavPrefs={changeNav}
        piePrefs={piePrefs} onPiePrefs={changePie}
        massPrefs={massPrefs} onMassPrefs={changeMass}
        online={{ enabled: online.value.enabled, cacheBytes: cacheSize.value, onEnabled: setOnlineEnabled, onClear: () => { void clearOnlineCache(); } }}
        exportPrefs={exportPrefs} onExportPrefs={changeExport}
        agent={{ state: agentLink.state.value, allowEdit: agentLink.allowEdit.value, onConnect: agentLink.connect, onDisconnect: agentLink.disconnect, onAllowEdit: agentLink.setAllowEdit }}
        kernel={{ prefs: kernelRouter.prefs.value, status: kernelRouter.status.value, onChange: (patch) => kernelRouter.setPrefs(patch), onTest: (v) => kernelRouter.test(v), onRetry: () => kernelRouter.retry() }}
        triPrefs={triPrefs} onTriPrefs={(patch) => { const next = { ...triPrefs, ...patch }; setTriPrefs(next); saveTriPrefs(next); }}
        sketchPrefs={sketchPrefs} onSketchPrefs={(patch) => { const next = { ...sketchPrefs, ...patch }; setSketchPrefs(next); saveSketchPrefs(next); }}
        iconSet={iconSet} onIconSet={(v) => { setIconSetState(v); chooseIconSet(v); }}
        theme={theme} onTheme={(v) => { setTheme(v); applyTheme(v); applyAccent(savedAccent()); write('cad.theme', v); app.viewport?.refreshTheme(); }}
        accent={savedAccent()} onAccent={(hex) => { saveAccent(hex); applyAccent(hex); app.viewport?.refreshTheme(); }} /> : null}
    </>
  );
}
