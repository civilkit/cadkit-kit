// The shell layout after the feature hooks: the left/right panel elements, the properties sheet body, the
// ribbon command tables, the sketch commands, the drawer, the phone bar and the tab strip, with their effects.
// Extracted from main.tsx.
import { useState, useEffect, useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { BearingParams } from './bearing';
import type { BikeParams } from './bikeGear';
import type { BikeFrameParams } from './bikeFrame';
import type { JSX } from 'preact';
import type { BodyRow } from './bodies';
import type { CaseParams } from './case';
import type { DesignCheckProps } from './CheckPanel';
import type { StatusItem, Problem, HistoryEntry, HistoryFilter, SheetSnap, TreeDrop } from '@kit/ui';
import type { CodeMode } from './ScriptPanel';
import type { FastenHole, HoleIndex } from './fastenHole';
import type { FastenerWizardState } from './fasteners';
import type { FrameParams } from './frame/frameLib';
import type { ImpellerParams } from './impellerData';
import type { KnurlParams } from './knurl';
import type { KnurlOwner } from './knurlEdit';
import type { MeshRec } from './meshes/meshDoc';
import type { PluginSel } from './pluginRun';
import type { PropParams } from './propData';
import type { MarineParams } from './marineData';
import type { ScrewParams } from './screw';
import type { Draft3, P3 as P3d } from './sketch3d/model';
import type { WasherParams } from './washer';
import type { SpringParams } from './spring';
import type { TrayParams } from './tray';
import type { FeatureStatus, FeatureWarning, Workspace } from '@kit/store';
import type { WarningEntry } from './featureWarnings';
import type { InspectProps, SectionState } from './inspect/InspectPanel';
import type { InstallEvent } from './installPrompt';
import type { ImportKind } from './files/ImportKindDialog';
import type { ViewData } from './files/viewCache';
import type { MeshKind, MeshProbe } from './meshes/meshImport';
import type { StlUnit } from '@kit/io';
import type { MeshSolidUi } from './meshes/useMeshSolid';
import type { NavPrefs } from './navPrefs';
import type { PluginRegistry } from '@kit/plugin';
import type { EditRecord } from '@ck/session';
import type { ImportPart } from './files/importReport';
import type { SketchPrefs } from './sketchPrefs';
import type { SheetActions } from './sheet/sheetCommands';
import type { SketchControls } from './SketchBar';
import type { TabRec } from './appContext';
import type { TreeActions } from './treeCommands';
import type { MenuItem } from './menuModel';
import type { UpdateWatch } from './updateCheck';
import { PLANE_IDS, isPlaneId, planeName, planeTag, viewPlaneIds, PlaneId } from './planeNames';
import { PartDoc } from '@ck/part-model';
import { appVersion } from './appVersion';
import { Command, Drawer, HistoryLog, Icon, InlineName, Slot, commandToItem, Tip } from '@kit/ui';
import { visibleCategories } from './phoneTools';
import { showStartCard, isStartDismissed } from './startContent';
import { TabStrip, type TabInfo } from './tabs/TabStrip';
import { DocSwitcher } from './tabs/DocSwitcher';
import { DiagnosticsCard, DiagnosticsWarnings } from './DiagnosticsCard';
import { EXPORT_KINDS } from './commands';
import { CheckPanel } from './CheckPanel';
import { InspectPanel } from './inspect/InspectPanel';
import { useMeasureEnds } from './useMeasureEnds';
import { browserKV } from './files/storage';
import { packDocCached, assetSize } from './files/assets';
import { AUTOSAVE_ASSET_BUDGET, readAutosave, touchBeat, dropBeat, slotKey, BEAT_EVERY, isTabs, AutosaveTabs } from './files/autosave';
import { importSummary, needsRepair, parseParts } from './files/importReport';
import { featureCount } from './files/snapshots';
import { chatDot } from './chat/connectModel';
import { dragHasFiles } from './files/drop';
import { partNameOf } from './files/names';
import { shouldWarnOnUnload } from './urlFlags';
import { applyKeymap } from './keymapStore';
import { meshesOf } from './meshes/meshDoc';
import { sketchRibbonGroups } from './SketchToolStrip';
import { tabForSheetChange } from './sheet/model';
import { RIBBON_LAYOUT, pluginCommandId, withGearIds, withPluginSlots, SKETCH_TAB, docKindOf, tabForKindChange, busyDuringEdit, isFileCommand, DocKind } from './toolbarModel';
import { installOpenHook } from './openHook';
import { installHandoff } from './handoff';
import { saveSketchPrefs } from './sketchPrefs';
import { t } from './i18n';
import { progress, progressText } from './regenProfile';
import { watchForUpdate, runningBundle, fetchVersion, shouldWatch, reloadGuarded, decideUpdate, rememberUpdated, takeUpdated, updateServiceWorker } from './updateCheck';
import { loadAutoUpdate, saveAutoUpdate } from './updatePrefs';
import { UpdateNotice } from './UpdateNotice';
import { runsInstalled, watchInstall } from './installPrompt';
import { installDismissGuard } from './dismissGuard';
import { catalogActive, catalogPlane } from './catalog/state';
import { layoutHandles } from './useLayout';
import { layout, narrowTablet } from './layoutMode';
import { sketchTools } from '@kit/sketch';
import { agentLink, app, autosaver, controller, files, importing, snapshots, store, tabId, tabSet } from './appContext';

export interface ShellLayoutDeps {
  addTab: () => Promise<boolean>;
  anyDirty: () => boolean;
  anyDirtyRef: { current: () => boolean };
  bearingWiz: { params: BearingParams; } | null;
  bikeWiz: { params: BikeParams; } | { frame: BikeFrameParams; } | null;
  blankPart: (name: string) => PartDoc;
  bodiesPanel: JSX.Element;
  bodyRows: BodyRow[];
  cancelSketch: (fromKey?: boolean) => Promise<void>;
  caseWiz: { params: CaseParams; } | null;
  catalogPanel: JSX.Element;
  chatPanel: JSX.Element;
  check: { props: DesignCheckProps; chip: StatusItem | null; badge: number; };
  closeTab: (id: number) => Promise<void>;
  codeMode: CodeMode;
  commands: Command[];
  confirmSketch: () => Promise<string | null>;
  constructionMode: boolean;
  doc: PartDoc | null;
  docList: boolean;
  drawerTab: string;
  drawingOpen: boolean;
  dropFilesRef: { current: (list: File[]) => void };
  editingId: string | null;
  editingNow: boolean | Record<string, unknown> | { params: BearingParams; } | { params: BikeParams; } | { frame: BikeFrameParams; } | { params: CaseParams; } | { pick: string; all: FastenHole[]; selected: FastenHole[]; pattern: FastenHole[]; ix: HoleIndex; } | FastenerWizardState | { params: FrameParams; editId: string | null; } | { params: ImpellerParams; roles: Record<string, string> | null; hubId?: string; } | { params: KnurlParams; reason: string | null; edit?: { owner: KnurlOwner; } | { cosmeticIndex: number; }; refusal?: string | null; } | MeshRec | { sel: PluginSel | null; } | { params: PropParams; roles: Record<string, string> | null; hubId?: string; marine?: MarineParams; } | { params: ScrewParams; } | { editId: string | null; draft: Draft3; } | { params: WasherParams; } | { params: SpringParams; } | { params: TrayParams; };
  editor: JSX.Element;
  editorCard: boolean;
  editorProblems: Problem[];
  entries: HistoryEntry[];
  failures: FeatureStatus[];
  fastenWiz: { pick: string; all: FastenHole[]; selected: FastenHole[]; pattern: FastenHole[]; ix: HoleIndex; } | null;
  fastenerWiz: FastenerWizardState | null;
  feature: Record<string, unknown> | null;
  frameWiz: { params: FrameParams; editId: string | null; } | null;
  fullyDefineNow: () => Promise<void>;
  gotoStep: (count: number) => Promise<void>;
  guard: (() => void) | null;
  guardedAll: (go: () => void | Promise<void>) => void;
  histFilter: HistoryFilter;
  holeSketchRef: { current: boolean };
  impWiz: { params: ImpellerParams; roles: Record<string, string> | null; hubId?: string; } | null;
  infoEntries: WarningEntry[];
  inspect: { props: InspectProps; toggleMeasure: (on?: boolean) => void; measuring: boolean; runMass: () => Promise<void>; runInterference: () => Promise<void>; runIntersection: () => Promise<void>; toggleSection: () => void; cutPlane: (plane: SectionState["plane"], faceId?: string) => void; sectionOff: () => void; section: SectionState; sectionRange: [number, number] | null; setSection: (patch: Partial<SectionState>) => void; sectionOn: boolean; copy: (text: string) => void; copyMeasure: () => void | null; };
  inspector: JSX.Element;
  installEv: InstallEvent | null;
  isDirty: () => boolean;
  kindDlg: { kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean; } | null;
  knurlWiz: { params: KnurlParams; reason: string | null; edit?: { owner: KnurlOwner; } | { cosmeticIndex: number; }; refusal?: string | null; } | null;
  leftBody: JSX.Element;
  leftTab: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render";
  load: (text: string, o?: Parameters<(text: string, o?: { file?: string | null; keep?: boolean; restored?: boolean; keepView?: boolean; quiet?: boolean; preview?: ViewData; }) => Promise<boolean>>[1]) => Promise<boolean>;
  lookNormal: () => void;
  markClean: (saved?: PartDoc | null) => void;
  markMode: "always" | "hover" | "off";
  meshDlg: { name: string; kind: MeshKind; bytes: Uint8Array; mtl?: string; buffers?: Record<string, Uint8Array>; probe: MeshProbe; unit: StlUnit; } | null;
  meshPick: { stage: "aim"; } | { stage: "plane"; pos: P3d; normal: P3d; } | null;
  meshSolid: MeshSolidUi;
  meshWiz: string | null;
  navPrefs: NavPrefs;
  neutralHint: (h: string) => boolean;
  outliner: JSX.Element;
  phone: boolean;
  planePick: boolean;
  pluginRegistry: PluginRegistry;
  pluginWiz: { sel: PluginSel | null; } | null;
  previewIsChecking: boolean;
  problemPoke: number;
  propWiz: { params: PropParams; roles: Record<string, string> | null; hubId?: string; marine?: MarineParams; } | null;
  records: EditRecord[];
  redefinePlaneRef: { current: string | null };
  redraw: Dispatch<StateUpdater<number>>;
  refHover: string | null;
  refSel: string | null;
  repairImport: (target: string) => Promise<void>;
  reportOpen: boolean;
  screwWiz: { params: ScrewParams; } | null;
  scriptPanel: JSX.Element;
  renderPanel: JSX.Element;
  selectFailed: (id: string) => void;
  selectTool: (id: string | null) => void;
  selectedFace: () => string | null;
  setAlertsOpen: Dispatch<StateUpdater<boolean>>;
  setCodeMode: Dispatch<StateUpdater<CodeMode>>;
  setConstructionMode: Dispatch<StateUpdater<boolean>>;
  setDocList: Dispatch<StateUpdater<boolean>>;
  setDragging: Dispatch<StateUpdater<boolean>>;
  setDrawerTab: Dispatch<StateUpdater<string>>;
  setDrawingOpen: Dispatch<StateUpdater<boolean>>;
  setHistFilter: Dispatch<StateUpdater<HistoryFilter>>;
  setImportReport: Dispatch<StateUpdater<{ name: string; parts: ImportPart[]; viewOnly: boolean; repair: () => void; } | null>>;
  setInstallEv: Dispatch<StateUpdater<InstallEvent | null>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  setPalette: Dispatch<StateUpdater<boolean>>;
  setPlanePick: Dispatch<StateUpdater<boolean>>;
  setReportOpen: Dispatch<StateUpdater<boolean>>;
  setSettings: Dispatch<StateUpdater<boolean>>;
  setSheet: Dispatch<StateUpdater<"tree" | "props" | "diag" | "motion" | null>>;
  setSheetSnap: Dispatch<StateUpdater<SheetSnap>>;
  setSketchPrefs: Dispatch<StateUpdater<SketchPrefs>>;
  setTab: Dispatch<StateUpdater<string>>;
  setUpdate: Dispatch<StateUpdater<{ version?: string; } | null>>;
  settings: boolean;
  sheet: "tree" | "props" | "diag" | "motion" | null;
  sheetUi: { actions: SheetActions; nodes: JSX.Element | null; isSheet: boolean; flatOpen: boolean; };
  showFree: boolean;
  sk3dWiz: { editId: string | null; draft: Draft3; } | null;
  sketchCommandsRef: { current: Command[] };
  sketchControls: SketchControls | null;
  sketchPrefs: SketchPrefs;
  sketchToolId: string | null;
  sketching: { id: string; name: string; plane?: string; } | null;
  springWiz: { params: SpringParams; } | null;
  startNewSketch: (plane: PlaneId | { kind: "face" | "feature"; id: string; }, after?: () => Promise<void>, planar?: boolean) => void;
  startRedefinePlane: (sketchId: string) => void;
  switchTab: (id: number) => Promise<void>;
  tab: string;
  tabDirty: (tb: TabRec) => boolean;
  ti: { actions: TreeActions; selected: string[]; treeProps: { selectedIds: string[]; dependents: string[]; onSelect: (id: string, mods?: { ctrl: boolean; shift: boolean; }) => void; renaming: string | null; onRenamingChange: Dispatch<StateUpdater<string | null>>; onRename: (id: string, name: string) => undefined; onRenameFolder: (name: string, to: string) => undefined; onDropOn: (drag: TreeDrop, target: TreeDrop) => undefined; onContextMenu: (target: TreeDrop, x: number, y: number, acts?: { rollbackHere?(): void; collapseAllFolders(): void; }) => void; onRefContextMenu: (id: string, x: number, y: number) => void; onRenamePart: (name: string) => void; rollback: number | null; onRollback: (count: number | null) => Promise<void>; onRemove: (id: string) => undefined; onToggleSuppress: (id: string) => undefined; onToggleFolder: (ids: string[], name: string) => undefined; }; menu: { x: number; y: number; items: MenuItem[]; } | null; runMenu: (id: string) => void; closeMenu: () => void; topRename: { active: boolean; begin: () => void; end: () => void; commit: (name: string) => void; }; onBodyDouble: (face: string) => void; };
  toggleDrawer: () => void;
  toggleFree: () => void;
  toggleSheet: (id: "tree" | "props" | "diag") => void;
  toggleShowConstraints: () => void;
  trayWiz: { params: TrayParams; } | null;
  tree: JSX.Element;
  update: { version?: string; } | null;
  updateWatch: { current: UpdateWatch | null };
  variablesPanel: JSX.Element;
  viewOnlyImp: boolean;
  warnEntries: WarningEntry[];
  warnList: [string, FeatureWarning][];
  washerWiz: { params: WasherParams; } | null;
  ws: Workspace;
}

export function useShellLayout(deps: ShellLayoutDeps) {
  const { addTab, anyDirty, anyDirtyRef, bearingWiz, bikeWiz, blankPart, bodiesPanel, bodyRows, cancelSketch, caseWiz, catalogPanel, chatPanel, check, closeTab, codeMode, commands, confirmSketch, constructionMode, doc, docList, drawerTab, drawingOpen, dropFilesRef, editingId, editingNow, editor, editorCard, editorProblems, entries, failures, fastenWiz, fastenerWiz, feature, frameWiz, fullyDefineNow, gotoStep, guard, guardedAll, histFilter, holeSketchRef, impWiz, infoEntries, inspect, inspector, installEv, isDirty, kindDlg, knurlWiz, leftBody, leftTab, load, lookNormal, markClean, markMode, meshDlg, meshPick, meshSolid, meshWiz, navPrefs, neutralHint, outliner, phone, planePick, pluginRegistry, pluginWiz, previewIsChecking, problemPoke, propWiz, records, redefinePlaneRef, redraw, refHover, refSel, renderPanel, repairImport, reportOpen, screwWiz, scriptPanel, selectFailed, selectTool, selectedFace, setAlertsOpen, setCodeMode, setConstructionMode, setDocList, setDragging, setDrawerTab, setDrawingOpen, setHistFilter, setImportReport, setInstallEv, setLeftTab, setPalette, setPlanePick, setReportOpen, setSettings, setSheet, setSheetSnap, setSketchPrefs, setTab, setUpdate, settings, sheet, sheetUi, showFree, sk3dWiz, sketchCommandsRef, sketchControls, sketchPrefs, sketchToolId, sketching, springWiz, startNewSketch, startRedefinePlane, switchTab, tab, tabDirty, ti, toggleDrawer, toggleFree, toggleSheet, toggleShowConstraints, trayWiz, tree, update, updateWatch, variablesPanel, viewOnlyImp, warnEntries, warnList, washerWiz, ws } = deps;
  useMeasureEnds(inspect.measuring, inspect.toggleMeasure, { drawingOpen, panelShown: phone ? sheet === 'diag' : ws.drawerOpen, editingId, sketching: !!sketching, documentId: controller.documentId });

  const left = ws.leftPanel === 'hidden' && !phone ? null : (
    <div class={'tree-wrap ' + (phone ? 'sheeted' : ws.leftPanel) + (ws.leftTabs ? ' tabbed' : '')} {...(!phone && ws.leftPanel === 'floating' ? { 'data-ovr-reserve': 'left' } : {})}>
      {ws.leftTabs ? (
        <>
          <div class="ptabs">
            {(['Outliner', 'Features', 'Editor', 'Catalog', 'Variables', 'Script', 'Bodies', 'Chat', 'Render'] as const).filter((id) => !((phone || editorCard) && id === 'Editor')).map((id) => {   // on a phone the editor is the properties sheet
              const label = t('app.leftTab.' + id);
              const icon = { Outliner: 'feature-part', Features: 'add-extrude', Catalog: 'open-catalog', Editor: 'edit', Variables: 'open-variables', Script: 'open-script', Bodies: 'sel-body', Chat: 'chat', Render: 'photo-preview' }[id];
              const cmdId = { Catalog: 'open-catalog', Variables: 'open-variables', Script: 'open-script' }[id as string];
              const keys = cmdId ? commands.find((c) => c.id === cmdId)?.keys : undefined;
              const dot = id === 'Chat' && leftTab !== 'Chat' ? chatDot(agentLink.state.value) : null;   // the link's state stays visible while another tab is open
              return <Tip key={id} label={label} keys={keys} side="bottom"><button class="pt" data-testid={'left-tab-' + id} aria-selected={leftTab === id} aria-label={label} onClick={() => setLeftTab(id)}><Icon name={icon} size={18} />{dot ? <span class="pt-dot" data-state={dot} aria-hidden="true" /> : null}{leftTab === id ? <span class="pt-label">{label}</span> : null}</button></Tip>;
            })}
          </div>
          <div class="ptab-body">
          {leftTab === 'Outliner' ? outliner : leftTab === 'Features' ? (viewOnlyImp && bodyRows.length && !(editingNow && !editorCard) ? <><div class="bodies-hint" role="note">{t('bodies.viewOnly')}</div>{bodiesPanel}</> : phone ? (doc ? tree : leftBody) : leftBody)
            : leftTab === 'Catalog' ? catalogPanel
            : leftTab === 'Variables' ? variablesPanel
            : leftTab === 'Script' ? (codeMode === 'full' && !phone ? <div class="script-moved" style="padding:12px;display:flex;flex-direction:column;gap:8px"><div>{t('script.moved')}</div><button class="btn" onClick={() => setCodeMode('tab')}>{t('script.back')}</button></div> : scriptPanel)
            : leftTab === 'Bodies' ? bodiesPanel
            : leftTab === 'Chat' ? chatPanel
            : leftTab === 'Render' ? renderPanel
            : editorCard ? outliner : narrowTablet.value && !editingNow && feature ? <div class="insp-wrap">{inspector}</div> : editor}   {/* one docked panel on a narrow tablet: the properties are the Editor tab */}
          </div>
        </>
      ) : leftBody}
    </div>
  );
  // the properties panel only exists while there is a feature to show: no empty column, nothing to close
  const rightMode = feature ? ws.rightPanel : 'off';
  const right = rightMode === 'off' ? null : <div class={'insp-wrap ' + rightMode}>{inspector}</div>;
  // phone: the editor while a feature (or material, or wizard) is being edited, else the properties of the selected feature
  const emptySheet = (key: string) => <div class="sheet-empty">{t(key)}</div>;
  const propsBody = !doc ? emptySheet('app.left.empty') : editingNow ? editor : feature ? <div class="insp-wrap">{inspector}</div> : emptySheet('app.sheet.props.empty');
  const wasEditing = useRef(false);
  useEffect(() => {   // an editor that starts opens the properties sheet; when it ends, so does the sheet it filled
    if (!phone) return;
    if (editingNow) {
      setSheet('props');
      if (!wasEditing.current) setSheetSnap('half');   // a third of the screen: the model stays in view and the first few values show
      // the first number (Depth ...) is what is usually edited: bring it into the sheet's small window
      setTimeout(() => document.querySelector('.sheet .fedit-fld .expr-field input')?.scrollIntoView?.({ block: 'nearest' }), 300);
    } else if (wasEditing.current) setSheet((cur) => (cur === 'props' ? null : cur));
    wasEditing.current = !!editingNow;
  }, [phone, !!editingNow]);
  // reference planes: all three for an empty part, otherwise the one chosen or hovered in the tree
  const planeIds = viewPlaneIds();
  // the Start here card: only on an open document with nothing in the viewport (startContent.ts lists every source); the X dismisses it for this tab
  const startSources = {
    doc, meshes: doc ? meshesOf(doc).length : 0, hasSolid: controller.hasSolid(), hasImportedBody: controller.hasImportedBody(), sketching: !!sketching,
    panelOpen: !!(editingId || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || caseWiz || pluginWiz || trayWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || meshWiz || meshSolid.open || meshDlg || meshPick || kindDlg),
    drawingOpen,
  };
  const startDismissedNow = isStartDismissed(tabSet.activeId);
  const emptyPart1 = showStartCard(startSources, startDismissedNow);   // also lights the three planes as pick targets
  const refPlane = (id: string | null) => (isPlaneId(id) ? id : null);
  const catPlane = catalogPlane.value, catActive = catalogActive.value;   // a catalog drag shows the planes as drop targets and lights the one under the pointer
  useEffect(() => {
    app.viewport?.setRefPlanes(
      emptyPart1 || catActive || planePick ? [...planeIds] : [],
      sketching ? null : catPlane ?? refPlane(refHover) ?? refPlane(refSel),
      Object.fromEntries(PLANE_IDS.map((id) => [id, planeName(id) + ' (' + planeTag(id) + ')'])) as Record<PlaneId, string>,
    );
  }, [emptyPart1, sketching, refHover, refSel, !!doc, catPlane, catActive, planePick, navPrefs.upAxis]);
  useEffect(() => { app.viewport?.setRefPlanePick(planePick); return () => app.viewport?.setRefPlanePick(false); }, [planePick]);
  useEffect(() => {   // Escape gives up picking a plane
    if (!planePick) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPlanePick(false); holeSketchRef.current = false; redefinePlaneRef.current = null; } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [planePick]);
  const pickedFace = planePick ? selectedFace() : null;
  useEffect(() => { if (pickedFace) startNewSketch({ kind: 'face', id: pickedFace }); }, [pickedFace]);   // a flat face clicked while picking starts the sketch on it
  useEffect(() => { if (!controller.document()) void (async () => { app.viewport?.requestFit(); await controller.load(blankPart(files.names.next())); markClean(); redraw((n) => n + 1); })(); }, []);
  useEffect(() => installDismissGuard(), []);   // the click that closes a menu must not also start a sketch point
  // autosave: a changed part is written 400 ms after the last change, and at once when the page is hidden
  const autoPayload = (includeClean = false) => {
    // every changed part (a tab opened from an assembly is not one: it is written back or dropped), as one stored session
    const omitted: string[] = [];
    let used = 0;
    const parts = tabSet.tabs.filter((tb) => !tb.parent && (tabDirty(tb) || (includeClean && !(tb.id === tabSet.activeId ? files.snapshot().fileName : tb.file.fileName)))).flatMap((tb) => {
      const d = tb.controller.document();
      if (!d) return [];
      const name = (tb.id === tabSet.activeId ? files.partName : tb.file.partName) ?? d.name;
      // imported meshes and STEP text go in packed (files/assets.ts); meshes past the browser storage budget are left out and said once
      const packed = packDocCached(d, Math.max(0, AUTOSAVE_ASSET_BUDGET - used));
      omitted.push(...packed.omitted);
      const sz = assetSize(packed.doc); used += sz.meshes + sz.blobs;
      return [{ name, doc: name !== d.name ? { ...packed.doc, name } : packed.doc, active: tb.id === tabSet.activeId, whole: d }];
    });
    if (!parts.length) return null;
    for (const x of parts) void snapshots.note(packDocCached(x.whole).doc as PartDoc, x.name, 'auto');
    const stored = parts.map(({ whole: _w, ...rest }) => rest);
    if (stored.length === 1) {
      const only = stored[0];
      // the stored copy is about to be replaced by a part with far fewer features: keep the stored one first
      const prev = readAutosave(browserKV(), slotKey(tabId));
      if (prev && !isTabs(prev.doc) && featureCount(prev.doc) >= 4 && (only.doc as PartDoc).features.length < featureCount(prev.doc) / 2) void snapshots.note(prev.doc, prev.name, 'drop');
      return { name: only.name, doc: only.doc, omitted };
    }
    return { name: stored.map((x) => x.name).join(', '), doc: { format: 'cad-tabs', tabs: stored } satisfies AutosaveTabs, omitted };
  };
  const cleanRewrite = useRef<string | null>(null);   // the state of the clean part whose recovery copy was already rewritten: once per state, not once per render
  useEffect(() => {
    if (anyDirty()) { cleanRewrite.current = null; autosaver.schedule(autoPayload, (controller.document()?.features.length ?? 0) > 200 ? 5000 : undefined); return; }
    // Undo (or Redo) brought the part back to its clean state after a copy was written: a saved file needs no copy, a part that was only restored does, and it must be the part as it is now
    if (autosaver.wrote()) {
      if (files.snapshot().fileName) autosaver.clear();
      else { const key = tabSet.activeId + ':' + controller.history().length + ':' + (controller.document()?.features.length ?? 0); if (cleanRewrite.current !== key) { cleanRewrite.current = key; autosaver.schedule(() => autoPayload(true)); } }
    }
  });
  useEffect(() => {
    const hide = () => { if (anyDirty()) autosaver.flush(autoPayload); };
    const gone = () => { hide(); dropBeat(browserKV(), tabId); };   // this tab's slot is free to offer at once
    const back = () => touchBeat(browserKV(), tabId);               // restored from the back/forward cache
    const beat = setInterval(back, BEAT_EVERY);
    addEventListener('pagehide', gone); addEventListener('pageshow', back);
    const vis = () => { if (document.visibilityState === 'hidden') hide(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(beat); removeEventListener('pagehide', gone); removeEventListener('pageshow', back); document.removeEventListener('visibilitychange', vis); };
  }, []);
  // drag and drop of files onto the window
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; e.preventDefault(); depth++; setDragging(true); };
    const over = (e: DragEvent) => { if (dragHasFiles(e.dataTransfer)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; depth = Math.max(0, depth - 1); if (depth === 0) setDragging(false); };
    const drop = (e: DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; e.preventDefault(); depth = 0; setDragging(false); dropFilesRef.current(Array.from(e.dataTransfer?.files ?? [])); };
    addEventListener('dragenter', enter); addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop);
    // an installed PWA opened with a .ckpart (the manifest's file_handlers): the same path as a dropped file
    const lq = (window as unknown as { launchQueue?: { setConsumer(f: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue;
    if (lq) lq.setConsumer((p) => { if (p.files.length) void Promise.all(p.files.map((h) => h.getFile())).then((fs) => dropFilesRef.current(fs)); });
    // automation on a loopback page: window.ckOpenFile(blob, name) and ?open=<url> (openHook.ts); never on a published page
    installOpenHook({ loc: location, open: (fs) => dropFilesRef.current(fs), fetch: (u) => fetch(u), replaceUrl: (u) => history.replaceState(null, '', u), target: window as never, onError: (m) => store.notify(t('io.openUrlFailed', { message: m }), 'warn') });
    // a page that opened this app (the Sand3D showcase) can send a program: asked first, then imported like a dropped file (handoff.ts)
    const offHandoff = installHandoff({ win: window, opener: window.opener, selfHostname: location.hostname, open: (fs) => dropFilesRef.current(fs),
      ask: (info, run) => store.notify(t('io.handoff.ask', { name: info.name, site: info.origin }), 'info', { label: t('io.handoff.open'), run }, { ttl: 60000 }) });
    return () => { offHandoff?.(); removeEventListener('dragenter', enter); removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
  }, []);
  const [autoUpdate, setAutoUpdate] = useState(loadAutoUpdate);
  const changeAutoUpdate = (v: boolean) => { setAutoUpdate(v); saveAutoUpdate(v); };
  // "Updated to <version>" after a reload for an update (the note was left in sessionStorage by the page that reloaded)
  useEffect(() => { const u = takeUpdated(); if (u) store.notify(u.version ? t('app.update.done', { version: u.version }) : t('app.update.done.generic')); }, []);
  // anything the user is in the middle of: an edit, a sketch, a wizard or panel, a dialog, or a touch since the app came to the foreground
  const busyRef = useRef(false);
  busyRef.current = !!(editingId || sketching || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || caseWiz || pluginWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || meshWiz || meshSolid.open || meshDlg || guard || settings);
  const touched = useRef(false);
  useEffect(() => {
    const mark = () => { touched.current = true; };
    const opts = { capture: true, passive: true } as const;
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, mark, opts);
    const vis = () => { if (document.visibilityState === 'visible') touched.current = false; };
    document.addEventListener('visibilitychange', vis);
    return () => { for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) removeEventListener(ev, mark, opts); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => {
    if (!shouldWatch(location)) return;   // localhost, a dev server, the desktop app (its installer updates it)
    let reloading = false;
    const w = watchForUpdate({
      current: runningBundle(),
      fetchHtml: async () => (await fetch(location.origin + location.pathname, { cache: 'no-store' })).text(),
      getVersion: () => fetchVersion((u, i) => fetch(u, i), document.baseURI),
      onStale: setUpdate,
      onResume: updateServiceWorker,
      onForeground: ({ hiddenMs, result }) => {
        if (reloading || result.state !== 'newer') return;
        const dialogOpen = !!document.querySelector('dialog[open], [role="dialog"]');
        const act = decideUpdate({ stale: true, dirty: anyDirtyRef.current(), editing: busyRef.current || touched.current || dialogOpen, hiddenMs, autoOn: loadAutoUpdate() });
        if (act !== 'reload') return;
        reloading = true;
        rememberUpdated(result.version);
        location.reload();
      } });
    updateWatch.current = w;
    return () => { w.stop(); updateWatch.current = null; };
  }, []);
  useEffect(() => {
    if (runsInstalled()) return;
    return watchInstall({ onAvailable: (ev) => setInstallEv(ev), onInstalled: () => setInstallEv(null) });
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (shouldWarnOnUnload(anyDirty(), location.search)) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);
  // the contextual ribbon: a sketch replaces the tabs by the Sketch tab; an open feature editor greys the model commands; an assembly opens on its tab
  const fileIds = new Set(commands.filter((c) => isFileCommand(c.id)).map((c) => c.id));
  const openType = editingId ? String(doc?.features.find((f) => f.id === editingId)?.type ?? '') : '';
  const ribbonCommands = editingId ? busyDuringEdit(commands, t('feature.' + openType, undefined, openType)) : commands;
  const installedGens = pluginRegistry.generators().filter((g) => !g.plugin.builtin);
  const baseLayout = withPluginSlots(withGearIds(RIBBON_LAYOUT, installedGens.map((g) => pluginCommandId(g.plugin.manifest.id, g.decl.id))), installedGens.filter((g) => g.decl.slots?.length).map((g) => ({ plugin: g.plugin.manifest.name, id: pluginCommandId(g.plugin.manifest.id, g.decl.id), slots: g.decl.slots! })));
  const ribbonLayout = sketching
    ? { ...baseLayout, [SKETCH_TAB]: sketchRibbonGroups({ active: sketchToolId, onPick: selectTool, labels: phone || ws.toolLabels !== 'icons', ...(sketchControls ? { controls: sketchControls } : {}) }).filter((g) => !(phone && g.id === 'Finish')) }   // a phone names its tools, and its action bar carries OK and Cancel
    : baseLayout;
  const kindRef = useRef<DocKind | null>(null);
  const kindNow = docKindOf(doc as never);
  useEffect(() => {
    const next = tabForKindChange(kindRef.current, kindNow, tab);
    kindRef.current = kindNow;
    if (next !== tab) setTab(next);
  }, [kindNow]);
  // a part that gets its first sheet metal plate opens on the Sheet tab; one that loses it leaves that tab
  const sheetRef = useRef<boolean | null>(null);
  useEffect(() => {
    const next = tabForSheetChange(sheetRef.current, sheetUi.isSheet, tab);
    sheetRef.current = sheetUi.isSheet;
    if (next !== tab && kindNow === 'part') setTab(next);
  }, [sheetUi.isSheet]);
  // Every action of the sketch bar and every sketch tool is also a command in the F search while a sketch is open (not on the ribbon: the bar and the Sketch tab carry them there)
  const sketchSetShow = (k: 'dimensions' | 'relations') => { const next = { ...sketchPrefs, show: { ...sketchPrefs.show, [k]: !sketchPrefs.show[k] } }; setSketchPrefs(next); saveSketchPrefs(next); };
  const sketchCommands: Command[] = sketching ? [
    { id: 'sketch-ok', label: t('app.sketch.confirm'), tab: 'Sketch', group: 'Finish', run: () => void confirmSketch() },
    { id: 'sketch-cancel', label: t('app.sketch.cancel'), tab: 'Sketch', group: 'Finish', run: () => void cancelSketch() },
    { id: 'sketch-redefine-plane', label: t('app.sketch.redefinePlane'), tip: t('app.sketch.redefinePlane.tip'), tab: 'Sketch', group: 'Sketch', run: () => sketching && startRedefinePlane(sketching.id) },
    { id: 'sketch-fully-define', label: t('app.sketch.fullyDefine'), tip: t('app.sketch.fullyDefine.tip'), tab: 'Sketch', group: 'Sketch', run: () => void fullyDefineNow() },
    { id: 'sketch-construction', label: t('app.sketch.constructionMode'), tip: t('app.sketch.constructionMode.tip'), tab: 'Sketch', group: 'Sketch', pressed: () => constructionMode, run: () => setConstructionMode(!constructionMode) },
    { id: 'sketch-show-freedom', label: t('app.sketch.free.button'), tip: t('app.sketch.free.button.tip'), tab: 'Sketch', group: 'Sketch', pressed: () => showFree, run: () => toggleFree() },
    { id: 'sketch-show-constraints', label: markMode === 'always' ? t('app.sketch.hideConstraints') : t('app.sketch.showConstraints'), tip: markMode === 'always' ? t('app.sketch.hideConstraints.tip') : t('app.sketch.showConstraints.tip'), tab: 'Sketch', group: 'Sketch', keys: 'Shift+C', pressed: () => markMode === 'always', run: () => toggleShowConstraints() },
    { id: 'sketch-report', label: t('app.sketch.report'), tip: t('app.sketch.report.tip'), tab: 'Sketch', group: 'Sketch', pressed: () => reportOpen, run: () => setReportOpen((v) => !v) },
    { id: 'sketch-look-normal', label: t('app.sketch.lookNormal'), tab: 'Sketch', group: 'Sketch', keys: 'N', run: () => lookNormal() },
    { id: 'sketch-show-dimensions', label: t('app.sketch.show.dimensions'), tab: 'Sketch', group: 'Sketch', pressed: () => sketchPrefs.show.dimensions, run: () => sketchSetShow('dimensions') },
    { id: 'sketch-show-relations', label: t('app.sketch.show.relations'), tab: 'Sketch', group: 'Sketch', pressed: () => sketchPrefs.show.relations, run: () => sketchSetShow('relations') },
    { id: 'sketch-select', label: t('app.sketch.select'), tab: 'Sketch', group: 'Sketch', run: () => selectTool(null) },
    ...sketchTools().map((x) => ({ id: 'sketch-tool-' + x.id, label: t('app.sketch.tool.' + x.id), ...(x.key ? { keys: x.key.toUpperCase() } : {}), tab: 'Sketch', group: t('app.sketch.group.' + x.group), run: () => selectTool(x.id) })),
  ] : [];
  applyKeymap(sketchCommands);
  sketchCommandsRef.current = sketchCommands;
  const drawerEl = () => (   // a function: the tabs are built only when the drawer or its sheet is open
    <Drawer active={drawerTab} onTab={setDrawerTab} onClose={toggleDrawer}
      tabs={[
        { id: 'history', label: t('app.drawer.history'), badge: entries.length, content: <HistoryLog entries={entries} here={records.length} filter={histFilter} onFilter={setHistFilter} onGoto={gotoStep} onSelectFeature={selectFailed} /> },
        { id: 'diagnostics', label: t('app.drawer.diagnostics'), badge: failures.length || (controller.rejection() ? 1 : 0) || warnEntries.length, bad: failures.length > 0 || !!controller.rejection(), content: <>{(() => {
          const dg = controller.diagnosis(); const rej = controller.rejection();
          if (dg.roots.length) return <DiagnosticsCard diagnosis={dg} onSelect={selectFailed} onUndo={records.length ? () => { void controller.undo().then(() => redraw((n) => n + 1)); } : undefined} />;
          if (rej) return <DiagnosticsCard diagnosis={rej.diagnosis} onSelect={selectFailed} note={t('diag.rejected')} />;
          return failures.length ? (
            <div>{failures.map((f) => <div key={f.id} class="issue"><b>{f.code ?? t('app.diagnostics.error')}</b> {t('app.diagnostics.on')} {f.id}<div class="why">{f.hint}</div><button class="btn" onClick={() => selectFailed(f.id)}>{t('app.diagnostics.show')}</button></div>)}</div>
          ) : warnEntries.length || infoEntries.length ? null : <div class="empty">{t('app.diagnostics.none')}</div>;
        })()}{warnEntries.length ? <h4 class="warn-head">{t('app.diagnostics.warnings', { n: warnEntries.length })}</h4> : null}{warnList.flatMap(([id, w]) => (w.all ?? [w]).filter((x) => x.code === 'importStepParts').map((x) => [id, x] as const)).map(([id, w]) => {
          // an import with parts that are not solids: "needs repair", the import report and Repair
          const parts = w.code === 'importStepParts' ? parseParts(w.params?.parts) : [];
          const repair = parts.length && needsRepair(parts) ? () => void repairImport(id) : null;
          return <div key={'w' + id} class="issue warn" data-warning={w.code}><b>{w.code}</b> {t('app.diagnostics.on')} {id}<div class="why">{parts.length ? t('import.needsRepair', { n: parts.filter((x) => x.outcome === 'surface').length }) + ' ' + importSummary(parts, t) : w.hint}</div><button class="btn" onClick={() => selectFailed(id)}>{t('app.diagnostics.show')}</button>{parts.length ? <button class="btn" onClick={() => setImportReport({ name: id, parts, viewOnly: false, repair: () => { setImportReport(null); repair?.(); } })}>{t('import.report.open')}</button> : null}{repair ? <button class="btn" title={t('import.report.repair.tip')} onClick={repair}>{t('import.report.repair')}</button> : null}</div>;
        })}<DiagnosticsWarnings entries={warnEntries.filter((e) => e.code !== 'importStepParts')} onSelect={selectFailed} /><DiagnosticsWarnings info entries={infoEntries} onSelect={selectFailed} /></> },
        { id: 'inspect', label: t('app.drawer.inspect'), content: <InspectPanel {...inspect.props} /> },
        { id: 'check', label: t('app.drawer.check'), badge: check.badge, bad: check.badge > 0, content: <CheckPanel {...check.props} /> },
        { id: 'console', label: t('app.drawer.console'), content: (
          <pre class="log">{[...(progress.value ? [`info  ${progressText(t, progress.value)}`] : []), ...store.notices.value.map((n) => `${n.level.padEnd(5)} ${n.text}`)].join('\n') || t('app.console.none')}</pre>
        ) },
      ]} />
  );
  const lay = layoutHandles(store, ws);
  const cmd = (id: string) => commands.find((c) => c.id === id);
  const toggleAlerts = () => setAlertsOpen((o) => !o);
  const fileItems = ['new-part', 'open', 'save', 'save-as', 'samples', ...EXPORT_KINDS.map((k) => `export-${k}`), 'print-plate', 'export-render', 'import-step', 'embed-geometry', 'recover-versions'].flatMap((id) => { const c = cmd(id); return c ? [commandToItem(c)] : []; });
  const docTabs = tabSet.tabs.map((tb): TabInfo => ({ id: tb.id, name: (tb.id === tabSet.activeId ? files.partName : tb.file.partName) ?? ((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName) ? partNameOf((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName)!) : null) ?? tb.controller.document()?.name ?? (tb.id === tabSet.activeId && (store.busy.value || importing.value) && (!importing.value || app.importTab === tb.id) ? t('app.opening') : t('app.noPart')), dirty: tabDirty(tb), active: tb.id === tabSet.activeId, busy: !!importing.value && app.importTab === tb.id }));
  const moreItems = [
    { id: 'search', icon: 'search', label: t('app.search'), keys: 'F', run: () => setPalette(true) },
    { id: 'mode-part', icon: 'feature-part', label: t('drawing.tab.part'), pressed: () => !drawingOpen, run: () => setDrawingOpen(false) },
    { id: 'mode-drawing', icon: 'export-dxf-views', label: t('drawing.tab.drawing'), enabled: () => !!doc, pressed: () => drawingOpen, run: () => setDrawingOpen(true) },
    { id: 'rename', icon: 'rename', label: t('cmd.rename'), enabled: () => !!doc, run: () => { if (doc) ti.topRename.begin(); } },
    ...(installEv ? [{ id: 'install', icon: 'save', label: t('app.install.action'), run: () => { const ev = installEv; setInstallEv(null); void ev.prompt().then(() => ev.userChoice).catch(() => { /* closed without choosing */ }); } }] : []),
    { id: 'alerts', icon: 'feature-generic', label: t('ui.alert.history'), enabled: () => store.alerts.history.value.length > 0, run: () => toggleAlerts() },
    ...(shouldWatch(location) ? [{ id: 'check-update', icon: 'feature-generic', label: t('app.update.check'), run: () => {
      const w = updateWatch.current;
      if (!w) return;
      void w.check(true).then((r) => store.notify(r.state === 'latest' ? t('app.update.latest', { version: appVersion.value ?? '' }) : r.state === 'newer' ? t('app.update.found') : t('app.update.unknown'), r.state === 'unknown' ? 'warn' : 'info'));
    } }] : []),
    { id: 'settings', icon: 'settings', label: t('app.settings.title'), run: () => setSettings(true) },
    ...(cmd('reset-layout') ? [commandToItem(cmd('reset-layout')!)] : []),
    // the published site's floating Licences and Documentation links are hidden on a phone (they printed over the bottom bar); they are here instead
    ...(document.getElementById('licences-link') ? [{ id: 'licences', icon: 'feature-generic', label: t('app.more.licences'), run: () => { window.open((document.getElementById('licences-link') as HTMLAnchorElement).href, '_blank', 'noopener'); } }] : []),
    ...(document.getElementById('docs-link') ? [{ id: 'docs', icon: 'feature-generic', label: t('app.more.docs'), run: () => { window.open((document.getElementById('docs-link') as HTMLAnchorElement).href, '_blank', 'noopener'); } }] : []),
  ];
  const phoneCats = visibleCategories(new Set(commands.map((c) => c.id)));
  const phoneBar = (
    <div class="topbar phone-bar">
      <Slot id="phone-file" variant="icon" side="bottom" menu icon="menu" title={t('app.phone.menu')} items={fileItems} />
      {ti.topRename.active && doc
        ? <InlineName class="doc-name" value={doc.name} onCommit={ti.topRename.commit} onCancel={ti.topRename.end} />
        : <DocSwitcher tabs={docTabs} title={files.partName ?? doc?.name ?? t('app.noPart')} dirty={isDirty()} open={docList} onOpen={setDocList}
            onSwitch={(id) => void switchTab(id)} onClose={(id) => void closeTab(id)}
            onNew={() => void (async () => { if (await addTab()) await load(JSON.stringify(blankPart(files.names.next())), { file: null }); })()} />}
      <Tip label={t('app.nav.tree')} side="bottom"><button class={'rb-btn tb-icon' + (sheet === 'tree' ? ' on' : '')} data-testid="phone-tree" aria-label={t('app.nav.tree')} aria-pressed={sheet === 'tree'} onClick={() => toggleSheet('tree')}><Icon name="folder" size={22} /></button></Tip>
      <Tip label={t('app.nav.props')} side="bottom"><button class={'rb-btn tb-icon' + (sheet === 'props' ? ' on' : '')} data-testid="phone-props" aria-label={t('app.nav.props')} aria-pressed={sheet === 'props'} onClick={() => toggleSheet('props')}><Icon name="edit" size={22} /></button></Tip>
      {failures.length || controller.rejection() || warnEntries.length ? (
        <Tip label={t('app.nav.diag')} side="bottom"><button class={'rb-btn tb-icon tb-diag' + (failures.length > 0 || controller.rejection() ? ' bad' : '')} data-testid="phone-diag" aria-label={t('app.nav.diag')} aria-pressed={sheet === 'diag'} onClick={() => toggleSheet('diag')}>
          <Icon name="drawer" size={22} /><span class="bn-badge">{failures.length || (controller.rejection() ? 1 : 0) || warnEntries.length}</span></button></Tip>
      ) : null}
      <Slot id="phone-more" variant="icon" side="bottom" menu icon="more" title={t('app.phone.more')} items={moreItems} />
      {update ? <UpdateNotice version={update.version} dirty={anyDirty()} onReload={() => reloadGuarded({ anyDirty, guard: (go) => guardedAll(go), reload: () => { rememberUpdated(update.version); location.reload(); } })} onLater={() => setUpdate(null)} /> : null}
    </div>
  );
  // the document tabs: in the top bar on a desktop (one row less of chrome), a row of their own on a tablet
  const tabsInTop = layout.value === 'desktop';
  const tabStrip = phone ? null : <TabStrip
    tabs={tabSet.tabs.map((tb): TabInfo => ({ id: tb.id, name: (tb.id === tabSet.activeId ? files.partName : tb.file.partName) ?? ((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName) ? partNameOf((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName)!) : null) ?? tb.controller.document()?.name ?? (tb.id === tabSet.activeId && (store.busy.value || importing.value) && (!importing.value || app.importTab === tb.id) ? t('app.opening') : t('app.noPart')), dirty: tabDirty(tb), active: tb.id === tabSet.activeId, busy: !!importing.value && app.importTab === tb.id }))}
    onSwitch={(id) => void switchTab(id)}
    onClose={(id) => void closeTab(id)}
    onMove={(id, to) => { tabSet.move(id, to); redraw((n) => n + 1); }}
    onRename={() => { if (doc) ti.topRename.begin(); }}
    onCloseOthers={(keep) => void (async () => { for (const tb of [...tabSet.tabs]) if (tb.id !== keep && !tabDirty(tb)) await closeTab(tb.id); })()}
    onNew={() => void (async () => { if (await addTab()) await load(JSON.stringify(blankPart(files.names.next())), { file: null }); })()}
  />;
  const problemsCtx = { problems: editorProblems, checking: previewIsChecking, openSignal: problemPoke, isNeutralHint: neutralHint };

  return {
    autoUpdate,
    changeAutoUpdate,
    drawerEl,
    emptyPart1,
    fileIds,
    lay,
    left,
    phoneBar,
    phoneCats,
    problemsCtx,
    propsBody,
    refPlane,
    ribbonCommands,
    ribbonLayout,
    right,
    rightMode,
    sketchCommands,
    tabStrip,
    tabsInTop,
    toggleAlerts,
  };
}
