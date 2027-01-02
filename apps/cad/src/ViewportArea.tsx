// The viewport area (#vp): the canvas host and everything layered over it (selection list, sketch chrome,
// tool rail, HUD overlays, undo card, motion timeline, notices), moved out of main.tsx's JSX return.
import { useKeepClear } from './keepClear';
import { MODE_FILTER } from '@kit/store';
import { faceChipsShown, selectionBarShown } from './faceChips';
import { photoPreviewOn } from './render/photoSettings';
import { SelectionList } from './select/SelectionList';
import { FilterMenu } from './select/FilterMenu';
import { toolbarArrows } from './toolbarArrows';
import { placementsOf, deleteEntity, tooltipItems } from '@kit/sketch';
import { BusyOverlay, Icon, Tip } from '@kit/ui';
import { SignKey, OverlayHost } from '@kit/ui';
import { undoRedoVisible } from './chromeModel';
import { CmdHint } from './PhoneEdit';
import { dismissStart } from './startContent';
import { ViewNav } from './ViewNav';
import { PhotoPreview } from './render/PhotoPreview';
import { ContextMenu } from './ContextMenu';
import { SectionBar } from './inspect/SectionBar';
import { sketchSectionPlane, sectionChipShown } from './inspect/sectionEdit';
import { QuickMeasure } from './inspect/QuickMeasure';
import { pyPreview } from './files/pycadPreview';
import { DisplayMenu } from './DisplayMenu';
import { AnalysisLegend } from './AnalysisControls';
import { PressMarks } from './mech/press/PressMarks';
import { FeaHost } from './fea/FeaHost';
import { ContinuityBar } from './ContinuityBar';
import { NetBar } from './NetBar';
import { FaceDots, FaceHistoryPopover } from './FaceHistoryUi';
import { displayPanel } from './displayPanelState';
import { appearanceTarget } from './appearanceTarget';
import { componentKey, anyHidden } from './look';
import { readBodyFields, withLooks, seeThrough, withoutOpacity, type BodyLookSpec } from './bodies';
import { CornerHolesPanel } from './CornerHolesPanel';
import { WireMeshSlot } from './wireMesh/open';
import { UnderlayPanel } from './UnderlayPanel';
import { underlaysOf, withoutUnderlay } from './underlay';
import { holeDiameter, loadHolePrefs, newHole } from './holeData';
import { dimensionMenu } from './sketchDimMenu';
import { SketchToolStrip, SketchRailSections } from './SketchToolStrip';
import { tooltipText } from './freedomText';
import { ToolRail } from './ToolRail';
import { selectionKind } from './menuModel';
import { CoordBox } from './CoordBox';
import { SketchFields, KeyboardPrimer } from './SketchFields';
import { TextPanel } from './TextPanel';
import { PatternPanel } from './PatternPanel';
import { EquationPanel } from './EquationPanel';
import { markOffsetsOf, resetMarkOffset } from '@kit/sketch';
import { textFields, textNotes, textOutlineOf } from '@kit/sketch';
import { equationFields } from '@kit/sketch';
import { CursorLabel } from './sketchReadout';
import { SketchAnnotations } from './SketchAnnotations';
import { SketchReportWindow } from './SketchReport';
import { sketchReport } from './reportData';
import { t } from './i18n';
import { importLine, progress, progressFraction, progressText } from './regenProfile';
import { offsetDistance } from './sketchOffset';
import { library as onlineLibrary, online, setOnlineEnabled } from './onlineRuntime';
import { appOwnTextures, syncOwnTextures } from './ownTexturesApp';
import { MotionTimeline } from './motion/MotionTimeline';
import { PosedBadge } from './motion/PosedBadge';
import { layout } from './layoutMode';
import { SafeStartCard } from './appChrome';
import { analysisStore, feaStore, app, bodyRowsFor, busyNote, continuityStore, controller, faceHistoryStore, netStore, fontsApi, importing, lookStore, motionState, shaderStore, store, tabSet } from './appContext';
import { useEffect, useRef, type Dispatch, type StateUpdater } from 'preact/hooks';
import type { AnalysisOptions, Appearance, PickMode } from '@kit/viewport';
import type { AnnotationItem } from './SketchAnnotations';
import type { SketchDraft, EquationFields, FieldSpec, EquationResult, TypedPoint, ToolEvent, ToolOutput, TextPatch, PanelSpec } from '@kit/sketch';
import type { Calibration } from './UnderlayPanel';
import type { Underlay } from './underlay';
import type { SketchChrome } from './toolbarModel';
import type { Command, TreeDrop } from '@kit/ui';
import type { PartDoc, SketchFeature, ExtrudeFeature, GenericFeature, SketchSolverStatus } from '@ck/part-model';
import type { MeshRec } from './meshes/meshDoc';
import type { FastenerWizardState } from './fasteners';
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
import type { Draft3 } from './sketch3d/model';
import type { JSX, RefObject } from 'preact';
import type { Anchor, FaceDot, HistoryEntry } from './faceHistory';
import type { OpenHistory } from './faceHistoryState';
import type { Hidden, Look } from './look';
import type { PlateInfo } from './CornerHolesPanel';
import type { CornerRecord, Pt as HolePt } from './cornerHoles';
import type { InspectProps, SectionState } from './inspect/InspectPanel';
import type { RailMode } from './chromeModel';
import type { PlaneId } from './planeNames';
import type { RevealRequest } from './useRevealInTree';
import type { PickFilterKind, SelectionMode, Workspace } from '@kit/store';
import type { SketchPrefs } from './sketchPrefs';
import type { TreeActions } from './treeCommands';
import type { MenuItem } from './menuModel';

export interface ViewportAreaProps {
  addUnderlay: (target?: { sketch?: string; replaceId?: string }) => Promise<void>;
  an: AnalysisOptions;
  annotItems: AnnotationItem[];
  appearance: Appearance;
  applyDraft: (next: SketchDraft | null, then?: (r: Awaited<ReturnType<typeof controller.applySketchDraft>>) => void) => void;
  autoPick: boolean;
  bodyNameOf: (n: string) => string | null;
  boxOn: boolean;
  boxRect: { x0: number; y0: number; x1: number; y1: number; crossing: boolean; } | null;
  calib: Calibration | null;
  calibrateApply: (mm: number) => void;
  changeGroundSpacing: (mm: number) => void;
  changeUnderlay: (patch: Partial<Underlay>) => void;
  checkEquation: (id: string, f: EquationFields, apply: boolean) => void;
  chooseAutoPick: (on: boolean) => void;
  chrome: SketchChrome;
  commands: Command[];
  compAppearances: Map<string, Appearance>;
  conTip: { target: string; x: number; y: number; } | null;
  conTipOver: { current: boolean };
  coordBox: { initial: string; } | null;
  defineParam: (name: string, expr: string, unit?: string) => Promise<boolean>;
  dimEdit: { id: string; x: number; y: number; value: number; expr?: string; } | null;
  dimEditEvent: (_id: string, value: number | null, commit: boolean, expr?: string) => void;
  dimMenu: { id: string; type: string; driven: boolean; placed: boolean; x: number; y: number; } | null;
  dimTabKey: (dir: 1 | -1) => void;
  doc: PartDoc | null;
  dragDim: (id: string, clientX: number, clientY: number) => void;
  dropDim: () => void;
  editingFeature: Record<string, unknown> | null;
  editingId: string | null;
  editingNow: boolean | Record<string, unknown> | MeshRec | FastenerWizardState | { params: PropParams; roles: Record<string, string> | null; hubId?: string; marine?: MarineParams; } | { params: ImpellerParams; roles: Record<string, string> | null; hubId?: string; } | { params: KnurlParams; reason: string | null; edit?: { owner: KnurlOwner; } | { cosmeticIndex: number; }; refusal?: string | null; } | { params: ScrewParams; } | { params: WasherParams; } | { params: SpringParams; } | { params: CaseParams; } | { sel: PluginSel | null; } | { params: TrayParams; } | { pick: string; all: FastenHole[]; selected: FastenHole[]; pattern: FastenHole[]; ix: HoleIndex; } | { params: BearingParams; } | { params: BikeParams; } | { frame: BikeFrameParams; } | { params: FrameParams; editId: string | null; } | { editId: string | null; draft: Draft3; };
  editor: JSX.Element;
  editorCard: boolean;
  editorCardLeft: number;
  editorGone: boolean;
  emptyPart1: boolean;
  entityFieldEvent: (id: string, value: number | null, commit: boolean) => void;
  entityOut: { fields: FieldSpec[]; x: number; y: number; } | null;
  eqResultRef: { current: { key: string; r: EquationResult | null; } };
  fhData: { hist: Map<string, HistoryEntry[]>; anchors: Map<string, Anchor>; dots: FaceDot[]; } | null;
  fhOn: boolean;
  fhOpen: OpenHistory | null;
  fieldEvent: (id: string, value: number | null, commit: boolean, expr?: string) => void;
  fieldSeed: { n: number; text: string | null; };
  finishEditingPart: (commit: boolean) => Promise<void>;
  flipDim: (id: string) => void;
  groundSpacing: number;
  handles: { onContextMenu: (name: string | null, x: number, y: number, mode: PickMode) => void; menuEl: JSX.Element | null; stripEl: JSX.Element | null; hintEl: JSX.Element | null; aboutEl: JSX.Element | null; fieldsEl: JSX.Element | null; askEl: null; };
  hid: Hidden;
  holeCorner: { plate: PlateInfo; rec: CornerRecord; } | null;
  holeSketchRef: { current: boolean };
  host: RefObject<HTMLDivElement>;
  hotConstraint: string | null;
  hoverConstraint: (id: string | null) => void;
  hoverFocusTimer: { current: NodeJS.Timeout | null };
  hoverRef: { current: { entity?: string; point?: string; constraint?: string; } };
  hoverTip: { text: string; x: number; y: number; } | null;
  inspect: { props: InspectProps; toggleMeasure: (on?: boolean) => void; measuring: boolean; runMass: () => Promise<void>; runInterference: () => Promise<void>; runIntersection: () => Promise<void>; toggleSection: () => void; cutPlane: (plane: SectionState["plane"], faceId?: string) => void; sectionOff: () => void; section: SectionState; sectionRange: [number, number] | null; setSection: (patch: Partial<SectionState>) => void; sectionOn: boolean; copy: (text: string) => void; copyMeasure: () => void | null; };
  lastPosRef: { current: { x: number; y: number; } };
  lay: { docked: JSX.Element[]; floating: JSX.Element | null; };
  left: JSX.Element | null;
  lk: Look;
  mateMenu: { x: number; y: number; a: string; b: string; c?: string; d?: string; kinds: string[]; blocked: Record<string, string>; } | null;
  offsetFace: string | null;
  offsetVal: string;
  ortho: boolean;
  partName: string;
  phone: boolean;
  phoneOrTablet: boolean;
  pickingPath: string | null;
  placeConTip: (el: HTMLDivElement | null) => void;
  placeCornerHolesInSketch: (rec: CornerRecord, points: HolePt[], plate: PlateInfo) => void;
  placeTyped: (pt: TypedPoint) => void;
  planePick: boolean;
  quickText: string[];
  railKind: RailMode;
  redefinePlaneRef: { current: string | null };
  redraw: Dispatch<StateUpdater<number>>;
  refPlane: (id: string | null) => PlaneId | null;
  refSel: string | null;
  reportOpen: boolean;
  rev: { reveal: RevealRequest | null; show: (name?: string) => void; canShow: (name?: string) => boolean; };
  right: JSX.Element | null;
  rightMode: "off" | "docked" | "floating";
  runDimMenu: (action: string) => void;
  runMateMenu: (kind: string) => void;
  runTool: (ev: ToolEvent, dry?: boolean) => ToolOutput<unknown> | undefined;
  selComp: { id: string; name: string; } | null;
  selConstraint: string | null;
  selIcons: boolean;
  selectConstraintTargets: (id: string) => void;
  selectEntity: (id: string | null, x: number, y: number, focus?: boolean) => void;
  selectTool: (id: string | null) => void;
  selectedEquation: () => string | null;
  selectedFace: () => string | null;
  selectedPlaneFeature: () => SketchFeature | ExtrudeFeature | GenericFeature | null;
  selectedText: () => string | null;
  setBodyField: (key: "appearance" | "bodyNames" | "view", value: unknown | null) => void;
  setCalib: (c: Calibration | null, at?: { x: number; y: number; }) => void;
  setConTip: Dispatch<StateUpdater<{ target: string; x: number; y: number; } | null>>;
  setCoordBox: Dispatch<StateUpdater<{ initial: string; } | null>>;
  setDimMenu: Dispatch<StateUpdater<{ id: string; type: string; driven: boolean; placed: boolean; x: number; y: number; } | null>>;
  setFilter: (k: PickFilterKind, on: boolean) => void;
  setHotConstraint: Dispatch<StateUpdater<string | null>>;
  setMateMenu: Dispatch<StateUpdater<{ x: number; y: number; a: string; b: string; c?: string; d?: string; kinds: string[]; blocked: Record<string, string>; } | null>>;
  setMode: (m: SelectionMode) => void;
  setOffsetFace: Dispatch<StateUpdater<string | null>>;
  setOffsetVal: Dispatch<StateUpdater<string>>;
  setPlanePick: Dispatch<StateUpdater<boolean>>;
  setRefHover: Dispatch<StateUpdater<string | null>>;
  setReportOpen: Dispatch<StateUpdater<boolean>>;
  setSelConstraint: Dispatch<StateUpdater<string | null>>;
  setUnderlayOpen: Dispatch<StateUpdater<string | null>>;
  sketchAtOffset: (face: string, distance: number) => void;
  sketchBar: JSX.Element | null;
  sketchDraftNow: SketchDraft | null;
  sketchHint: string | null;
  sketchPrefs: SketchPrefs;
  sketchToolId: string | null;
  sketchToolRef: { current: string | null };
  sketching: { id: string; name: string; plane?: string; } | null;
  stNow: SketchSolverStatus | null;
  startDimEdit: (constraintId: string) => void;
  startEditing: (id: string) => void;
  startNewSketch: (plane: PlaneId | { kind: "face" | "feature"; id: string; }, after?: () => Promise<void>, planar?: boolean) => void;
  subdEdit: { active: boolean; panel: JSX.Element | null; selectedPoints: number[]; };
  tab: string;
  textEdit: (patch: TextPatch) => void;
  textPickKindRef: { current: "centre" | "path" };
  textPickRef: { current: string | null };
  ti: { actions: TreeActions; selected: string[]; treeProps: { selectedIds: string[]; dependents: string[]; onSelect: (id: string, mods?: { ctrl: boolean; shift: boolean; }) => void; renaming: string | null; onRenamingChange: Dispatch<StateUpdater<string | null>>; onRename: (id: string, name: string) => undefined; onRenameFolder: (name: string, to: string) => undefined; onDropOn: (drag: TreeDrop, target: TreeDrop) => undefined; onContextMenu: (target: TreeDrop, x: number, y: number, acts?: { rollbackHere?(): void; collapseAllFolders(): void; }) => void; onRefContextMenu: (id: string, x: number, y: number) => void; onRenamePart: (name: string) => void; rollback: number | null; onRollback: (count: number | null) => Promise<void>; onRemove: (id: string) => undefined; onToggleSuppress: (id: string) => undefined; onToggleFolder: (ids: string[], name: string) => undefined; }; menu: { x: number; y: number; items: MenuItem[]; } | null; runMenu: (id: string) => void; closeMenu: () => void; topRename: { active: boolean; begin: () => void; end: () => void; commit: (name: string) => void; }; onBodyDouble: (face: string) => void; };
  toggleBox: () => void;
  toggleDriven: (id: string, driven: boolean) => void;
  toggleProjection: () => void;
  toolOut: { fields: FieldSpec[]; panel?: PanelSpec; x: number; y: number; pending?: string[]; snapLabel?: string; snapModel?: boolean; } | null;
  toolStateRef: { current: unknown };
  tri: { on: boolean; attached: boolean; toggle: () => void; canToggle: () => boolean; menuEl: JSX.Element | null; dialogEl: JSX.Element | null; statusEl: JSX.Element | null; openSnap: () => void; };
  ulNow: Underlay | null;
  underlayOpen: string | null;
  updatePrefs: (patch: Partial<SketchPrefs>) => void;
  useMatColour: boolean;
  viewRail: () => JSX.Element;
  viewTick: Dispatch<StateUpdater<number>>;
  writeUnderlays: (list: Underlay[]) => void;
  ws: Workspace;
}

export function ViewportArea(props: ViewportAreaProps) {
  useEffect(() => syncOwnTextures());   // after each redraw: a picture added, undone or opened with another part is loaded again
  const { addUnderlay, an, annotItems, appearance, applyDraft, autoPick, bodyNameOf, boxOn, boxRect, calib, calibrateApply, changeGroundSpacing, changeUnderlay, checkEquation, chooseAutoPick, chrome, commands, compAppearances, conTip, conTipOver, coordBox, defineParam, dimEdit, dimEditEvent, dimMenu, dimTabKey, doc, dragDim, dropDim, editingFeature, editingId, editingNow, editor, editorCard, editorCardLeft, editorGone, emptyPart1, entityFieldEvent, entityOut, eqResultRef, fhData, fhOn, fhOpen, fieldEvent, fieldSeed, finishEditingPart, flipDim, groundSpacing, handles, hid, holeCorner, holeSketchRef, host, hotConstraint, hoverConstraint, hoverFocusTimer, hoverRef, hoverTip, inspect, lastPosRef, lay, left, lk, mateMenu, offsetFace, offsetVal, ortho, partName, phone, phoneOrTablet, pickingPath, placeConTip, placeCornerHolesInSketch, placeTyped, planePick, quickText, railKind, redefinePlaneRef, redraw, refPlane, refSel, reportOpen, rev, right, rightMode, runDimMenu, runMateMenu, runTool, selComp, selConstraint, selIcons, selectConstraintTargets, selectEntity, selectTool, selectedEquation, selectedFace, selectedPlaneFeature, selectedText, setBodyField, setCalib, setConTip, setCoordBox, setDimMenu, setFilter, setHotConstraint, setMateMenu, setMode, setOffsetFace, setOffsetVal, setPlanePick, setRefHover, setReportOpen, setSelConstraint, setUnderlayOpen, sketchAtOffset, sketchBar, sketchDraftNow, sketchHint, sketchPrefs, sketchToolId, sketchToolRef, sketching, stNow, startDimEdit, startEditing, startNewSketch, subdEdit, tab, textEdit, textPickKindRef, textPickRef, ti, toggleBox, toggleDriven, toggleProjection, toolOut, toolStateRef, tri, ulNow, underlayOpen, updatePrefs, useMatColour, viewRail, viewTick, writeUnderlays, ws } = props;
  const chipEl = useRef<HTMLDivElement>(null);
  useKeepClear(chipEl, () => app.viewport);
  const chips = faceChipsShown({ sketching: !!sketching, editing: !!editingNow, picking: !!pickingPath, planePick, measuring: inspect.measuring, rendering: photoPreviewOn.value });
  return (
    <>
      <div id="vp" ref={host}>
        <PhotoPreview host={host} matColour={useMatColour} />
        {handles.menuEl}{handles.stripEl}{ti.menu ? <ContextMenu x={ti.menu.x} y={ti.menu.y} items={ti.menu.items} onRun={ti.runMenu} onClose={ti.closeMenu} /> : null}{handles.fieldsEl}{tri.menuEl}{tri.dialogEl}{tri.statusEl}
        {ws.leftPanel === 'floating' ? left : null}
        {rightMode === 'floating' ? right : null}
        {lay.floating}
        {phone && editingFeature && !editorGone && !sketching ? <CmdHint name={t('feature.' + String(editingFeature.type), undefined, String(editingFeature.type))} picking={!!pickingPath} /> : null}
        {subdEdit.panel ? <div class="editor-card" data-testid="editor-card" style={{ left: editorCardLeft }}>{subdEdit.panel}</div> : null}
        {editorCard && editingNow ? <div class="editor-card" data-testid="editor-card" style={{ left: editorCardLeft }}>{editor}</div> : null}
        {!sketching ? <WireMeshSlot left={editorCardLeft} /> : null}
        {!sketching ? <SelectionList selection={store.selection.value} model={controller.selModel()} onClear={() => store.select([])}
          onRemove={(n) => store.select(store.selection.value.filter((x) => x !== n))} onHover={(n) => app.viewport?.setHover(n, true)}
          onBodyName={bodyNameOf} onReveal={(n) => rev.show(n)} canReveal={(n) => rev.canShow(n)} hidden={!!pickingPath} /> : null}
        <AnalysisLegend legend={analysisStore.legend.value} />
        {feaStore.state.value.open && !sketching && !(editorCard && editingNow) ? <FeaHost doc={doc} partKey={tabSet.activeId + ':' + partName} left={editorCardLeft} /> : null}
        {!sketching ? <PressMarks /> : null}
        {fhOn && fhData && !sketching ? <FaceDots dots={fhData.dots} place={(d) => { const p = app.viewport?.projectToClient(d.at, d.normal); return p ? { x: p.x, y: p.y, show: p.facing } : null; }} subscribe={(fn) => app.viewport?.onFrame(fn) ?? (() => {})} onOpen={(face, x, y) => faceHistoryStore.show(face, x, y)} featureName={(f) => f} /> : null}
        {fhOpen && fhData && !sketching ? <FaceHistoryPopover face={fhOpen.face} entries={fhData.hist.get(fhOpen.face) ?? []} x={fhOpen.x} y={fhOpen.y} kindLabel={(ty) => t('feature.' + ty, undefined, ty)} onJump={(id) => startEditing(id)} onClose={() => faceHistoryStore.close()} /> : null}
        {netStore.on.value && !sketching ? <NetBar view={netStore.view.value} settings={netStore.settings.value} onSettings={(v) => { netStore.settings.value = v; }} onKeep={netStore.keeper.value ? () => { void netStore.keeper.value?.().then((ok) => { if (ok) netStore.close(); else netStore.view.value = { ...netStore.view.value, text: t('net.keepFailed') }; }); } : null} onReset={() => netStore.putBack()} onClose={() => netStore.close()} /> : null}
        {continuityStore.on.value && !sketching ? <ContinuityBar view={continuityStore.view.value} required={continuityStore.required.value} whole={continuityStore.whole.value} onRequired={(l) => { continuityStore.required.value = l; }} onWhole={(on) => { continuityStore.whole.value = on; }} onClose={() => continuityStore.close()} /> : null}
        <DisplayMenu projection={{ ortho, onChange: (o) => { if (o !== ortho) toggleProjection(); } }} groundGrid={{ spacing: groundSpacing, onSpacing: changeGroundSpacing }} display={store.display.value} onToggle={(l, on) => store.setDisplay(l, on)} {...(sketching ? { sketch: { show: sketchPrefs.show, onToggle: (k, on) => updatePrefs({ show: { ...sketchPrefs.show, [k]: on } }), dimDisplay: sketchPrefs.dimDisplay, onDimDisplay: (v) => updatePrefs({ dimDisplay: v }), typedAngleDims: sketchPrefs.typedAngleDims, rightAngleSquare: sketchPrefs.rightAngleSquare, onFlag: (k, on) => updatePrefs({ [k]: on }) } } : {})} analysis={{ opts: an, onChange: (patch) => analysisStore.set(patch) }} look={{
          style: lk.style, ghostOpacity: lk.ghostOpacity, light: lk.light, background: lk.background, intensity: lk.intensity, reflections: lk.reflections, edgeWidth: lk.edgeWidth, silhouette: lk.silhouette, appearance: selComp ? (compAppearances.get(selComp.id) ?? appearance) : appearance,
          ...(lk.environment ? { environment: lk.environment } : {}), onEnvironment: (e) => lookStore.set(e ? { environment: e } : { environment: undefined as never }), onLook: (patch) => lookStore.set(patch), onAppearance: (patch) => lookStore.setAppearance(selComp ? componentKey(partName, selComp.id) : partName || 'part', patch),
          library: { enabled: online.value.enabled, onEnable: () => setOnlineEnabled(true), own: appOwnTextures, list: () => onlineLibrary.list('wood'), listHdris: () => onlineLibrary.listHdris() },
          componentName: selComp?.name,
          target: displayPanel.value && !selComp ? appearanceTarget(bodyRowsFor(true, { committed: true }), store.selection.value) : { keys: [], count: 0, color: undefined, finish: undefined, opacity: undefined, roughness: undefined },
          onBodyLook: (keys, patch) => { const rows = bodyRowsFor(true, { committed: true }).filter((r) => keys.includes(r.key)); if (rows.length) setBodyField('appearance', withLooks(readBodyFields(controller.document()), rows, patch as Partial<Record<keyof BodyLookSpec, never>>)); },
          shader: { body: shaderStore.body.value, sky: shaderStore.skyId(), onBody: (id) => shaderStore.apply(id, lookStore, analysisStore, partName), onSky: (id) => shaderStore.toggleSky(id) },
          seeThrough: { count: seeThrough(readBodyFields(controller.document())).length, onClear: () => setBodyField('appearance', withoutOpacity(readBodyFields(controller.document()))) },
          anyHidden: anyHidden(hid), onShowAll: () => lookStore.showAll(),
        }}>
          {sectionChipShown({ sketching: !!sketching, editing: !!editingId, sectionOn: inspect.sectionOn, hasBody: !!controller.bodyBox() }) ? <SectionBar section={inspect.section} range={inspect.sectionRange} sketchPlane={sketchSectionPlane((doc?.features ?? []) as never, editingFeature as never)} onToggle={inspect.toggleSection} onPlane={inspect.cutPlane} onChange={inspect.setSection} /> : null}
        </DisplayMenu>
        {sketching && holeSketchRef.current && holeCorner ? <CornerHolesPanel floating value={holeCorner.rec} plate={holeCorner.plate} holeDiameter={holeDiameter(newHole(sketching.id, false, loadHolePrefs()))} onPlace={placeCornerHolesInSketch} /> : null}
        {boxRect ? <div class={'sketch-box' + (boxRect.crossing ? ' crossing' : '')} style={{ left: Math.min(boxRect.x0, boxRect.x1) + 'px', top: Math.min(boxRect.y0, boxRect.y1) + 'px', width: Math.abs(boxRect.x1 - boxRect.x0) + 'px', height: Math.abs(boxRect.y1 - boxRect.y0) + 'px' }} title={boxRect.crossing ? t('app.sketch.box.crossing') : t('app.sketch.box.window')} /> : null}
        {sketching && !sketchToolId && !entityOut && conTip ? (() => {
          const d = controller.sketchDraft(), st = controller.sketchStatus();
          const items = d ? tooltipItems(d, st, conTip.target) : [];
          return items.length ? (
            <div class="sketch-contip" data-testid="sketch-contip" ref={placeConTip} style={{ left: conTip.x + 'px', top: conTip.y + 'px' }}
              onPointerEnter={() => { conTipOver.current = true; if (hoverFocusTimer.current) { clearTimeout(hoverFocusTimer.current); hoverFocusTimer.current = null; } }}
              onPointerLeave={() => { conTipOver.current = false; hoverRef.current = { ...hoverRef.current, constraint: undefined }; setHotConstraint(null); setConTip(null); }}>
              {items.map((it) => (
                <button key={it.id} class={(selConstraint === it.id ? 'sel ' : '') + (it.blame === 'conflict' ? 'bad' : it.blame === 'redundant' ? 'warn' : '')} data-id={it.id} title={t('app.sketch.contip.tip')}
                  onPointerEnter={() => hoverConstraint(it.id)} onPointerLeave={() => hoverConstraint(null)}
                  onClick={() => { selectEntity(null, 0, 0); setSelConstraint(it.id); }}>
                  <span>{tooltipText(it)}</span><small>{it.driving ? t('app.sketch.contip.driving') : t('app.sketch.contip.reference')}</small>
                </button>
              ))}
            </div>
          ) : null;
        })() : null}
        {sketching && sketchToolId === 'trim' ? <div class="sketch-prompt" role="status"><label class="sketch-prompt-opt"><input type="checkbox" data-sketch-flag="trimAxes" checked={sketchPrefs.trimAxes} onChange={(e) => updatePrefs({ trimAxes: (e.currentTarget as HTMLInputElement).checked })} /> <span>{t('app.sketch.trimAxes')}</span></label></div> : null}
        {sketching && sketchToolId === 'mirror' && sketchHint ? <div class="sketch-prompt" role="status">{sketchHint}{(toolStateRef.current as { phase?: string; selected?: unknown[] } | null)?.phase === 'select' && ((toolStateRef.current as { selected?: unknown[] } | null)?.selected?.length ?? 0) > 0 ? <button type="button" class="rb-btn" data-action="mirror-next" onClick={() => runTool({ type: 'key', key: 'Enter' })}>{t('app.sketch.prompt.next')}</button> : null}</div> : null}
        {sketching && !sketchToolId && !entityOut && hoverTip && !conTip ? <div class="sketch-tip" style={{ left: hoverTip.x + 'px', top: hoverTip.y + 'px' }}>{hoverTip.text}</div> : null}
        {sketching ? <SketchAnnotations items={annotItems} hot={hotConstraint} touch={layout.value !== 'desktop'} selected={selConstraint} inert={!!sketchToolId} onSelect={(id) => { setSelConstraint(id); selectEntity(null, 0, 0); }} onEdit={startDimEdit} onHover={hoverConstraint} onToggleDriven={toggleDriven} onFlip={flipDim} onDragDim={dragDim} onDropDim={dropDim} onResetMark={(id) => { const d = controller.sketchDraft(); if (d && markOffsetsOf(d)[id]) applyDraft(resetMarkOffset(d, id)); }} onMenu={(a, x, y) => setDimMenu({ id: a.id, type: a.type ?? '', driven: !!a.driven, placed: !!(sketchDraftNow && (placementsOf(sketchDraftNow)[a.id] || markOffsetsOf(sketchDraftNow)[a.id])), x, y })} /> : null}
        {mateMenu ? <ContextMenu passive x={mateMenu.x} y={mateMenu.y} showReasons items={mateMenu.kinds.map((k) => { const why = mateMenu.blocked[k]; return { id: k, label: t('asm.mate.suggest', { kind: t('asm.mate.kind.' + k) }), enabled: !why, ...(why ? { reason: t(why) } : {}) }; })} onRun={runMateMenu} onClose={() => setMateMenu(null)} /> : null}
        {sketching && dimMenu ? <ContextMenu x={dimMenu.x} y={dimMenu.y} items={dimensionMenu(dimMenu.type, dimMenu.driven, dimMenu.placed)} onRun={runDimMenu} onClose={() => setDimMenu(null)} /> : null}
        {sketching && dimEdit ? <SketchFields cls="dimedit" fields={[{ id: 'value', label: 'app.sketch.field.value', value: dimEdit.value, locked: true, unit: 'length', ...(dimEdit.expr ? { expr: dimEdit.expr } : {}) }]} x={dimEdit.x} y={dimEdit.y} onField={dimEditEvent} onTab={dimTabKey} onDefine={defineParam} /> : null}
        {chrome.rightPalette ? <SketchToolStrip layout="palette" active={sketchToolId} onPick={selectTool} labels={ws.toolLabels} /> : null}
        <ViewNav onTurn={(d, step) => app.viewport?.turnView(d, step)} onRoll={(d, step) => app.viewport?.rollView(d, step)} />
        {viewRail()}
        {sketching && reportOpen && !phoneOrTablet && sketchDraftNow ? <SketchReportWindow report={sketchReport(sketchDraftNow, stNow)} onSelect={selectConstraintTargets} onClose={() => setReportOpen(false)} /> : null}
        {sketching && !sketchToolId && entityOut && entityOut.fields.length ? <SketchFields fields={entityOut.fields} x={entityOut.x} y={entityOut.y} onField={entityFieldEvent} onDefine={defineParam} /> : null}
        {sketching && !sketchToolId && selectedText() ? (() => {
          const d = controller.sketchDraft()!; const id = selectedText()!; const f = textFields(d, id); const e = d.entities.find((x) => x.id === id)!;
          return f ? <TextPanel fields={f} notes={textNotes(textOutlineOf(d, e))} picking={textPickRef.current === id && textPickKindRef.current === 'centre'} fonts={fontsApi}
            onPatch={textEdit} onDone={() => selectEntity(null, 0, 0)}
            onDelete={() => { void controller.applySketchDraft(deleteEntity(d, id)).then(() => selectEntity(null, 0, 0)); }}
            onPickCentre={() => { textPickKindRef.current = 'centre'; textPickRef.current = textPickRef.current === id ? null : id; viewTick((n) => n + 1); }}
            pickingPath={textPickRef.current === id && textPickKindRef.current === 'path'}
            onPickPath={() => { const on = textPickRef.current === id && textPickKindRef.current === 'path'; textPickKindRef.current = 'path'; textPickRef.current = on ? null : id; viewTick((n) => n + 1); }} /> : null;
        })() : null}
        {sketching && !sketchToolId && selectedEquation() ? (() => {
          const d = controller.sketchDraft()!; const id = selectedEquation()!; const f = equationFields(d, id);
          if (!f) return null;
          checkEquation(id, f, false);
          const k = eqResultRef.current;
          return <EquationPanel fields={f} result={k.key.startsWith(id + ' ') ? k.r : null} onChange={(next) => checkEquation(id, next, true)}
            onDone={() => selectEntity(null, 0, 0)}
            onDelete={() => { void controller.applySketchDraft(deleteEntity(d, id)).then(() => selectEntity(null, 0, 0)); }} />;
        })() : null}
        {ulNow && underlayOpen ? <UnderlayPanel u={ulNow} left={editorCardLeft} inSketch={!!sketching && ulNow.sketch === sketching.id} calibration={calib} {...(calib?.step === 'dist' ? { measured: Math.hypot(calib.b.x - calib.a.x, calib.b.y - calib.a.y) } : {})}
          onChange={changeUnderlay} onCalibrate={() => setCalib({ step: 'a' })} onCalibrateCancel={() => setCalib(null)} onCalibrateApply={calibrateApply}
          onReplace={() => void addUnderlay({ replaceId: ulNow.id })} onRemove={() => { writeUnderlays(withoutUnderlay(underlaysOf(controller.document()), ulNow.id)); setCalib(null); setUnderlayOpen(null); store.notify(t('ul.removed')); }} onClose={() => { setCalib(null); setUnderlayOpen(null); }} /> : null}
        {sketching && toolOut?.panel ? <PatternPanel panel={toolOut.panel} onField={fieldEvent} onKey={(key) => runTool({ type: 'key', key })} onCancel={() => selectTool(null)} /> : null}
        {sketching ? <KeyboardPrimer /> : null}
        {sketching && coordBox && sketchToolId ? <CoordBox initial={coordBox.initial} x={lastPosRef.current.x} y={lastPosRef.current.y} onSubmit={placeTyped} onCancel={() => setCoordBox(null)} /> : null}
        {sketching && toolOut ? <SketchFields fields={toolOut.fields} x={toolOut.x} y={toolOut.y} onField={fieldEvent} onDefine={defineParam} onKey={(key) => runTool({ type: 'key', key })} onEnter={() => { if (sketchToolRef.current === 'point') runTool({ type: 'key', key: 'Enter' }); }} seed={fieldSeed} /> : null}
        {sketching && toolOut && (toolOut.pending?.length || toolOut.snapLabel) ? <div class={'sketch-pending' + (toolOut.snapModel ? ' model' : '')} style={{ left: toolOut.x + 16 + 'px', top: toolOut.y - 8 + 'px' }}>{[...(toolOut.pending ?? []), toolOut.snapLabel].filter(Boolean).join(' · ')}</div> : null}
        {/* the canvas-left column: the undo card on a touch layout, then the tool column; it sits against the side panel and moves with it */}
        <div class="ovr-left" data-ovr-reserve="left" data-testid="left-column">
          {phone && !sketching ? (
            <div class="phone-pill" role="toolbar" aria-label={t('app.phonePill')} data-testid="phone-pill">
              {(['measure', 'section-view'] as const).map((id) => { const c = commands.find((x) => x.id === id); return c ? (
                <button key={id} type="button" class={'pp-btn' + (c.pressed?.() ? ' on' : '')} data-cmd={id} aria-pressed={c.pressed ? !!c.pressed() : undefined} disabled={c.enabled ? !c.enabled() : false} onClick={() => c.run()}>
                  <Icon name={c.icon ?? c.id} size={20} /><span>{t('app.phonePill.' + id)}</span></button>
              ) : null; })}
            </div>
          ) : null}
          {undoRedoVisible(layout.value) ? (
            <div class="undo-card" role="toolbar" aria-label={t('app.undoRedo')}>
              <Tip label={t('cmd.undo')} side="right"><button class="uc-btn" data-act="undo" aria-label={t('cmd.undo')} disabled={!controller.canUndo()} onClick={() => commands.find((c) => c.id === 'undo')!.run()}><Icon name="undo" size={22} /></button></Tip>
              <Tip label={t('cmd.redo')} side="right"><button class="uc-btn" data-act="redo" aria-label={t('cmd.redo')} disabled={!controller.canRedo()} onClick={() => commands.find((c) => c.id === 'redo')!.run()}><Icon name="redo" size={22} /></button></Tip>
            </div>
          ) : null}
          {railKind !== 'none' && railKind !== 'hidden' ? (
            <ToolRail compact={railKind === 'compact'} {...(undoRedoVisible(layout.value) ? { skip: ['undo', 'redo'] } : {})} commands={commands} kind={selectionKind(store.selection.value, store.mode.value)} labels={ws.toolLabels !== 'icons' && railKind === 'full'} caption={(c) => t('rb.' + c.id, undefined, c.label)}
              {...(chrome.leftColumn === 'model' ? {} : { only: ['history'] })}
              {...(chrome.leftColumn === 'sketch' ? { after: <SketchRailSections active={sketchToolId} onPick={selectTool} labels={ws.toolLabels !== 'icons' && railKind === 'full'} /> } : {})} />
          ) : null}
        </div>
        {tab === 'Motion' && doc && !sketching && !phone ? <MotionTimeline store={motionState} hasClip /> : null}
        <div id="vp-layer">
          {sketching ? <CursorLabel enabled={sketchPrefs.cursorLabel} /> : null}
          <SignKey />
        </div>
        <OverlayHost
          top={<>
          {/* notices first: a long sketch bar scrolls inside the region, a busy pill is never the one pushed out of sight */}
          {tab !== 'Motion' && doc && !sketching ? <PosedBadge store={motionState} /> : null}
          {planePick ? (
            <div class="busy-overlay plane-pick-bar" role="status" data-testid="plane-pick-bar">
              <span>{t(holeSketchRef.current ? 'app.hole.pickFace' : redefinePlaneRef.current !== null ? 'app.sketch.pickNewPlane' : 'app.sketch.pickPlane')}</span>
              <button class="busy-cancel" onClick={() => { setPlanePick(false); holeSketchRef.current = false; redefinePlaneRef.current = null; }}>{t('app.sketch.pickPlane.cancel')}</button>
            </div>
          ) : null}
          {importing.value && app.importTab === tabSet.activeId ? (() => { const il = importLine(t, importing.value, progress.value); return <BusyOverlay busy delayMs={0} showElapsed since={importing.value.startedAt} cancelable={importing.value.phase !== 'building' && !importing.value.sldprt && !importing.value.freecad} label={il.label} fraction={il.fraction} hint={t(importing.value.sldprt || importing.value.freecad ? 'files.sldprt.hint' : 'files.solidcraft.hint')} onCancel={() => importing.value?.abort()} />; })()
            : <BusyOverlay busy={store.busy.value && !(importing.value && app.importTab !== tabSet.activeId)} label={busyNote.value ?? (progress.value ? progressText(t, progress.value) : undefined)} fraction={busyNote.value === null && progress.value ? progressFraction(progress.value) : undefined} showElapsed={busyNote.value !== null} onCancel={async () => { await controller.cancel(); redraw((n) => n + 1); }} />}
          {pyPreview.value && (store.cached.value || pyPreview.value.failed) ? (
            <div class="busy-overlay" role="status" data-testid="py-preview-bar">
              <span>{t(pyPreview.value.failed ? 'files.pycad.preview.bannerFailed' : 'files.pycad.preview.banner', { name: pyPreview.value.name, seconds: Math.max(0, Math.round((Date.now() - pyPreview.value.startedAt) / 1000)) })}</span>
            </div>
          ) : null}
          {tabSet.active?.parent ? (
            <div class="busy-overlay" role="status" data-testid="edit-part-bar">
              <span>{t('asm.editpart.banner', { part: tabSet.active.parent.part, asm: tabSet.active.parent.asm })}</span>
              <button class="busy-cancel" onClick={() => void finishEditingPart(true)}>{t('asm.editpart.done')}</button>
              <button class="busy-cancel" onClick={() => void finishEditingPart(false)}>{t('asm.editpart.cancel')}</button>
            </div>
          ) : null}
        {selectionBarShown(ws.selectionBar, !!sketching, photoPreviewOn.value) ? (
          <div class="selmodes" role="toolbar" aria-label={t('app.selectionMode')} onKeyDown={toolbarArrows}>
            <Tip label={t('cmd.sel-auto-tip')}>
              <button type="button" class="sel-btn" aria-pressed={autoPick} onClick={() => chooseAutoPick(!autoPick)}>{t('cmd.sel-auto')}</button>
            </Tip>
            {([['face', 'cmd.sel-face', 'Q'], ['edge', 'cmd.sel-edge', 'E'], ['vertex', 'cmd.sel-vertex', 'V'], ['body', 'cmd.sel-body', 'B']] as const).map(([m, l, k]) => {
              // a mode the selection filter has switched off is greyed but stays hoverable and focusable, so its tip can say why
              const off = !store.filters.value[MODE_FILTER[m]];
              return (
              <Tip key={m} label={t(l)} keys={k} hint={off ? t('app.selModeFiltered') : undefined}>
                <button type="button" class="sel-btn" aria-pressed={!autoPick && store.mode.value === m} aria-disabled={off || undefined} aria-label={selIcons ? t(l) : undefined} onClick={() => { if (!off) setMode(m); }}>
                  <Icon name={'sel-' + m} size={selIcons ? 20 : 16} />
                  {selIcons ? null : <><kbd>{k}</kbd>{t(l)}</>}
                </button>
              </Tip>
              );
            })}
            <span class="sel-sep" />
            <Tip label={t('cmd.select-box')} keys="X">
              <button type="button" class="sel-btn" aria-pressed={boxOn} aria-label={t('cmd.select-box')} onClick={toggleBox}><Icon name="sel-box" size={selIcons ? 20 : 16} />{selIcons ? null : <kbd>X</kbd>}</button>
            </Tip>
            <FilterMenu filters={store.filters.value} onChange={setFilter} />
          </div>
        ) : null}
        {chips && !selectedFace() && selectedPlaneFeature() ? <button ref={chipEl as never} class="face-sketch-chip" data-act="sketch-on-plane" onClick={() => { const p = selectedPlaneFeature(); if (p) startNewSketch({ kind: 'feature', id: p.id }); }}>{t('app.sketch.onPlane')}</button> : null}
        {chips && selectedFace() ? (
          <div ref={chipEl} class="face-sketch-chips">
            <button class="face-sketch-chip" onClick={() => { const f = selectedFace(); if (f) startNewSketch({ kind: 'face', id: f }); }}>{t('app.sketch.onFace')}</button>
            <button class="face-sketch-chip alt" data-act="sketch-offset" aria-expanded={offsetFace !== null} onClick={() => setOffsetFace(offsetFace ? null : selectedFace())}>{t('app.sketch.atOffset')}</button>
            {offsetFace ? (
              <form class="face-offset" data-testid="face-offset" onSubmit={(e) => { e.preventDefault(); const v = offsetDistance(offsetVal); if (v !== null) sketchAtOffset(offsetFace, v); }}>
                <label><span>{t('app.sketch.offsetLabel')}</span><input type="text" inputMode="decimal" value={offsetVal} autoFocus onInput={(e) => setOffsetVal(e.currentTarget.value)} aria-label={t('app.sketch.offsetLabel')} /><span class="unit">mm</span></label>
                <div class="hint">{t('app.sketch.offsetHint')}</div>
                <button type="submit" class="face-sketch-chip" disabled={offsetDistance(offsetVal) === null}>{t('app.sketch.offsetGo')}</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {sketchBar}
          </>}
          bottom={<>
        {handles.askEl}
        {handles.hintEl}
        {emptyPart1 && !store.busy.value ? <SafeStartCard active={refPlane(refSel)} onHover={setRefHover} onSketch={startNewSketch} onClose={() => dismissStart(tabSet.activeId)} /> : null}
          </>}
          status={<>
        <div class="vp-notes">{handles.aboutEl}<QuickMeasure lines={quickText} /></div>
          </>} />
      </div>
    </>
  );
}
