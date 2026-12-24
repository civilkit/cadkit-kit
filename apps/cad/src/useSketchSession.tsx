// The sketch session: entering and leaving a sketch, the active sketch tool, entity and dimension
// editing, constraints, underlay calibration and creating features from a sketch. Extracted from main.tsx.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import type { EquationResult, FreeItem, FieldSpec, PanelSpec } from '@kit/sketch';
import type { HoleThread } from './holeThread';
import type { SketchPrefs } from './sketchPrefs';
import type { Diagnosis, DiagRoot } from './errorSummary';
import type { SketchBoxEvent, SketchPointerEvent } from '@kit/viewport';
import { isPlaneId, planeName, PlaneId } from './planeNames';
import { lastSketchPlane } from './sketchTarget';
import { EditOp } from '@ck/session';
import { markerStyleFor } from '@kit/viewport';
import { autoCutFlip } from './editorFixes';
import { defaultExtrudeOp, KERNEL_SUPPORTS_NEW_BODY, nextBodyName } from './extrudeOp';
import { featureLabel, pipeCutNotice } from './featureCreators';
import { boundaryState, prepareBoundary } from './boundarySlots';
import { findThickness, thickenGroup, thickenMade, thickenTryOps } from './thickenRules';
import { hasPointEntities, holeOps, revolveOps } from './featureCommands';
import { draftOps } from './refusedDraft';
import { annotate, gridCapture, expandFocus, rectangleAxisLocks, layoutDimensions, placementsOf, placementFromPointer, setDimPlacement, resetDimPlacement, applySnapConstraints, boxSelect, conflictingGeometry, constraintTargets, definitionMap, deleteEntity, fullyDefine, makeDriven, makeDriving, replaceCandidates, withoutConstraint, refAnnotations, refDimsOf, shownValue, removeDimension, removeRefDim, toggleRadiusDiameter, markNewAsConstruction, setConstruction, entityDims, entityShape, pickEntity, withPickedEntity, pointDims, removeConstraintById, setConstraintValue, setEntityDim, setPointDim, snapAt, alignSourceAt, toolById, OFFSET_FACE_KEY, sketchReferenceEdges, buildModelSnaps, attachModelSnap, constrainTypedPoint, newPointAt, opensCoordBox, coordBoxText, EMPTY_MODEL_SNAPS, TypedPoint, ExtrusionSpan, ModelSnaps, SnapHit, ToolEnv, ToolEvent, ToolOutput, describeFree, freeParts, suggestionsFor, applySuggestion, tooltipItems, effectiveMarkMode, freedomHighlight, withoutSuggestion, Suggestion } from '@kit/sketch';
import type { SketchPreviewShape } from '@kit/viewport';
import { errorText } from '@kit/ui';
import { addsMaterial, junctionFilletOps } from './junction';
import { usedBodyNames } from './bodyOps';
import { MaterialChoice } from './MaterialEditor';
import { plateFromOutline, PlateInfo } from './CornerHolesPanel';
import { matchCombo } from './keymap';
import { getBindings } from './keymapStore';
import { Calibration } from './UnderlayPanel';
import { UNDERLAY_KEY, pruneUnderlays, underlaysOf } from './underlay';
import { useUnderlay } from './useUnderlay';
import { bytesToBase64Async, MESH_KEY } from './meshes/meshDoc';
import { knurlOwner } from './knurlEdit';
import { DEFAULT_CORNER, faceOutline, withCornerHoles, CornerRecord, Pt as HolePt } from './cornerHoles';
import { newHoleOnFace } from './holeData';
import { ThreadEntry } from './patternThreads';
import { gearOwner } from './gearData';
import { marineOwner } from './marineData';
import { impellerOwner } from './impellerData';
import { DEFAULT_PROP, propOwner } from './propData';
import { defineVariable, readVars } from './variables';
import { dimTabOrder, nextDim } from './dimTab';
import { applyExtrudeMemory, memoryOp, recallFor } from './featureMemory';
import { planeRefOf, redefinePlaneOps, redefineSelf, type SketchPlaneRef } from './redefinePlane';
import { addedSummary } from './fullyDefineMsg';
import { nextSeed, seedsField, toolTakesKey, armKeyboardPrime, primeSketchKeyboard, tabIntoFields, seedFirstFieldNow, dropFieldsUnlessHovered } from './SketchFields';
import { markOffsetsOf, setMarkOffset, resetMarkOffset, withMarkOffsets, takesOffset } from '@kit/sketch';
import { parseHandlePoint, isPathCurve, isText, patchText, textNotes, textOutlineOf, TextPatch } from '@kit/sketch';
import { equationSpec, isEquation, patchEquation, EquationFields } from '@kit/sketch';
import { readout, clearReadout } from './sketchReadout';
import { constrainsFromGuides, escapeCancelsSketch, lookChipNeeded, reopenNeedsFit, reopenNeedsOrient, keepsViewUp, toToolSettings } from './sketchPrefs';
import { AnnotationItem } from './SketchAnnotations';
import { separateMarks, visibleChips } from './annotChips';
import { useSketchSessionGone } from './sessionGone';
import { projectShape, labelBox } from './dimGraphics';
import { t } from './i18n';
import { toolStartHint } from './sketchToolHint';
import { opensInEditSubd } from './subd/edit';
import { sketchTools, nextExtrudeTarget, defaultCutRegions, withExactEdges } from '@kit/sketch';
import { defaultThickness } from './thinRules';
import { app, ATTACH_MODEL_TAGS, bodyViewNow, controller, OBJECT_SNAPS_OFF, platform, refreshMeshes, rejections, store, textEditRef, timed } from './appContext';

import type { useWizards } from './useWizards';

export type WizardsLate = Pick<ReturnType<typeof useWizards>, 'setPropWiz' | 'setImpWiz' | 'openSketch3d' | 'openFrame' | 'openKnurlEdit'>;

export interface SketchDeps {
  beginPlanePick: () => void;
  calibRef: { current: Calibration | null };
  conTipOver: { current: boolean };
  constructionModeRef: { current: boolean };
  cornerSelRef: { current: string[] };
  defining: boolean;
  dimDragRef: { current: { id: string; place: { level: number; side: 1 | -1; }; } | null };
  dimEdit: { id: string; x: number; y: number; value: number; expr?: string; } | null;
  dimMenu: { id: string; type: string; driven: boolean; placed: boolean; x: number; y: number; } | null;
  dimTabRef: { current: 0 | 1 | -1 };
  doc: PartDoc | null;
  draft: Record<string, unknown>;
  draftRef: { current: Record<string, unknown> };
  dwellRef: { current: { timer: ReturnType<typeof setTimeout> | null; fired: boolean; } };
  editingId: string | null;
  editingIdRef: { current: string | null };
  eqResultRef: { current: { key: string; r: EquationResult | null; } };
  freeSeq: { current: number };
  freeState: { items: FreeItem[]; suggestions: Suggestion[]; } | null;
  holeSketchRef: { current: boolean };
  hotConstraint: string | null;
  hoverFocus: string | null;
  hoverFocusTimer: { current: NodeJS.Timeout | null };
  hoverRef: { current: { entity?: string; point?: string; constraint?: string; } };
  lastOutRef: { current: ToolOutput<unknown> | null };
  lastPointerTypeRef: { current: "mouse" | "pen" | "touch" };
  lastPosRef: { current: { x: number; y: number; } };
  markDragRef: { current: { id: string; off: { du: number; dv: number; }; } | null };
  multiSelRef: { current: string[] };
  onCancel: () => Promise<void>;
  onConfirm: (next: Record<string, unknown>, thread?: HoleThread | null) => Promise<void>;
  pendingTypedRef: { current: TypedPoint | null };
  planeLabel: (id: string) => string;
  prefsRef: { current: SketchPrefs };
  projectSelRef: { current: string[] };
  redefinePlaneRef: { current: string | null };
  redraw: Dispatch<StateUpdater<number>>;
  seedAtRef: { current: number };
  seedBufRef: { current: string };
  selConstraint: string | null;
  selEntityRef: { current: { kind: "entity" | "point"; id: string; x: number; y: number; } | null };
  selectedId: string | null;
  setBoxRect: Dispatch<StateUpdater<{ x0: number; y0: number; x1: number; y1: number; crossing: boolean; } | null>>;
  setCalibState: Dispatch<StateUpdater<Calibration | null>>;
  setConTip: Dispatch<StateUpdater<{ target: string; x: number; y: number; } | null>>;
  setCoordBox: Dispatch<StateUpdater<{ initial: string; } | null>>;
  setDefining: Dispatch<StateUpdater<boolean>>;
  setDimEdit: Dispatch<StateUpdater<{ id: string; x: number; y: number; value: number; expr?: string; } | null>>;
  setDimMenu: Dispatch<StateUpdater<{ id: string; type: string; driven: boolean; placed: boolean; x: number; y: number; } | null>>;
  setDraft: Dispatch<StateUpdater<Record<string, unknown>>>;
  setEditingId: Dispatch<StateUpdater<string | null>>;
  setEditingMaterial: Dispatch<StateUpdater<boolean>>;
  setEntityOut: Dispatch<StateUpdater<{ fields: FieldSpec[]; x: number; y: number; } | null>>;
  setFieldSeed: Dispatch<StateUpdater<{ n: number; text: string | null; }>>;
  setFreeState: Dispatch<StateUpdater<{ items: FreeItem[]; suggestions: Suggestion[]; } | null>>;
  setHoleCorner: Dispatch<StateUpdater<{ plate: PlateInfo; rec: CornerRecord; } | null>>;
  setHotConstraint: Dispatch<StateUpdater<string | null>>;
  setHoverFocus: Dispatch<StateUpdater<string | null>>;
  setHoverTip: Dispatch<StateUpdater<{ text: string; x: number; y: number; } | null>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  setLookChip: Dispatch<StateUpdater<boolean>>;
  setPicked: Dispatch<StateUpdater<{ path: string; value: unknown; once?: boolean; } | null>>;
  setPickingPath: Dispatch<StateUpdater<string | null>>;
  setPlanePick: Dispatch<StateUpdater<boolean>>;
  setPreviewDiag: Dispatch<StateUpdater<{ d: Diagnosis; fresh: DiagRoot[]; } | null>>;
  setPreviewHint: (h: string | null) => void;
  setRefHover: Dispatch<StateUpdater<string | null>>;
  setRefSel: Dispatch<StateUpdater<string | null>>;
  setReportOpen: Dispatch<StateUpdater<boolean>>;
  setSelConstraint: Dispatch<StateUpdater<string | null>>;
  setSelectedId: Dispatch<StateUpdater<string | null>>;
  setShowFree: Dispatch<StateUpdater<boolean>>;
  setSketchHint: Dispatch<StateUpdater<string | null>>;
  setSketchToolId: Dispatch<StateUpdater<string | null>>;
  setSketching: Dispatch<StateUpdater<{ id: string; name: string; plane?: string; } | null>>;
  setToolOut: Dispatch<StateUpdater<{ fields: FieldSpec[]; panel?: PanelSpec; x: number; y: number; pending?: string[]; snapLabel?: string; snapModel?: boolean; } | null>>;
  setUnderlayOpen: Dispatch<StateUpdater<string | null>>;
  setUseMatColour: Dispatch<StateUpdater<boolean>>;
  showFree: boolean;
  sketchBoxRef: { current: ((ev: import("@kit/viewport").SketchBoxEvent) => void) | null };
  sketchCancelRef: { current: ((fromKey?: boolean) => void) | null };
  sketchConfirmRef: { current: (() => void) | null };
  sketchDoubleRef: { current: ((ev: import("@kit/viewport").SketchPointerEvent) => void) | null };
  sketchDragEndRef: { current: (() => void) | null };
  sketchHoverRef: { current: ((ev: import("@kit/viewport").SketchPointerEvent) => void) | null };
  sketchKeyRef: { current: ((e: KeyboardEvent) => boolean) | null };
  sketchMoveRef: { current: ((pointId: string, u: number, v: number) => void) | null };
  sketchPointerRef: { current: ((ev: import("@kit/viewport").SketchPointerEvent) => void) | null };
  sketchPrefs: SketchPrefs;
  sketchRedoRef: { current: (() => void) | null };
  sketchSelectRef: { current: ((ev: import("@kit/viewport").SketchPointerEvent) => void) | null };
  sketchToolId: string | null;
  sketchToolRef: { current: string | null };
  sketchUndoRef: { current: (() => void) | null };
  sketching: { id: string; name: string; plane?: string; } | null;
  sketchingRef: { current: boolean };
  startOnFeatureRef: { current: (id: string) => void };
  startSketchRef: { current: (plane: PlaneId) => void };
  textPickKindRef: { current: "centre" | "path" };
  textPickRef: { current: string | null };
  toolEntitiesRef: { current: string[] };
  toolStateRef: { current: unknown };
  toolTolRef: { current: number };
  touchPlaceRef: { current: Set<string> | null };
  touchRef: { current: { state: unknown; out: ToolOutput<unknown> | null; dragged: boolean; } | null };
  typedExprRef: { current: Map<string, string> };
  underlayMoveRef: { current: ((id: string, x: number, y: number, commit: boolean) => void) | null };
  underlayOpen: string | null;
  updatePrefs: (patch: Partial<SketchPrefs>) => void;
  viewTick: Dispatch<StateUpdater<number>>;
  /** Wizard controls the shell assigns right after its wizard hook is created (`Object.assign`); no call runs before then. */
  late: Partial<WizardsLate>;
}

export function useSketchSession(deps: SketchDeps) {
  const { beginPlanePick, calibRef, conTipOver, constructionModeRef, cornerSelRef, defining, dimDragRef, dimEdit, dimMenu, dimTabRef, doc, draft, draftRef, dwellRef, editingId, editingIdRef, eqResultRef, freeSeq, freeState, holeSketchRef, hotConstraint, hoverFocus, hoverFocusTimer, hoverRef, lastOutRef, lastPointerTypeRef, lastPosRef, markDragRef, multiSelRef, onCancel, onConfirm, pendingTypedRef, planeLabel, prefsRef, projectSelRef, redefinePlaneRef, redraw, seedAtRef, seedBufRef, selConstraint, selEntityRef, selectedId, setBoxRect, setCalibState, setConTip, setCoordBox, setDefining, setDimEdit, setDimMenu, setDraft, setEditingId, setEditingMaterial, setEntityOut, setFieldSeed, setFreeState, setHoleCorner, setHotConstraint, setHoverFocus, setHoverTip, setLeftTab, setLookChip, setPicked, setPickingPath, setPlanePick, setPreviewDiag, setPreviewHint, setRefHover, setRefSel, setReportOpen, setSelConstraint, setSelectedId, setShowFree, setSketchHint, setSketchToolId, setSketching, setToolOut, setUnderlayOpen, setUseMatColour, showFree, sketchBoxRef, sketchCancelRef, sketchConfirmRef, sketchDoubleRef, sketchDragEndRef, sketchHoverRef, sketchKeyRef, sketchMoveRef, sketchPointerRef, sketchPrefs, sketchRedoRef, sketchSelectRef, sketchToolId, sketchToolRef, sketchUndoRef, sketching, sketchingRef, startOnFeatureRef, startSketchRef, textPickKindRef, textPickRef, toolEntitiesRef, toolStateRef, toolTolRef, touchPlaceRef, touchRef, typedExprRef, underlayMoveRef, underlayOpen, updatePrefs, viewTick, late } = deps;
  // The wizard controls are wired by the shell after its wizard hook exists; they are called from handlers, never during render.
  const setPropWiz = late.setPropWiz as WizardsLate['setPropWiz'];
  const setImpWiz = late.setImpWiz as WizardsLate['setImpWiz'];
  const openSketch3d = late.openSketch3d as WizardsLate['openSketch3d'];
  const openFrame = late.openFrame as WizardsLate['openFrame'];
  const openKnurlEdit = late.openKnurlEdit as WizardsLate['openKnurlEdit'];

  const openMaterial = () => {
    if (!doc) return;
    if (editingId) void onCancel();
    setEditingMaterial(true);
    if (store.workspace.value.leftTabs) setLeftTab('Editor');
  };
  const closeMaterial = () => { setEditingMaterial(false); setLeftTab('Features'); };
  const applyMaterial = (c: MaterialChoice) => {
    setUseMatColour(c.useColour);
    if (controller.setMaterial(c.name)) store.notify(t('material.changed', { name: c.name }));
    closeMaterial(); redraw((n) => n + 1);
  };
  /** The camera on entering a sketch: squared up when the view is not kept, or for a NEW sketch with 'Auto look normal'; otherwise left alone, with a Look normal chip when it is angled to the plane (more than 5 degrees). Re-opening an existing sketch also frames it: squared up and fitted, or, with the view kept, fitted when part of the sketch is out of view. */
  const enteredSketch = (isNew: boolean) => {
    const p = prefsRef.current;
    if (!p.keepView || (isNew && p.autoLookNormal) || (!isNew && reopenNeedsOrient(true, app.viewport?.sketchLookAngle() ?? null))) { app.viewport?.orientToSketch(!isNew, keepsViewUp(isNew, controller.sketchDraft()?.plane as { kind: string } | undefined)); setLookChip(false); return; }
    if (!isNew && reopenNeedsFit(app.viewport?.sketchFullyVisible() ?? null)) app.viewport?.fit();
    setLookChip(lookChipNeeded(app.viewport?.sketchLookAngle() ?? null));
  };
  const lookNormal = () => { app.viewport?.orientToSketch(); setLookChip(false); };
  const startEditing = (id: string) => {
    // a thread copy made by a pattern is read-only: its source thread is the one to edit, and every copy follows
    const copy = id.includes('@') ? (controller.threadsNow() as ThreadEntry[]).find((x) => x.id === id) : undefined;
    if (copy?.instanceOf && doc?.features.some((x) => x.id === copy.instanceOf)) { store.notify(t('app.thread.followed', { face: copy.face ?? id, id: copy.instanceOf }), 'info'); id = copy.instanceOf; }
    setEditingMaterial(false);
    setSelectedId(id);
    const f = doc?.features.find((x) => x.id === id) as { type?: string; name?: string } | undefined;
    if (f?.type === 'foldCheck') void controller.publishFoldIssues();   // its list is what a preview found: fill it on open, not on the first form change
    const marine = marineOwner((controller.document()?.features ?? []) as unknown[], id);
    if (marine) {   // any feature a marine propeller made opens the marine wizard on its parameters
      setSelectedId(marine.hubId); setEditingId(null); setPropWiz({ params: DEFAULT_PROP, marine: marine.params, roles: marine.roles, hubId: marine.hubId });
      setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
      setLeftTab('Editor');
      return;
    }
    const imp = impellerOwner((controller.document()?.features ?? []) as unknown[], id);
    if (imp) {   // any feature an impeller made opens the impeller wizard on its parameters
      setSelectedId(imp.hubId); setEditingId(null); setImpWiz({ params: imp.params, roles: imp.roles, hubId: imp.hubId });
      setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
      setLeftTab('Editor');
      return;
    }
    const prop = propOwner((controller.document()?.features ?? []) as unknown[], id);
    if (prop) {   // any feature a propeller made opens the wizard on its parameters
      setSelectedId(prop.hubId); setEditingId(null); setPropWiz({ params: prop.params, roles: prop.roles, hubId: prop.hubId });
      setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
      setLeftTab('Editor');
      return;
    }
    if ((f as { type?: string } | undefined)?.type === 'sketch3d') { openSketch3d(id); return; }   // a 3D sketch reopens the 3D Sketch panel on its points
    if ((f as { type?: string } | undefined)?.type === 'frame') { openFrame(id); return; }   // a frame reopens the Frame panel on its parameters
    const knurl = knurlOwner((controller.document()?.features ?? []) as never, id);
    if (knurl) { openKnurlEdit({ owner: knurl }); return; }   // a knurl the wizard made (or a faceted band) reopens the Knurl wizard; unmarked ones stay on the generic editor
    const gear = gearOwner((controller.document()?.features ?? []) as unknown[], id);
    if (gear) {   // any feature a gear made opens the Gear editor on its parameters
      setSelectedId(gear.profileId); setEditingId(gear.profileId);
      setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
      setLeftTab('Editor');
      return;
    }
    if (f?.type === 'sketch') {
      // a feature panel is open with edits not yet accepted (Cut depth, a flipped side): opening its sketch would drop them silently, so they are kept first (the refusal, if any, keeps the panel open and the sketch closed)
      const open = editingId, pending = open && Object.keys(draftRef.current).length > 0 ? draftRef.current : null;
      if (!pending) { setEditingId(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null); }
      resetSketchShell();
      void (async () => {
        if (pending && open) {
          await onConfirm(pending);
          if (editingIdRef.current === open) return;   // refused: the panel stays on the same draft with the reason
          store.notify(t('app.sketch.keptEdits'), 'info');
        }
        const view = await controller.beginSketch(id);
        if (!view) { store.notify(t('app.sketch.failed'), 'error'); return; }
        setSketching({ id, name: featureLabel(controller.document(), f as never) || id });
        enteredSketch(false);
      })();
      return;
    }
    setEditingId(id);
    // a feature with an edges list (Fillet, Chamfer...) opens with that field active, so taps add edges without a modifier key
    const now = (controller.document()?.features.find((x) => x.id === id) ?? f) as { edges?: unknown; corners?: unknown } | undefined;   // a feature just added is not in this render's doc yet
    const withEdges = Array.isArray(now?.edges);
    // a Sheet corner with no corners yet opens with its field active too (the Corner command needs nothing selected first)
    const withCorners = !withEdges && Array.isArray(now?.corners) && now.corners.length === 0;
    if (withEdges) store.select([]);
    if (withCorners) { store.select([]); cornerSelRef.current = []; store.mode.value = 'vertex'; }
    setDraft({}); setPicked(null); setPickingPath(withEdges ? 'edges' : withCorners ? 'corners' : null); setPreviewHint(null);
    setLeftTab('Editor');
  };
  // Sketch session handlers. The viewport was built once, so it calls through
  // these refs; the actual work reads the controller's current draft (which
  // carries the solver's folds from earlier drags).
  sketchMoveRef.current = (pointId, u, v) => {
    const handle = parseHandlePoint(pointId);   // a spline tangent handle moves the tangent, not a point
    void (handle ? controller.dragSketchTangent(handle.spline, handle.point, u, v) : controller.dragSketchPoint(pointId, u, v)).then((r) => {
      setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null));
    });
  };
  // the drop: one undo step when the point moved; a drag the solver refused goes back (the hint says why) and is no step
  sketchDragEndRef.current = () => {
    void controller.endSketchDrag().then((r) => {
      if (r.stale) return;
      setSketchHint(r.hint ? t(r.hint) : null);
      viewTick((n) => n + 1);   // the DOF badge now counts the sketch without the drag pin
    });
  };
  const selectTool = (id: string | null) => {
    if (calibRef.current) { calibRef.current = null; setCalibState(null); }   // choosing a tool ends a calibration
    // leaving the Line tool mid-chain (Escape, another tool): the tool ends its chain first, which removes a start point nothing was drawn from
    for (let i = 0; i < 3 && sketchToolRef.current === 'line' && (toolStateRef.current as { last?: string } | null)?.last; i++) runTool({ type: 'key', key: 'Escape' });
    // leaving a spline with points picked (another tool, the check mark): the curve is finished with the points it has, or, with too few for a curve, its points go away; it used to vanish and leave the points behind
    if (['spline', 'cvspline'].includes(sketchToolRef.current ?? '') && (toolStateRef.current as { pts?: string[] } | null)?.pts?.length) {
      runTool({ type: 'key', key: 'Enter' });
      if ((toolStateRef.current as { pts?: string[] } | null)?.pts?.length) runTool({ type: 'key', key: 'Escape' });
    }
    // pressing a tool that works on a picked set (Mirror, the patterns) again while it is on does nothing: starting it over would drop the set it already took
    if (id && id === sketchToolRef.current && ['mirror', 'pattern-linear', 'pattern-circular'].includes(id)) return;
    const entry = id ? toolById(id) : undefined;
    typedExprRef.current.clear();
    // entities picked in Select mode go to the tool (move, copy, rotate, scale, patterns) and the selection itself is let go
    toolEntitiesRef.current = id ? selectedEntityIds() : [];
    if (id) { selEntityRef.current = null; multiSelRef.current = []; setEntityOut(null); }
    if (dwellRef.current.timer) { clearTimeout(dwellRef.current.timer); dwellRef.current.timer = null; }
    dwellRef.current.fired = false;
    sketchToolRef.current = entry ? entry.id : null;
    toolStateRef.current = entry ? entry.tool.start() : null;
    lastOutRef.current = null;
    pendingTypedRef.current = null; setCoordBox(null);
    setSketchToolId(entry ? entry.id : null);
    setSketchHint(toolStartHint(entry ? entry.id : null));   // the last tool's hint must not stay on screen for this one
    setToolOut(null);
    app.viewport?.setSketchTool(!!entry);
    readout.snapAt.value = null; readout.snapName.value = null; readout.from.value = null;
    if (!entry) { app.viewport?.setSketchPreview([]); applyHighlight(); }
    // Offset chosen while the sketch is on a face: offer that face's outline offset inward right away
    else if (entry.id === 'offset' && projectSelRef.current.length) runTool({ type: 'key', key: OFFSET_FACE_KEY });
    else if (toolEntitiesRef.current.length || ['mirror', 'pattern-linear', 'pattern-circular'].includes(entry.id)) runTool({ type: 'move', at: { x: 0, y: 0 }, mods: { shift: false, ctrl: false, alt: false } });   // lets a tool that acts on a selection take it up at once
  };
  /** The active tool starts over (its picks, typed and locked fields and preview are dropped) and stays selected. */
  const resetActiveTool = () => {
    const entry = sketchToolRef.current ? toolById(sketchToolRef.current) : undefined;
    if (!entry) return;
    typedExprRef.current.clear();
    toolStateRef.current = entry.tool.start();
    lastOutRef.current = null;
    pendingTypedRef.current = null; setCoordBox(null);
    seedBufRef.current = '';
    setToolOut(null);
    app.viewport?.setSketchPreview([]);
    readout.from.value = null;
  };
  /** What the pointer is snapped to, drawn as markers and dotted guides, plus the ring on the chain end. */
  const snapVisuals = (draft: import('@kit/sketch').SketchDraft, snap: SnapHit | undefined, out: ToolOutput<unknown>): SketchPreviewShape[] => {
    const shapes: SketchPreviewShape[] = [];
    const style = markerStyleFor(snap);
    if (snap && style && snap.kind !== 'align') {
      // the glyph says what the point is (see snapMarks.ts); model snaps use the same glyphs in the model colour, with a dashed guide through the body
      shapes.push({ kind: 'marker', at: snap.at, style, ...(snap.model ? { model: true } : {}) });
      if (snap.model && snap.guide) shapes.push({ kind: 'guide', a: snap.guide.a, b: snap.guide.b, model: true });
      else if (snap.kind === 'extension' && snap.guide) shapes.push({ kind: 'guide', a: snap.guide.a, b: snap.guide.b });
    }
    else if (snap?.kind === 'align') {
      shapes.push({ kind: 'marker', at: snap.at, style: 'align' });
      for (const id of [snap.alignTo?.x, snap.alignTo?.y]) {
        const src = id ? alignSourceAt(draft, id) : undefined;
        if (src) { shapes.push({ kind: 'marker', at: src, style: 'align' }); shapes.push({ kind: 'guide', a: src, b: snap.at }); }
      }
    }
    if (out.anchor) shapes.push({ kind: 'marker', at: out.anchor, style: 'anchor' });
    // an inferred horizontal or vertical: a dotted guide through the start of the segment, running past both ends
    const seg = out.preview[0];
    if (out.from && seg && seg.kind === 'line' && out.pending?.some((p) => p === 'horizontal' || p === 'vertical')) {
      const f = out.from, e = seg.b;
      shapes.push({ kind: 'guide', a: { x: f.x - (e.x - f.x) * 0.6, y: f.y - (e.y - f.y) * 0.6 }, b: { x: f.x + (e.x - f.x) * 2.5, y: f.y + (e.y - f.y) * 2.5 } });
    }
    return shapes;
  };
  /** Enter in the coordinate box: the tool gets a click at the typed place and the point it makes there is dimensioned from the origin. */
  const placeTyped = (pt: TypedPoint) => {
    setCoordBox(null);
    pendingTypedRef.current = pt;
    runTool({ type: 'click', at: { x: pt.x, y: pt.y }, mods: { shift: false, ctrl: false, alt: false } });
  };
  const runTool = (ev: ToolEvent, dry = false): ToolOutput<unknown> | undefined => {
    const entry = sketchToolRef.current ? toolById(sketchToolRef.current) : undefined;
    const draft = controller.sketchDraft();
    if (!entry || !draft) return;
    const snap = ev.type === 'move' || ev.type === 'click' ? ev.snap : undefined;
    const frame = controller.sketchFrame();
    const plainEdges: import('@kit/sketch').BodyEdge[] = controller.bodyEdges().flatMap((e) => (e.pts && e.pts.length >= 2 ? [{ key: e.key, faces: e.faces, pts: e.pts }] : []));
    // an edge that is the wall of an extruded sketch spline projects as that spline itself, not a fit through its tessellation
    const edges = withExactEdges(plainEdges, (controller.document()?.features ?? []) as never, (id) => controller.sketchFrameOf(id));
    // curves of the other (consumed) sketches are reference edges too
    const refEdges = sketchReferenceEdges((controller.document()?.features ?? []) as never, (id) => controller.sketchFrameOf(id), draft.id, edges);
    edges.push(...refEdges);
    const env: ToolEnv = { ...(frame ? { body: { frame, edges } } : {}), tol: toolTolRef.current, selection: projectSelRef.current, entities: toolEntitiesRef.current };
    const out = entry.tool.step(toolStateRef.current, ev, draft, toToolSettings(prefsRef.current), env);
    if (dry) return out;   // only asking what the event would do
    // a click that snapped to a midpoint or an alignment makes that a real constraint, so it survives later edits
    if (ev.type === 'click' && out.draft !== draft && constrainsFromGuides(prefsRef.current, ev.mods.shift)) out.draft = applySnapConstraints(draft, out.draft, snap);
    // Shift+click on a model point attaches the new point to the model (a fixed reference point there); a centre or midpoint of the body's edges is attached without Shift (that is the point of picking it)
    if (ev.type === 'click' && out.draft !== draft && snap?.model && (ev.mods.shift || ATTACH_MODEL_TAGS.has(snap.model))) out.draft = attachModelSnap(draft, out.draft, snap);
    // a point typed in the coordinate box: once the tool has made its point there, it is dimensioned from the origin (a zero coordinate lies on the axis instead)
    if (out.draft !== draft && pendingTypedRef.current) {
      const id = newPointAt(draft, out.draft, pendingTypedRef.current);
      if (id) { out.draft = constrainTypedPoint(out.draft, id, pendingTypedRef.current); pendingTypedRef.current = null; }
    }
    if (out.draft !== draft && constructionModeRef.current && entry.group === 'draw') out.draft = markNewAsConstruction(draft, out.draft);
    toolStateRef.current = out.state;
    // dimensions this step created from a typed variable / expression keep their link, so changing the variable resizes the sketch
    if (out.draft !== draft && typedExprRef.current.size) {
      const had = new Set(draft.constraints.map((c) => c.id));
      let changed = false;
      const cs = out.draft.constraints.map((c) => {
        if (had.has(c.id) || typeof c.value !== 'number' || c.expr) return c;
        const k = String(Math.round(c.value * 1e6)), e = typedExprRef.current.get(k);
        if (!e) return c;
        typedExprRef.current.delete(k); changed = true;
        return { ...c, expr: e.replace(/^\s*=\s*/, '') };
      });
      if (changed) out.draft = { ...out.draft, constraints: cs };
    }
    // the Dimension tool just resolved what it measures (two lines: their angle ...): its value field takes the focus, selected, ready to be typed over
    if (entry.id === 'dimension' && out.fields.length && !lastOutRef.current?.fields.length) {
      setFieldSeed((s0) => ({ n: s0.n + 1, text: null }));
      if (ev.type === 'click' && lastPointerTypeRef.current !== 'mouse') { primeSketchKeyboard(document, window, false); armKeyboardPrime(); }   // a finger or pen lift: focus inside the click that follows, or iOS shows no keyboard
    }
    lastOutRef.current = out;
    app.viewport?.setSketchPreview([...(out.preview as SketchPreviewShape[]), ...snapVisuals(draft, snap, out)]);
    readout.snapAt.value = snap ? snap.at : null;
    readout.snapName.value = snap && snap.kind !== 'grid' ? t('app.sketch.snap.' + (snap.model ?? (snap.kind === 'point' ? snap.role ?? 'point' : snap.kind))) : snap ? t('app.sketch.snap.grid') : null;
    readout.from.value = out.from ?? out.anchor ?? null;
    setToolOut({ fields: out.fields, ...(out.panel ? { panel: out.panel } : {}), x: lastPosRef.current.x, y: lastPosRef.current.y, pending: out.pending, snapLabel: snap ? t('app.sketch.snap.' + (snap.model ?? (snap.kind === 'point' ? snap.role ?? 'point' : snap.kind))) : undefined, snapModel: !!snap?.model });
    const toolHint = (): string => t(out.hint!, out.hintArgs ?? (out.dropped ? { kinds: out.dropped.map((k) => t('app.sketch.constraint.' + k, undefined, k)).join(', ') } : undefined));
    if (out.hint) setSketchHint(toolHint());
    if (out.replace && !dry) {   // a constraint refused because it contradicts one that is there: offer to swap them
      const rep = out.replace, name = t('app.sketch.constraint.' + rep.type, undefined, rep.type);
      store.notify(t('app.sketch.replace.offer', { old: name }), 'info', { label: t('app.sketch.replace.action'), run: () => {
        if (controller.sketchDraft()?.id !== rep.draft.id) return;   // the sketch was closed meanwhile
        applyDraft(rep.draft, (r) => finishReplace(r, name));
      } });
    }
    if (out.draft !== draft) {
      if (['move', 'copy', 'rotate', 'scale', 'mirror', 'pattern-linear', 'pattern-circular'].includes(entry.id)) toolEntitiesRef.current = [];   // done: the next run picks again
      const before = new Set(draft.constraints.map((c) => c.id));
      const placed = (entry.id === 'text' || entry.id === 'equation') && ev.type === 'click' ? (out.state as { placed?: string }).placed : undefined;
      void controller.applySketchDraft(out.draft).then((r) => {
        setSketchHint(r.ok || r.stale ? (out.hint ? toolHint() : null) : (r.hint ? t(r.hint) : null));
        viewTick((n) => n + 1);   // the solver's answer (degrees of freedom, constraint list) arrives after the tool's own redraw
        if (r.ok && !r.stale) {
          // a dimension the sketch already fixes becomes a reference dimension and says so; the "clashes, Replace?" offer would contradict that, so it is only for Shift (replace at once) and for relations
          const shift = ev.type === 'click' && !!ev.mods?.shift;
          if (shift || !settleDimensions(before, r.status)) void offerReplace(before, r.status, shift);
        }
        // a placed text or equation curve is edited in its panel: back to Select mode with the new entity picked
        if (placed && r.ok) { selectTool(null); selectEntity(placed, lastPosRef.current.x, lastPosRef.current.y); }
        // a circle dragged out by a finger: it is picked and its radius field takes the focus (the digit keypad), so an exact size can be typed
        const prior = touchPlaceRef.current;
        if (prior) {
          touchPlaceRef.current = null;
          const added = r.ok && !r.stale ? controller.sketchDraft()?.entities.find((x) => !prior.has(x.id)) : undefined;
          if (added) { selectTool(null); selectEntity(added.id, lastPosRef.current.x, lastPosRef.current.y, true); }
        }
      });
    }
    return out;
  };
  /** Draw the highlights: the selected item, what the pointer is over, and what a hovered constraint refers to. */
  const applyHighlight = () => {
    const draft = controller.sketchDraft();
    if (!draft) { app.viewport?.setSketchPreview([]); return; }
    const shapes: SketchPreviewShape[] = [];
    const sel = selEntityRef.current;
    const h = hoverRef.current;
    const entities = new Set<string>();
    const points = new Set<string>();
    if (sel?.kind === 'entity') entities.add(sel.id);
    for (const id of multiSelRef.current) entities.add(id);
    if (sel?.kind === 'point') points.add(sel.id);
    if (h.entity) entities.add(h.entity);
    if (h.point) points.add(h.point);
    if (h.constraint) {
      const targets = constraintTargets(draft, h.constraint);
      targets.entities.forEach((e) => entities.add(e));
      targets.points.forEach((p) => points.add(p));
    }
    for (const id of entities) {
      const cons = draft.entities.find((e) => e.id === id)?.construction === true;
      shapes.push(...(entityShape(draft, id) as SketchPreviewShape[]).map((sh) => (cons && (sh.kind === 'line' || sh.kind === 'circle') ? { ...sh, dashed: true } : sh)));
    }
    for (const id of points) {
      const p = draft.points.find((q) => q.id === id);
      if (p) shapes.push({ kind: 'marker', at: { x: p.x, y: p.y }, style: 'point' });
    }
    app.viewport?.setSketchPreview(shapes);
  };
  /** Pick (or clear) what is under a click in Select mode: highlight it and offer its size or position as editable fields. */
  const selectItem = (kind: 'entity' | 'point', id: string | null, x: number, y: number, focus = false) => {
    const draft = controller.sketchDraft();
    if (id) setSelConstraint(null);   // one selection at a time: a picked entity replaces a picked constraint chip
    if (!id || !draft) {
      selEntityRef.current = null;
      setEntityOut(null);
      applyHighlight();
      return;
    }
    selEntityRef.current = { kind, id, x, y };
    applyHighlight();
    setEntityOut({ fields: kind === 'entity' ? entityDims(draft, id) : pointDims(draft, id), x, y });
    if (focus) {   // the fields render a moment later; try again while the focus is not in them yet (the first try can meet the shape's own live fields, which go away with the lift)
      for (const ms of [30, 250, 700]) setTimeout(() => {
        if (selEntityRef.current?.id !== id || document.activeElement?.closest?.('.sketch-fields')) return;
        const f = document.querySelector<HTMLInputElement>('.sketch-fields input'); f?.focus(); f?.select();
      }, ms);
    }
  };
  const selectEntity = (id: string | null, x: number, y: number, focus = false) => selectItem('entity', id, x, y, focus);
  /** The text entity picked in Select mode (its panel is open), else null. */
  const selectedText = (): string | null => {
    const sel = selEntityRef.current; const d = controller.sketchDraft();
    return sel?.kind === 'entity' && d && d.entities.some((e) => e.id === sel.id && isText(e)) ? sel.id : null;
  };
  const textEdit = (patch: TextPatch) => {
    const id = selectedText(); const d = controller.sketchDraft();
    if (!id || !d) return;
    const next = patchText(d, id, patch);
    if (next === d) return;
    void controller.applySketchDraft(next).then((r) => { setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null)); applyHighlight(); viewTick((n) => n + 1); });
  };
  textEditRef.current = textEdit;
  /** The equation curve picked in Select mode (its panel is open), else null. */
  const selectedEquation = (): string | null => {
    const sel = selEntityRef.current; const d = controller.sketchDraft();
    return sel?.kind === 'entity' && d && d.entities.some((e) => e.id === sel.id && isEquation(e)) ? sel.id : null;
  };
  /** Ask the kernel about the fields of curve `id` (once per id and fields); `apply` puts them in the sketch when they fit. */
  const checkEquation = (id: string, f: EquationFields, apply: boolean) => {
    const spec = equationSpec(f);
    const key = id + ' ' + JSON.stringify(spec);
    if (eqResultRef.current.key === key && !apply) return;
    eqResultRef.current = { key, r: null };
    void controller.fetchEquationCurve(spec).then((r) => {
      if (eqResultRef.current.key !== key) return;
      eqResultRef.current = { key, r };
      viewTick((n) => n + 1);
      const d = controller.sketchDraft();
      if (!apply || 'error' in r || !d || selectedEquation() !== id) return;
      void controller.applySketchDraft(patchEquation(d, id, f)).then((res) => { setSketchHint(res.ok || res.stale ? null : (res.hint ? t(res.hint) : null)); applyHighlight(); viewTick((n) => n + 1); });
    }).catch(() => {});
  };
  controller.onExtraChange = (key) => { app.viewport?.setBodyView(bodyViewNow()); if (key === MESH_KEY) refreshMeshes(); redraw((n) => n + 1); };
  controller.onLumps = () => { app.viewport?.setBodyView(bodyViewNow()); redraw((n) => n + 1); };
  controller.onTextOutlines = () => { applyHighlight(); viewTick((n) => n + 1); const id = selectedText(); const d = controller.sketchDraft(); const e = id && d ? d.entities.find((x) => x.id === id) : null; const note = e && d ? textNotes(textOutlineOf(d, e))[0] : null; if (note) setSketchHint(t(note.key, note.params ?? {})); };
  sketchSelectRef.current = (ev) => {
    if (sketchToolRef.current) return;
    const draft = controller.sketchDraft();
    if (!draft) return;
    setDimEdit(null);
    setHoverTip(null);
    if (textPickRef.current) {
      // the next click after "Pick centre" on the Text panel: a sketch point under it, else the plain position
      const pid = textPickRef.current; textPickRef.current = null;
      if (textPickKindRef.current === 'path') {
        // the next click after "Pick the curve": a line, arc, circle or spline (construction too), never the text itself
        const hitId = pickEntity({ ...draft, entities: draft.entities.filter((x) => isPathCurve(x)) }, { x: ev.u, y: ev.v }, ev.tol);
        const hitE = hitId ? draft.entities.find((x) => x.id === hitId) : null;
        if (hitE && isPathCurve(hitE)) void controller.applySketchDraft(patchText(draft, pid, { path: { id: hitE.id } })).then(() => { applyHighlight(); viewTick((n) => n + 1); });
        else viewTick((n) => n + 1);
        return;
      }
      const hit = snapAt(draft, { x: ev.u, y: ev.v }, { tolerance: ev.tol, midpoints: false, align: false });
      const next = patchText(draft, pid, { arc: { centre: hit?.pointId ? undefined : { x: ev.u, y: ev.v }, centreId: hit?.pointId } });
      void controller.applySketchDraft(next).then(() => { applyHighlight(); viewTick((n) => n + 1); });
      return;
    }
    const id = pickEntity(draft, { x: ev.u, y: ev.v }, ev.tol);
    if (ev.mods.ctrl || ev.mods.shift) {
      // add to / take from the selection; a single entity already picked joins it
      const cur = selectedEntityIds();
      const next = id ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : cur;
      setMultiSelection(next);
      return;
    }
    multiSelRef.current = [];
    selectEntity(id, ev.x, ev.y);
    viewTick((n) => n + 1);
  };
  /** The entities selected in Select mode: the several of a box or Ctrl click, else the one picked. */
  function selectedEntityIds(): string[] {
    const sel = selEntityRef.current;
    if (multiSelRef.current.length) return [...multiSelRef.current];
    return sel?.kind === 'entity' ? [sel.id] : [];
  }
  /** Replace the selection with these entities: one behaves like a click (size field), several are just highlighted. */
  function setMultiSelection(ids: string[]) {
    if (ids.length <= 1) { multiSelRef.current = []; selEntityRef.current = null; setEntityOut(null); if (ids[0]) selectEntity(ids[0], lastPosRef.current.x, lastPosRef.current.y); else applyHighlight(); viewTick((n) => n + 1); return; }
    selEntityRef.current = null;
    setEntityOut(null);
    multiSelRef.current = ids;
    applyHighlight();
    viewTick((n) => n + 1);
  }
  sketchBoxRef.current = (ev) => {
    if (ev.phase === 'move') { setBoxRect({ x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1, crossing: ev.crossing }); return; }
    setBoxRect(null);
    const draft = controller.sketchDraft();
    if (ev.phase !== 'end' || !draft) return;
    const hit = boxSelect(draft, { x0: ev.u0, y0: ev.v0, x1: ev.u1, y1: ev.v1 }, ev.crossing ? 'crossing' : 'window');
    const merged = ev.mods.shift || ev.mods.ctrl ? [...new Set([...selectedEntityIds(), ...hit])] : hit;
    setDimEdit(null); setHoverTip(null);
    setMultiSelection(merged);
  };
  sketchHoverRef.current = (ev) => {
    if (sketchToolRef.current) return;
    const draft = controller.sketchDraft();
    if (!draft) return;
    const at = { x: ev.u, y: ev.v };
    const pt = snapAt(draft, at, { tolerance: ev.tol, midpoints: false, align: false });
    const next = pt?.pointId ? { point: pt.pointId } : { entity: pickEntity(draft, at, ev.tol) ?? undefined };
    const cur = hoverRef.current;
    // say what is under the pointer and that clicking edits it
    const r2 = (v: number) => String(Math.round(v * 100) / 100);
    let tip: string | null = null;
    if (pt?.pointId) { const p = draft.points.find((q) => q.id === pt.pointId); if (p && !p.fixed) tip = t('app.sketch.tip.point', { x: r2(p.x), y: r2(p.y) }); }
    else if ((next as { entity?: string }).entity) {
      const f = entityDims(draft, (next as { entity: string }).entity)[0];
      if (f) tip = t(f.id === 'len' ? 'app.sketch.tip.length' : 'app.sketch.tip.radius', { value: r2(f.value) });
    }
    setHoverTip(tip ? { text: tip, x: ev.x + 14, y: ev.y + 16 } : null);
    const nowId = pt?.pointId ?? (next as { entity?: string }).entity ?? null;
    if (hoverFocusTimer.current) { clearTimeout(hoverFocusTimer.current); hoverFocusTimer.current = null; }
    if (nowId) setHoverFocus(nowId);
    else hoverFocusTimer.current = setTimeout(() => { hoverFocusTimer.current = null; setHoverFocus(null); if (!conTipOver.current) setConTip(null); }, 350);
    // the constraints on it, in a list that stays where it appeared until the pointer leaves it (so an item can be clicked)
    if (nowId && !conTipOver.current) setConTip((c) => (c?.target === nowId ? c : tooltipItems(draft, controller.sketchStatus(), nowId).length ? { target: nowId, x: ev.x + 14, y: ev.y + 16 } : null));
    if (cur.point === next.point && cur.entity === (next as { entity?: string }).entity) return;
    hoverRef.current = { ...next, constraint: cur.constraint };
    applyHighlight();
  };
  sketchDoubleRef.current = (ev) => {
    if (sketchToolRef.current) return;
    const draft = controller.sketchDraft();
    if (!draft) return;
    const at = { x: ev.u, y: ev.v };
    const pt = snapAt(draft, at, { tolerance: ev.tol, midpoints: false, align: false });
    if (pt?.pointId) { selectItem('point', pt.pointId, ev.x, ev.y, true); return; }
    const id = pickEntity(draft, at, ev.tol);
    if (id) selectEntity(id, ev.x, ev.y, true);
  };
  const applyEntityEdit = (next: import('@kit/sketch').SketchDraft | null) => {
    const sel = selEntityRef.current;
    if (!next || !sel) return;
    void controller.applySketchDraft(next).then((r) => {
      setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null));
      selectItem(sel.kind, sel.id, sel.x, sel.y);   // show the solved size
      viewTick((n) => n + 1);
    });
  };
  const entityFieldEvent = (id: string, value: number | null, commit: boolean) => {
    const sel = selEntityRef.current;
    const draft = controller.sketchDraft();
    if (!commit || value === null || !sel || !draft) return;
    if (sel.kind === 'point') applyEntityEdit(setPointDim(draft, sel.id, id === 'x' ? 'x' : 'y', value));
    else applyEntityEdit(setEntityDim(draft, sel.id, id === 'len' ? 'len' : id.startsWith('slot') ? (id as 'slotR' | 'slotA' | 'slotSweep' | 'slotW') : 'radius', value));
  };
  /** Edit a dimension's value in place (double-click on its label or its row in the panel). */
  const startDimEdit = (constraintId: string) => {
    const draft = controller.sketchDraft();
    const a = draft ? annotate(draft).find((x) => x.id === constraintId) : undefined;
    if (!a || a.value === undefined) return;
    const px = app.viewport?.sketchToScreen(a.at.x, a.at.y);
    setDimEdit({ id: constraintId, x: px?.x ?? 200, y: px?.y ?? 200, value: a.value, ...(a.expr ? { expr: a.expr } : {}) });
    setTimeout(() => { const f = document.querySelector<HTMLInputElement>('.sketch-fields.dimedit input'); f?.focus(); f?.select(); }, 30);
  };
  const dimEditEvent = (_id: string, value: number | null, commit: boolean, expr?: string) => {
    const draft = controller.sketchDraft();
    const edit = dimEdit;
    if (!commit || value === null || !draft || !edit) return;
    const next = setConstraintValue(draft, edit.id, value, expr);
    const dir = dimTabRef.current; dimTabRef.current = 0;
    setDimEdit(null);
    if (next) void controller.applySketchDraft(next).then((r) => { setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null)); viewTick((n) => n + 1); if (dir) tabToDim(edit.id, dir); });
  };
  /** Tab chain: open the box of the dimension after (before) this one. */
  const tabToDim = (from: string, dir: 1 | -1) => {
    const draft = controller.sketchDraft();
    const to = draft ? nextDim(dimTabOrder(annotate(draft)), from, dir) : null;
    if (to) startDimEdit(to);
  };
  const dimTabKey = (dir: 1 | -1) => {
    const from = dimEdit?.id;
    if (!from) return;
    dimTabRef.current = dir;
    // an empty or unusable value is not committed: the chain moves on without applying anything
    setTimeout(() => { if (dimTabRef.current) { dimTabRef.current = 0; tabToDim(from, dir); } }, 0);
  };
  /** The selected entity (Select mode) flips between normal and construction. */
  const toggleSelectedConstruction = () => {
    const ids = selectedEntityIds();
    const draft = controller.sketchDraft();
    if (!ids.length || !draft) return;
    void controller.applySketchDraft(setConstruction(draft, ids, ids.some((i) => !draft.entities.find((e) => e.id === i)?.construction))).then((r) => {
      setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null));
      viewTick((n) => n + 1);
    });
  };
  const hoverConstraint = (id: string | null) => {
    hoverRef.current = { ...hoverRef.current, constraint: id ?? undefined };
    setHotConstraint(id);
    applyHighlight();
  };
  /** A Sketch Report item was clicked: select what the constraint names (several highlight together); a constraint of points only is lit like a hovered row. */
  const selectConstraintTargets = (id: string) => {
    const draft = controller.sketchDraft();
    if (!draft) return;
    const tg = constraintTargets(draft, id);
    if (tg.entities.length) { hoverRef.current = { ...hoverRef.current, constraint: undefined }; setHotConstraint(null); setMultiSelection(tg.entities); }
    else hoverConstraint(id);
  };
  const deleteConstraint = (id: string) => {
    const draft = controller.sketchDraft();
    if (!draft) return;
    hoverRef.current = { ...hoverRef.current, constraint: undefined };
    setHotConstraint(null);
    void controller.applySketchDraft(id.startsWith('r') && refDimsOf(draft).some((r) => r.id === id) ? removeRefDim(draft, id) : removeConstraintById(draft, id)).then((r) => { setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null)); viewTick((n) => n + 1); applyHighlight(); });
  };
  /** Apply a changed draft and refresh what depends on the answer. */
  const applyDraft = (next: import('@kit/sketch').SketchDraft | null, then?: (r: Awaited<ReturnType<typeof controller.applySketchDraft>>) => void) => {
    if (!next) return;
    void controller.applySketchDraft(next).then((r) => {
      setSketchHint(r.ok || r.stale ? null : (r.hint ? t(r.hint) : null));
      viewTick((n) => n + 1);
      applyHighlight();
      then?.(r);
    });
  };
  /** After a swap: say so (a refused swap says nothing here: the hint on the status line says why, and the draft was left as it was). */
  function finishReplace(r: Awaited<ReturnType<typeof controller.applySketchDraft>>, name: string) {
    if (r.ok) store.notify(t('app.sketch.replace.done', { old: name }));
  }
  /** A constraint or dimension that clashes with one already there: find the earlier one whose removal lets the new one stand and
   *  offer to swap (a Replace button in the notice; Shift held while adding does it at once). */
  async function offerReplace(before: Set<string>, status: import('@ck/part-model').SketchSolverStatus | undefined, now: boolean) {
    const draft = controller.sketchDraft();
    if (!draft || !status) return;
    const bad = new Set([...status.conflicts, ...status.redundant]);
    const added = draft.constraints.find((c) => !before.has(c.id) && bad.has(c.id));
    if (!added) return;
    const ids = await replaceCandidates(draft, added.id, (d) => controller.probeSketch(d));
    const old = ids.length ? draft.constraints.find((c) => c.id === ids[0]) : undefined;
    if (!old) return;
    const name = t('app.sketch.constraint.' + old.type, undefined, old.type);
    const run = () => {
      if (controller.sketchDraft()?.id !== draft.id) return;   // the sketch was closed meanwhile
      applyDraft(withoutConstraint(draft, old.id), (r) => finishReplace(r, name));
    };
    if (now) run();
    else store.notify(t('app.sketch.replace.offer', { old: name }), 'info', { label: t('app.sketch.replace.action'), run });
  }
  /** A dimension the solver finds already fixed by others (or in conflict) is kept as a reference dimension instead of
   *  over-constraining the sketch. `before` is the ids of the constraints before the step that added it. */
  function settleDimensions(before: Set<string>, status: import('@ck/part-model').SketchSolverStatus | undefined): boolean {
    const draft = controller.sketchDraft();
    if (!draft || !status) return false;
    const bad = new Set([...status.conflicts, ...status.redundant]);
    const dims = draft.constraints.filter((c) => !before.has(c.id) && bad.has(c.id) && typeof c.value === 'number' && ['distance', 'hdist', 'vdist', 'pldist', 'radius', 'diameter', 'raddiff', 'arclength', 'angle'].includes(c.type));
    if (!dims.length) return false;
    let next: import('@kit/sketch').SketchDraft | null = draft;
    for (const c of dims) next = next ? makeDriven(next, c.id) : null;
    if (!next) return false;
    applyDraft(next, () => store.notify(t('app.sketch.madeReference')));
    return true;
  }
  /** Reference <-> driving for a dimension (constraint id `k..` or reference id `r..`). */
  const toggleDriven = (id: string, driven: boolean) => {
    const draft = controller.sketchDraft();
    if (!draft) return;
    const next = driven ? makeDriving(draft, id) : makeDriven(draft, id);
    if (!next) { setSketchHint(t('app.sketch.hint.constraint.conflict')); return; }
    hoverRef.current = { ...hoverRef.current, constraint: undefined };
    setHotConstraint(null);
    applyDraft(next);
  };
  /** The chip's own switch: radius <-> diameter in one click (the same change as the right-click menu's). */
  const flipDim = (id: string) => {
    const draft = controller.sketchDraft();
    const next = draft ? toggleRadiusDiameter(draft, id) : null;
    if (!next) return;
    hoverRef.current = { ...hoverRef.current, constraint: undefined };
    setHotConstraint(null);
    applyDraft(next);
  };
  /** Right-click menu of a dimension: radius <-> diameter, reference <-> driving, delete. */
  const runDimMenu = (action: string) => {
    const m = dimMenu;
    const draft = controller.sketchDraft();
    setDimMenu(null);
    if (!m || !draft) return;
    if (action === 'driven') { toggleDriven(m.id, m.driven); return; }
    if (action === 'reset') { applyDraft(resetMarkOffset(resetDimPlacement(draft, m.id), m.id)); return; }
    const next = action === 'flip' ? toggleRadiusDiameter(draft, m.id) : action === 'delete' ? removeDimension(draft, m.id) : null;
    if (!next) return;
    hoverRef.current = { ...hoverRef.current, constraint: undefined };
    setHotConstraint(null);
    applyDraft(next);
  };
  /** Dragging a dimension label: the level and side nearest the pointer (screen pixels over the viewport), previewed live. */
  const dragDim = (id: string, clientX: number, clientY: number) => {
    const draft = controller.sketchDraft();
    const host = document.getElementById('vp')?.getBoundingClientRect();
    if (!draft || !host || !app.viewport) return;
    const opts = { upp: app.viewport.sketchViewInfo()?.upp, squareRight: sketchPrefs.rightAngleSquare, coincident: true };
    const any = [...annotate(draft, opts), ...refAnnotations(draft, opts)].find((x) => x.id === id);
    if (!any) return;
    if (takesOffset(any)) {   // a glyph chip or a dimension with no drawn shape: a free offset from its automatic place (the chip sits 10 px below its point)
      const uv = app.viewport.sketchFromScreen(clientX - host.left, clientY - host.top - (any.kind === 'mark' ? 10 : 0));
      if (!uv) return;
      const off = { du: uv.u - any.at.x, dv: uv.v - any.at.y };
      markDragRef.current = { id, off };
      viewTick((n) => n + 1);
      return;
    }
    const a = any.kind === 'dimension' ? any : null;
    if (!a || a.value === undefined) return;
    const vp = app.viewport;
    const to = (u: number, v: number) => vp.sketchToScreen(u, v) ?? null;
    const place = placementFromPointer(draft, { type: a.type ?? '', refs: a.refs, value: a.value }, { x: clientX - host.left, y: clientY - host.top }, { to, squareRight: sketchPrefs.rightAngleSquare });
    const cur = dimDragRef.current;
    if (!place || (cur && cur.id === id && cur.place.level === place.level && cur.place.side === place.side)) return;
    dimDragRef.current = { id, place };
    viewTick((n) => n + 1);
  };
  /** The label is let go: one undo step stores the place (a drag that ended where it began stores nothing). */
  const dropDim = () => {
    const drag = dimDragRef.current;
    dimDragRef.current = null;
    const draft = controller.sketchDraft();
    const mk = markDragRef.current;
    markDragRef.current = null;
    if (mk && draft) { applyDraft(setMarkOffset(draft, mk.id, mk.off)); return; }
    if (drag && draft) {
      const was = placementsOf(draft)[drag.id];
      if (!was || was.level !== drag.place.level || was.side !== drag.place.side) { applyDraft(setDimPlacement(draft, drag.id, drag.place)); return; }
    }
    viewTick((n) => n + 1);
  };
  /** `name = value` in a value box: define the parameter (or give an existing one the new value) as one undo step. False when it was refused. */
  const defineParam = async (name: string, expr: string, unit?: string): Promise<boolean> => {
    const r = defineVariable(readVars(controller.document()), name, expr, unit);
    if (!r.ok) { setSketchHint(errorText(r.code, r.name)); return false; }
    const done = await controller.applyDocPatch({ variables: r.variables }, `parameter ${name}`);
    if (!done.ok) { setSketchHint(t('expr.error.badExpression', undefined, 'Not a valid expression')); return false; }
    setSketchHint(null);
    redraw((n) => n + 1);
    return true;
  };
  /** Ask the solver what is still free and what would pin it (Show freedom). */
  const analyseFreedom = async () => {
    const draft = controller.sketchDraft(), st = controller.sketchStatus();
    const seq = ++freeSeq.current;
    if (!draft || !st) { setFreeState(null); return; }
    const parts = await freeParts(draft, st, (d) => controller.probeSketch(d));
    if (seq !== freeSeq.current) return;
    const items = describeFree(draft, parts);
    setFreeState({ items, suggestions: suggestionsFor(draft, items) });
  };
  /** A suggestion chip: add the constraint; a dimension then opens its value box. */
  const runSuggestion = (sg: Suggestion) => {
    const draft = controller.sketchDraft();
    if (!draft) return;
    const r = applySuggestion(draft, sg);
    setFreeState((st) => (st ? withoutSuggestion(st, sg) : st));
    // the amber set shrinks to what is still free as soon as the constraint is in, not after the next edit
    applyDraft(r.draft, (res) => { if (res.ok && r.dimension) startDimEdit(r.id); void analyseFreedom(); });
  };
  /** Fully define: relations as drawn, then dimensions, until nothing can move. One undo step. */
  const fullyDefineNow = async () => {
    const draft = controller.sketchDraft();
    if (!draft || defining) return;
    setDefining(true);
    setSketchHint(t('app.sketch.defining'));
    try {
      const r = await fullyDefine(draft, (d) => controller.probeSketch(d));
      const added = r.relations + r.dimensions;
      if (added > 0) await controller.applySketchDraft(r.draft);
      const st = controller.sketchStatus();
      const msg = r.status?.conflicts.length ? t('app.sketch.fullyDefined.conflict')
        : r.fully && added === 0 ? t('app.sketch.fullyDefined.already')
        : r.fully ? t('app.sketch.fullyDefined.added', { what: addedSummary(r.relations, r.dimensions) })
        : added > 0 ? t('app.sketch.fullyDefined.partial', { what: addedSummary(r.relations, r.dimensions), dof: st?.dof ?? r.status?.dof ?? 0 })
        : t('app.sketch.fullyDefined.nothing');
      setSketchHint(null);
      store.notify(msg, r.fully || added > 0 ? 'info' : 'error');
      // could not finish: show what is still free, in amber, with ways to pin it
      if (!r.fully && !r.status?.conflicts.length) { setShowFree(true); await analyseFreedom(); }
    } finally { setDefining(false); viewTick((n) => n + 1); applyHighlight(); }
  };
  /** Model snaps of the open sketch: built once per sketch session and when the body, the plane or the picked extrusion changes, not per pointer move. */
  const modelSnapCache = useRef<{ edges: unknown; key: string; snaps: ModelSnaps } | null>(null);
  const modelSnapsNow = (): ModelSnaps => {
    const frame = controller.sketchFrame();
    const edges = controller.bodyEdges();
    if (!frame || !edges.length) return EMPTY_MODEL_SNAPS;
    const doc0 = controller.document();
    const ids = new Set<string>([...(editingId ? [editingId] : []), ...store.selection.value]);
    const spans: ExtrusionSpan[] = [];
    for (const f of (doc0?.features ?? []) as unknown as Array<Record<string, unknown>>) {
      if (f.type !== 'extrude' || !ids.has(String(f.id)) || typeof f.depth !== 'number') continue;
      const fr = controller.sketchFrameOf(String(f.sketch));
      if (!fr) continue;
      spans.push({ frame: fr, depth: f.depth, dir: (f.op === 'cut' || f.op === 'intersect' ? -1 : 1) * (f.flip ? -1 : 1) as 1 | -1, ...(f.end === 'mid' ? { mid: true } : {}) });
    }
    const key = JSON.stringify([frame, spans]);
    const c = modelSnapCache.current;
    if (c && c.edges === edges && c.key === key) return c.snaps;
    const snaps = buildModelSnaps(frame, edges.flatMap((e) => (e.pts && e.pts.length >= 2 ? [{ key: e.key, faces: e.faces, pts: e.pts }] : [])), { extrusions: spans });
    modelSnapCache.current = { edges, key, snaps };
    return snaps;
  };
  sketchPointerRef.current = (ev) => {
    const cal = calibRef.current;
    if (cal && (ev.type === 'click' || ev.type === 'move')) {   // Calibrate: the first point, then the second, then the real distance is asked for
      const p = { x: ev.u, y: ev.v };
      toolTolRef.current = ev.tol;
      if (ev.type === 'move') { if (cal.step === 'b') setCalib(cal, p); return; }
      if (cal.step === 'a') setCalib({ step: 'b', a: p });
      else if (cal.step === 'b' && Math.hypot(p.x - cal.a.x, p.y - cal.a.y) > ev.tol) setCalib({ step: 'dist', a: cal.a, b: p });
      return;
    }
    if (!sketchToolRef.current) return;
    if (ev.type === 'leave') {
      // the pointer may leave the canvas while a value is being typed into the fields: they stay
      if (document.activeElement?.closest?.('.sketch-fields')) return;
      // or onto the value boxes, to click a switch there: they stay while it is over them
      dropFieldsUnlessHovered(() => { app.viewport?.setSketchPreview([]); setToolOut(null); readout.snapAt.value = null; readout.snapName.value = null; });
      return;
    }
    if (ev.type === 'press') { touchRef.current = { state: toolStateRef.current, out: lastOutRef.current, dragged: false }; return; }
    if (ev.type === 'cancel') {   // a second finger or a cancelled touch: what the finger began is dropped
      const t0 = touchRef.current;
      touchRef.current = null; touchPlaceRef.current = null;
      if (t0) { toolStateRef.current = t0.state; lastOutRef.current = t0.out; app.viewport?.setSketchPreview([]); setToolOut(null); readout.snapAt.value = null; readout.snapName.value = null; }
      return;
    }
    lastPosRef.current = { x: ev.x, y: ev.y };
    lastPointerTypeRef.current = ev.pointerType ?? 'mouse';
    toolTolRef.current = ev.tol;
    const draft = controller.sketchDraft();
    if (!draft) return;
    const at = { x: ev.u, y: ev.v };
    let snap = ev.mods.alt || ev.mods.ctrl ? undefined : snapAt(draft, at, { tolerance: ev.tol, kinds: prefsRef.current.snapOn ? prefsRef.current.snaps : OBJECT_SNAPS_OFF, ...(prefsRef.current.snapOn ? { model: modelSnapsNow() } : {}), ...(lastOutRef.current?.from ?? lastOutRef.current?.anchor ? { from: (lastOutRef.current?.from ?? lastOutRef.current?.anchor)! } : {}), ...(prefsRef.current.gridSnap ? { grid: ev.grid, gridTol: gridCapture(ev.tol, ev.grid) } : {}) });
    // tools that pick a whole curve need the curve under the pointer, not only a midpoint snap
    snap = withPickedEntity(sketchToolRef.current, draft, at, ev.tol, snap) as typeof snap;
    if (ev.type === 'dragstart') {
      // the finger left the spot it went down on: that spot is the tool's first point, unless the tool already has one (then the click would finish the shape)
      const t0 = touchRef.current;
      if (!t0) return;
      t0.dragged = true;
      const click: ToolEvent = { type: 'click', at, snap, mods: ev.mods };
      if (runTool(click, true)?.draft === draft) runTool(click);
      return;
    }
    if (ev.type === 'click') {
      const t0 = touchRef.current;
      touchRef.current = null;
      if (t0?.dragged && sketchToolRef.current === 'circle') {
        touchPlaceRef.current = new Set(draft.entities.map((x) => x.id));
        // the radius field takes the focus once the solver has answered (later, outside this handler): iOS shows no keyboard for that, so the focus is parked on the hidden box in the click that follows the lift
        primeSketchKeyboard(document, window, false);   // a drag has no mousedown or click after it, so the focus made here stays
        armKeyboardPrime();      // a tap does (the browser's mousedown takes the focus off it again): focus once more in the click
      }
    }
    runTool({ type: ev.type, at, snap, mods: ev.mods });
    // Resting the pointer on the chain end flips the line tool between a line and a tangent arc; moving off re-arms it.
    const anchor = lastOutRef.current?.anchor;
    const d = dwellRef.current;
    if (prefsRef.current.arcSwitch === 'hover' && anchor && ev.type === 'move') {
      const near = Math.hypot(anchor.x - at.x, anchor.y - at.y) < ev.tol;
      if (near && !d.timer && !d.fired) {
        d.timer = setTimeout(() => {
          d.timer = null; d.fired = true;
          runTool({ type: 'key', key: lastOutRef.current?.mode === 'arc' ? 'l' : 'm' });
        }, 300);
      } else if (!near) {
        if (d.timer) { clearTimeout(d.timer); d.timer = null; }
        if (Math.hypot(anchor.x - at.x, anchor.y - at.y) > ev.tol * 2) d.fired = false;
      }
    }
  };
  // Keys while a sketch tool is active. A tool that is mid-shape (a rubber band or fields showing) gets Escape,
  // Enter and its own keys; an idle tool lets Escape leave the tool and letters pick tools; Enter is ignored while a tool is active (only with no tool does it confirm the sketch).
  sketchKeyRef.current = (e) => {
    if (!sketching) return false;
    if (e.key === 'Tab' || e.key === 'Escape' || e.key === 'Enter') seedBufRef.current = '';   // these end an entry: what was typed before them must not be extended by the next one
    if (calibRef.current && e.key === 'Escape') { e.preventDefault(); setCalib(null); return true; }
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'C' || e.key === 'c') && !sketchToolRef.current) { e.preventDefault(); toggleShowConstraints(); return true; }
    const sel = selEntityRef.current;
    if (!sketchToolRef.current && selConstraintRef.current && !sel && !multiSelRef.current.length) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const id = selConstraintRef.current; setSelConstraint(null); deleteConstraint(id); return true; }
      if (e.key === 'Escape') { e.preventDefault(); setSelConstraint(null); return true; }
      // Enter (or F2) on a selected dimension edits its value, as a double-click on it does
      if (e.key === 'Enter' || e.key === 'F2') {
        const d0 = controller.sketchDraft();
        const c = d0?.constraints.find((x) => x.id === selConstraintRef.current);
        if (c && typeof c.value === 'number') { e.preventDefault(); startDimEdit(c.id); return true; }
      }
    }
    if (!sketchToolRef.current && multiSelRef.current.length) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const draft = controller.sketchDraft();
        e.preventDefault();
        if (draft) { const next = multiSelRef.current.reduce(deleteEntity, draft); multiSelRef.current = []; void controller.applySketchDraft(next).then(() => { applyHighlight(); viewTick((n) => n + 1); }); }
        return true;
      }
      if (e.key === 'Escape') { e.preventDefault(); setMultiSelection([]); return true; }
    }
    if (!sketchToolRef.current && (e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
      const draft = controller.sketchDraft();
      if (draft) { e.preventDefault(); setMultiSelection(draft.entities.map((x) => x.id)); return true; }
    }
    if (sel && !sketchToolRef.current) {
      // a digit starts typing the selected item's size: focus its field, then the key lands in it (not the view keys)
      if (/^[0-9.\-]$/.test(e.key)) {
        const first = document.querySelector<HTMLInputElement>('.sketch-fields input');
        if (first) { first.focus(); first.select(); return true; }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const draft = controller.sketchDraft();
        e.preventDefault();
        if (draft) void controller.applySketchDraft(deleteEntity(draft, sel.id)).then(() => selectEntity(null, 0, 0));
        return true;
      }
      if (e.key === 'Escape') { e.preventDefault(); selectEntity(null, 0, 0); return true; }
    }
    const busy = !!lastOutRef.current && (lastOutRef.current.preview.length > 0 || lastOutRef.current.fields.length > 0);
    // Tab with the Line tool waiting for its first point, or the Point tool: type that point's X and Y (see the line and point tools)
    if (e.key === 'Tab' && !e.shiftKey && (sketchToolRef.current === 'line' || sketchToolRef.current === 'point') && !busy) { e.preventDefault(); runTool({ type: 'key', key: 'Tab' }); return true; }
    // Tab with value boxes showing moves into them (and from box to box); it never switches a tool's mode: the line's tangent arc is the A key
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && sketchToolRef.current && busy && lastOutRef.current?.fields.length) { e.preventDefault(); tabIntoFields(e.shiftKey); return true; }
    // a key the tool reads with nothing in progress (Bridge: 1 / 2 for the continuity), before it can open the coordinate box or pick another tool
    if (!busy && toolTakesKey(e.key, sketchToolRef.current, e)) { e.preventDefault(); runTool({ type: 'key', key: e.key }); return true; }
    // a tool waiting for its first point: a digit, a minus, @ or G opens the box to type it as x,y
    if (!busy && opensCoordBox(e.key, sketchToolRef.current, e)) { e.preventDefault(); setCoordBox((c) => ({ initial: coordBoxText(c ? c.initial : null, e.key) })); return true; }
    if (sketchToolRef.current && busy) {
      if (seedsField(e.key, sketchToolRef.current, lastOutRef.current?.fields[0]?.keys, e)) {
        // typing starts the first field. Not by focusing it here and hoping the key lands in it (the fields may be about to be re-rendered, and a second
        // fast key would select and overwrite the first): the characters typed before the field has focus are collected and put in it, replacing its text
        e.preventDefault();
        { const now = performance.now(); seedBufRef.current = nextSeed(seedBufRef.current, e.key, seedAtRef.current, now); seedAtRef.current = now; }
        // the box is on screen: it takes the text and the focus now, so a fast Tab and the keys after it find the focus where they expect it (an effect would run a render later)
        if (!seedFirstFieldNow(seedBufRef.current)) setFieldSeed((s0) => ({ n: s0.n + 1, text: seedBufRef.current }));
        return true;
      }
      e.preventDefault();
      runTool({ type: 'key', key: e.key });
      return true;
    }
    if (e.key === 'Escape' && sketchToolRef.current) { e.preventDefault(); selectTool(null); return true; }
    // Enter with a tool active and nothing in progress goes to the tool (which ignores it unless it has something to confirm); it must not fall through and finish the sketch
    if (e.key === 'Enter' && sketchToolRef.current) { e.preventDefault(); runTool({ type: 'key', key: 'Enter' }); return true; }
    const kb = getBindings();
    if (kb['sketch-look-normal'] && matchCombo(kb['sketch-look-normal'], e)) { e.preventDefault(); lookNormal(); return true; }   // Look normal
    const hit = sketchTools().find((x) => { const k = kb['sketch-tool-' + x.id]; return !!k && matchCombo(k, e); });
    if (hit) { e.preventDefault(); selectTool(hit.id); return true; }
    return false;
  };
  sketchUndoRef.current = () => {
    void controller.undoSketch().then((did) => {
      if (!did) return;
      // the tool's typed values (a locked radius, a half-placed shape) belong to the draft that was undone: start the tool over
      resetActiveTool();
      setSketchHint(null);
      viewTick((n) => n + 1);   // the solver's verdict (the DOF badge) changed with the draft
    });
  };
  sketchRedoRef.current = () => {
    void controller.redoSketch().then((did) => {
      if (!did) return;
      resetActiveTool();
      setSketchHint(null);
      viewTick((n) => n + 1);
    });
  };
  /** Everything the shell keeps for one sketch session (tool, picked entities, chips, readout, hole mode). A session starts from this
   *  and ends in it, so nothing of the last sketch can show in the next. */
  const resetSketchShell = () => {
    selectTool(null);
    selectEntity(null, 0, 0);
    setDimEdit(null); setDimMenu(null); hoverRef.current = {}; setHotConstraint(null);
    holeSketchRef.current = false; setHoleCorner(null);
    projectSelRef.current = [];
    setSketching(null); setSketchHint(null); multiSelRef.current = []; toolEntitiesRef.current = [];
    clearReadout();
  };
  const startNewSketch = (plane: PlaneId | { kind: 'face' | 'feature'; id: string }, after?: () => Promise<void>, planar?: boolean) => {
    // the Hole tool on a curved face: no sketch can lie on it, so the hole sits on the face and drills along its normal (the kernel's face hole)
    if (!planar && holeSketchRef.current && typeof plane === 'object' && plane.kind === 'face' && redefinePlaneRef.current === null) {
      const face = plane.id;
      setPlanePick(false); setRefSel(null); setRefHover(null);
      void controller.faceFacts(face).then((f) => {
        if (f && f.surface !== 'plane') { holeSketchRef.current = false; const clicked = app.viewport?.lastPickPoint() ?? null; void createFeature([{ op: 'add', feature: newHoleOnFace(face, { surface: f.surface, at: clicked ?? (f.surface === 'cylinder' ? null : f.at) }) }]); }   // where the face was clicked, else its middle
        else startNewSketch(plane, after, true);
      });
      return;
    }
    if (redefinePlaneRef.current !== null) { const sid = redefinePlaneRef.current; redefinePlaneRef.current = null; setPlanePick(false); setRefSel(null); setRefHover(null); void redefineSketchPlane(sid, planeRefOf(plane)); return; }
    if (typeof plane === 'string') lastSketchPlane.set(plane);   // the Sketch button falls back to this plane when nothing is selected
    setRefSel(null); setRefHover(null);   // the chosen plane's highlight must not tint the sketch
    setPlanePick(false);
    void (async () => {
      const wasHole = holeSketchRef.current;   // set by the Hole tool just before it asks for a sketch
      resetSketchShell(); holeSketchRef.current = wasHole;
      let view = await controller.beginNewSketch(plane);
      // A curved face (cylinder, sphere) has no flat sketch plane: sketch on a plane touching it at the clicked point.
      if (!view && typeof plane === 'object' && plane.kind === 'face') {
        const at = app.viewport?.lastPickPoint();
        if (at) {
          const before = controller.document()?.features.length ?? 0;
          const surf = (await controller.faceFacts(plane.id))?.surface;
          const analytic = surf === 'cylinder' || surf === 'sphere';   // the kernel has tangent planes for these only; any other curved face goes straight to a fixed plane
          if (analytic) await timed(() => controller.edit([{ op: 'add', feature: { type: 'plane', mode: 'tangent', face: plane.id, tangentTo: 'point', at, name: t('app.sketch.tangentPlane') } }]));
          const made = controller.document()?.features;
          const pl = made && made.length > before ? made[made.length - 1] : null;
          const bad = store.featureStatus.value.find((s) => s.id === pl?.id && !s.ok);
          if (pl && !bad) view = await controller.beginNewSketch({ kind: 'feature', id: pl.id });
          else if (pl) await timed(() => controller.edit([{ op: 'remove', id: pl.id }]));    // not a cylinder or sphere: undo the plane
          if (!view) {
            // a freeform face (SubD, B-spline): the kernel has no tangent plane for it, so the sketch gets a plane fixed in space at the clicked point, square to the face there
            const nrm = controller.faceNormalAt(plane.id, at);
            if (nrm) {
              const x0 = Math.abs(nrm[1]) > 0.99 ? [1, 0, 0] : [-nrm[2], 0, nrm[0]];   // Y x n, or X when n runs along Y
              const lx = Math.hypot(x0[0], x0[1], x0[2]) || 1, xd = x0.map((v) => v / lx);
              const yd = [nrm[1] * xd[2] - nrm[2] * xd[1], nrm[2] * xd[0] - nrm[0] * xd[2], nrm[0] * xd[1] - nrm[1] * xd[0]];
              const b2 = controller.document()?.features.length ?? 0;
              await timed(() => controller.edit([{ op: 'add', feature: { type: 'plane', mode: 'frame', origin: at, xDir: xd, yDir: yd, name: t('app.sketch.tangentPlane') } }]));
              const made2 = controller.document()?.features;
              const pl2 = made2 && made2.length > b2 ? made2[made2.length - 1] : null;
              if (pl2) { view = await controller.beginNewSketch({ kind: 'feature', id: pl2.id }); if (view) store.notify(t('app.sketch.fixedPlane'), 'info'); }
            }
          }
        }
      }
      if (!view) { store.notify(t(controller.hasImportedBody() ? 'app.sketch.failedImported' : 'app.sketch.failedCurved'), 'error'); return; }
      projectSelRef.current = [...store.selection.value];   // kept for the Project tool
      store.select([], false);   // the picked face's highlight would cover the sketch
      setSketching({ id: view.featureId, name: t('app.sketch.newName'), plane: typeof plane === 'string' ? planeName(plane) : plane.kind === 'feature' ? planeLabel(plane.id) : t('app.sketch.dialog.onFace') });
      enteredSketch(true);
      selectTool(holeSketchRef.current ? 'point' : 'line');
      if (holeSketchRef.current) {
        setSketchHint(t('app.hole.hint'));
        const o = typeof plane === 'object' && plane.kind === 'face' ? faceOutline(view.frame, controller.bodyEdges(), plane.id) : null;
        setHoleCorner(o ? { plate: plateFromOutline(o), rec: { ...DEFAULT_CORNER, matchFillet: !!o.radius } } : null);   // rounded corners: the holes start concentric with them
      }
      if (after) await after();
    })();
  };
  startSketchRef.current = (plane) => startNewSketch(plane);
  /** Redefine Sketch Plane: ask for the new plane in the view; the pick lands in `redefineSketchPlane`. */
  const startRedefinePlane = (sketchId: string) => { redefinePlaneRef.current = sketchId; beginPlanePick(); };
  const redefineSketchPlane = async (sketchId: string, plane: SketchPlaneRef) => {
    if (redefineSelf(sketchId, plane)) { store.notify(t('app.sketch.redefineSelf'), 'error'); return; }
    const open = controller.sketchDraft();
    if (open && open.id === sketchId) { await controller.applySketchDraft({ ...open, plane }); setSketching((sk) => (sk ? { ...sk, plane: plane.kind === 'std' ? planeName(plane.id as PlaneId) : plane.kind === 'feature' ? planeLabel(plane.id) : t('app.sketch.dialog.onFace') } : sk)); redraw((n) => n + 1); return; }   // the open sketch moves in its draft; Finish writes it
    const r = await timed(() => controller.edit(redefinePlaneOps(sketchId, plane), 'redefine sketch plane'));
    if (!r.ok) store.notify(t('app.sketch.redefineFailed'), 'error');
    redraw((n) => n + 1);
  };
  startOnFeatureRef.current = (id) => startNewSketch({ kind: 'feature', id });
  // Add an extrude (or cut) from the selected sketch, or the last sketch in the tree, and open it in the editor.
  // `cut` is only passed by the Cut commands (an explicit choice); `add` means "the default": nothing is remembered from the last extrude.
  const addExtrude = async (opArg: 'add' | 'cut', thin = false, sketchId?: string, regionIds?: string[] | null) => {
    const d = controller.document();
    if (!d) return;
    const target = sketchId ? { sketchId, regions: regionIds ?? null } : nextExtrudeTarget(d.features as never, selectedId);
    if (!target) { store.notify(d.features.some((f) => f.type === 'sketch') ? t('app.allSketchesUsed') : t('app.noSketch'), 'warn', undefined, { ttl: 6000 }); return; }   // a hint, stale as soon as the user acts: it goes by itself
    const dflt = defaultExtrudeOp({ explicitCut: opArg === 'cut', touchesBody: controller.sketchTouchesBody(target.sketchId), supportsNew: KERNEL_SUPPORTS_NEW_BODY && controller.hasSolid() });
    // a sketch that does not meet the body makes a new, named body; the first solid of a part just adds
    const mem = recallFor('extrude');   // read now: a repeat of the last feature carries its depth too
    const op: 'add' | 'cut' | 'newBody' = memoryOp(mem, opArg === 'cut', controller.hasSolid(), dflt === 'cut' ? 'cut' : dflt === 'new' ? 'newBody' : 'add');
    const bodyName = op === 'newBody' ? nextBodyName(usedBodyNames(d.features as unknown as Array<Record<string, unknown>>)) : null;
    // a cut of a projected outline with a loop inside it is a pocket: the inner loop, not the wall that coincides with the body
    const regions = target.regions ?? (op === 'cut' ? defaultCutRegions(d.features.find((f) => f.id === target.sketchId) as never) : null);
    const make = (flip: boolean) => applyExtrudeMemory({ type: 'extrude', op, ...(bodyName ? { body: bodyName } : {}), sketch: target.sketchId, end: 'blind', depth: 10, ...(thin ? { thin: { thickness: defaultThickness(d.features.find((f) => f.id === target.sketchId) as never), side: 'inside', ends: 'flat', cornerStyle: 'mitre' } } : {}), ...(regions ? { regions } : {}), ...(flip ? { flip: true } : {}) }, mem) as Record<string, unknown>;
    // a cut's direction is 'auto': the side the body lies on first, then the other, and the one that really touches the body is kept
    let flip = controller.extrudeFlip(target.sketchId, op === 'cut' ? 'cut' : 'add');
    if (op === 'cut' && typeof mem.flip === 'boolean') flip = mem.flip;   // the remembered direction is tried first; the probe below still checks it touches the body
    if (op === 'cut') {
      const pick = await autoCutFlip(flip, async (f) => {
        const r = await controller.preview([{ op: 'add', feature: make(f) as never }], 0);
        return { ok: r.ok, codes: (r.errors ?? []).map((e) => String((e as unknown as [string, { code?: string }])[1]?.code ?? '')) };
      });
      await controller.cancelPreview();
      flip = pick.flip;
    }
    await createFeature([{ op: 'add', feature: make(flip) as never }]);
  };
  // Add the feature the ops describe as one edit, clear the selection that fed it, and open the Editor on it.
  // features whose first try is kept as a draft in their editor when the kernel refuses it (the toast alone left nothing to fix)
  const DRAFTABLE = new Set(['projectCurve', 'loft', 'shell', 'extrude', 'revolve', 'fillet', 'chamfer', 'sweep', 'edgeFlange', 'hem', 'sheetCorner', 'surfaceOffset', 'moveFace', 'extend', 'blendSurface', 'rib', 'pipe', 'dome', 'boundarySurface']);
  const newFeatureRef = useRef<string | null>(null);   // the feature just made and not yet accepted: accepting a new boss offers to round its junction
  /** Offer, as a toast with a button, to fillet the edges where the boss `id` meets the older body (the fillet opens with them picked). */
  const offerJunction = (id: string) => {
    const f = controller.document()?.features.find((x) => x.id === id) as { type?: string; op?: string } | undefined;
    if (!addsMaterial(f) || !junctionFilletOps(controller.document(), id, controller.bodyEdges(), controller.bodyBox())) return;
    store.notify(t('junction.prompt'), 'info', { label: t('junction.fillet'), run: () => { const ops = junctionFilletOps(controller.document(), id, controller.bodyEdges(), controller.bodyBox()); if (ops) void createFeature(ops); } });
  };
  /** Thicken: find a wall that builds (the start, the kernel's limit, halves of it) and open the panel on it; none builds: the panel opens on a draft with the refusal, to be edited. */
  const createThicken = async (ops: EditOp[]) => {
    const picked = [...store.selection.value];
    store.select([]);
    const adds = ops.map((o) => (o as unknown as { feature: Record<string, unknown> }).feature);
    const at = (thickness: number, extra: object = {}): EditOp[] => adds.map((f) => ({ op: 'add', feature: { ...f, thickness, ...extra } }) as unknown as EditOp);
    const start = Number(adds[0].thickness);
    const found = await findThickness((v) => controller.tryOps(at(v)), start);
    const had = new Set((controller.document()?.features ?? []).map((f) => f.id));
    const made = () => (controller.document()?.features ?? []).filter((f) => !had.has(f.id)).map((f) => f.id);
    const r = found.value === null ? await controller.edit(at(start, { suppressed: true, draftNew: true })) : await controller.edit(at(found.value));
    redraw((n) => n + 1);
    const ids = made();
    if (!r.ok || !ids.length) { store.select(picked); return; }
    thickenMade.current = ids;
    newFeatureRef.current = ids[0];
    startEditing(ids[0]);
    if (found.value !== null) return;
    // show why it does not build: the preview of the drafts made real is the refusal, on the Thickness field
    const why = await controller.preview(thickenTryOps((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, thickenGroup(ids, ids[0]), {}, start), 0);
    setPreviewHint(why.ok ? null : (why.hint ?? null));
    if (!why.ok && why.diagnosis) setPreviewDiag({ d: why.diagnosis, fresh: [] });
  };
  const createFeature = async (ops: EditOp[]) => {
    if (ops.length === 1 && ops[0].op === 'add' && (ops[0].feature as { type?: string }).type === 'boundarySurface') {
      store.select([]);
      const op = await prepareBoundary((o) => controller.tryOps(o), ops[0]);
      ops = [op.op];
      if (op.draft) {   // slots still empty: the panel opens on a draft, with nothing to report
        const r = await controller.edit(ops), added = controller.document()?.features.at(-1);
        redraw((n) => n + 1);
        if (r.ok && added) { newFeatureRef.current = boundaryState.id = added.id; startEditing(added.id); }
        return;
      }
    }
    if (ops.length && ops.every((o) => o.op === 'add' && (o.feature as { type?: string }).type === 'thicken')) return createThicken(ops);
    const before = controller.document()?.features.length ?? 0;
    // the picked edges, faces or corners are consumed by the feature: clear them first so the rebuild does not report them as lost
    const picked = [...store.selection.value];
    store.select([]);
    // a refusal of a draftable feature's first try opens its editor with the problem icon: no toast on top of that
    const draft = draftOps(ops, DRAFTABLE), willDraft = !!draft;
    if (willDraft) controller.refusalToastQuiet = true;
    let r: Awaited<ReturnType<typeof controller.edit>>;
    try { app.quietRejection = willDraft; r = await controller.edit(ops); } finally { app.quietRejection = false; if (willDraft) controller.refusalToastQuiet = false; }
    redraw((n) => n + 1);
    if (!r.ok) {
      // a Loft refused on its first try still opens its editor, on the draft, with the problem shown inline (the editor's Cancel removes the draft)
      if (draft) {
        const rej = controller.rejection();
        const text = rej?.summary ?? (r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || '');
        const made = await controller.edit(draft);
        redraw((n) => n + 1);
        const added = (controller.document()?.features ?? []).find((x) => (x as { draftNew?: boolean }).draftNew) as unknown as Record<string, unknown> | undefined;
        if (made.ok && added) {
          startEditing(String(added.id));
          setPreviewHint(text || null);
          if (rej) setPreviewDiag({ d: rej.diagnosis, fresh: [] });   // the structured error stays in the editor (with its fixes) until the draft builds
          return;
        }
        if (text) store.notify(text, 'error');   // no draft editor to show it (the draft could not be made): the refusal still reaches the user
        rejections.value = [...rejections.value, { at: before, time: Date.now(), reason: '', hint: text || 'edit failed', ops }];   // and it is a rejected attempt after all
      }
      store.select(picked); return;
    }
    const now = controller.document();
    const added = now && now.features.length > before ? now.features[now.features.length - 1] : null;
    if (added && (added as { type?: string }).type === 'pipeCut') {
      const n = pipeCutNotice((r as { diff?: Parameters<typeof pipeCutNotice>[0] }).diff);
      if (n) store.notify(t(n === 'surface' ? 'app.pipeCut.surface' : 'app.pipeCut.nothing'), 'warn');
    }
    if (added && opensInEditSubd(added)) { setSelectedId(added.id); setLeftTab('Features'); return; }   // a new SubD solid goes straight to its cage and the Edit SubD card, not the property form
    if (added) { newFeatureRef.current = added.id; if (added.type === 'boundarySurface') boundaryState.id = added.id; startEditing(added.id); }
  };
  const fieldEvent = (id: string, value: number | null, commit: boolean, expr?: string) => {
    if (commit) {
      seedBufRef.current = '';
      // a typed variable or expression: the tools only know numbers, so the link is remembered here and put on the dimension the tool makes with that value (a plain number typed later unlinks it)
      if (value !== null && Number.isFinite(value)) { const k = String(Math.round(value * 1e6)); if (expr) typedExprRef.current.set(k, expr); else typedExprRef.current.delete(k); }
    }
    runTool({ type: 'field', id, value, commit });
  };
  const confirmSketch = async (): Promise<string | null> => {
    if (!sketching) return null;
    selectTool(null);
    selectEntity(null, 0, 0);
    setDimEdit(null); hoverRef.current = {}; setHotConstraint(null);
    const wasHole = holeSketchRef.current; holeSketchRef.current = false; setHoleCorner(null);
    projectSelRef.current = [];
    const sketchId = sketching.id;
    await timed(() => controller.commitSketch());
    setSketching(null); setSketchHint(null); multiSelRef.current = []; toolEntitiesRef.current = [];
    // a sketch you just made must not vanish because the layer was switched off earlier: turn it back on and say so
    if (!store.display.value.sketches) { store.setDisplay('sketches', true); store.notify(t('app.sketch.layerOn')); }
    const made = controller.document()?.features.find((f) => f.id === sketchId);
    if (wasHole && made && hasPointEntities(made as never)) void createFeature(holeOps(sketchId, controller.extrudeFlip(sketchId, 'cut')));
    else if (wasHole) store.notify(t('app.hole.hint'), 'error');
    redraw((n) => n + 1);
    return wasHole ? null : sketchId;
  };
  /** Finish the sketch (as the check does) and open the Extrude or Revolve card on it in one action. */
  const finishAnd = async (kind: 'extrude' | 'revolve') => {
    const id = await confirmSketch();
    if (!id) return;
    if (kind === 'extrude') { await addExtrude('add', false, id); return; }
    const sk = controller.document()?.features.find((f) => f.id === id);
    const ops = sk ? revolveOps(sk as never) : null;
    if (ops) await createFeature(ops); else store.notify(t('app.noAxis'), 'error');
  };
  /** `fromKey`: Escape reached the end of its steps. A sketch with geometry is never discarded by a key (the Cancel button discards it), so then it only says so. */
  // ---- reference images (underlays): drawn in Sketcher and 3D/ISO, draggable when unlocked, managed from the feature tree
  const { ulNow, writeUnderlays, changeUnderlay, setCalib, addUnderlay, underlayTile, calibrateApply, underlayActions } = useUnderlay({
    doc, sketching, sketchToolId, sketchToolRef, toolTolRef, calibRef, setCalibState, underlayOpen, setUnderlayOpen, underlayMoveRef, redraw,
  });
  const cancelAskedRef = useRef(0);
  const cancelSketch = async (fromKey = false) => {
    if (!sketching) return;
    if (fromKey === true && !escapeCancelsSketch(controller.sketchDraft())) { setSketchHint(t('app.sketch.escapeKeeps')); return; }
    selectTool(null);
    selectEntity(null, 0, 0);
    setDimEdit(null); hoverRef.current = {}; setHotConstraint(null); setSelConstraint(null); setShowFree(false); setFreeState(null); setConTip(null);
    const cancelled = sketching.id;
    await controller.cancelSketch();
    // a sketch that was never kept takes its picture with it
    { const all = underlaysOf(controller.document()); const kept = pruneUnderlays(all, new Set((controller.document()?.features ?? []).map((f) => f.id))); if (kept.length !== all.length && all.some((u) => u.sketch === cancelled)) controller.setDocExtra(UNDERLAY_KEY, kept.length ? kept : null); }
    setCalib(null); setUnderlayOpen(null);
    holeSketchRef.current = false; setHoleCorner(null);
    projectSelRef.current = [];
    setSketching(null); setSketchHint(null); multiSelRef.current = []; toolEntitiesRef.current = [];
    redraw((n) => n + 1);
  };
  sketchingRef.current = !!sketching;
  const selConstraintRef = useRef<string | null>(null);
  selConstraintRef.current = sketching ? selConstraint : null;
  // The controller's session ended under the shell (the sketch's feature was deleted, or undone away, or another part opened): drop the
  // shell's half too, so no points, chips, readout or tool outlive the sketch.
  useSketchSessionGone(!!sketching, () => !!controller.sketchDraft(), () => resetSketchShell());
  useEffect(() => { app.viewport?.setSketchGrid({ base: sketchPrefs.gridSpacing, visible: sketchPrefs.gridSnap }); }, [app.viewport, sketching?.id, sketchPrefs.gridSpacing, sketchPrefs.gridSnap]);
  useEffect(() => { if (!sketching) { clearReadout(); setReportOpen(false); } }, [!!sketching]);
  sketchConfirmRef.current = confirmSketch;
  sketchCancelRef.current = cancelSketch;
  // Dimensions and constraint symbols, projected onto the screen for this frame.
  const sketchDraftNow = sketching ? controller.sketchDraft() : null;
  // How defined each entity is: probed a moment after the sketch stops changing (blue under, dark fully, red over).
  const stForKey = sketching ? controller.sketchStatus() : null;
  const defKey = sketchDraftNow && stForKey
    ? `${stForKey.dof}|${stForKey.state}|${stForKey.conflicts.join(',')}|${sketchDraftNow.constraints.map((c) => c.id + (typeof c.value === 'number' ? '=' + c.value : '')).join(',')}|${sketchDraftNow.points.map((q) => q.id + ':' + q.x.toFixed(3) + ',' + q.y.toFixed(3)).join(';')}|${sketchDraftNow.entities.length}`
    : '';
  useEffect(() => {
    if (!defKey || !sketchPrefs.show.colours) { app.viewport?.setSketchDefinition(null); return; }
    let stale = false;
    const timer = setTimeout(async () => {
      const draft = controller.sketchDraft(), st = controller.sketchStatus();
      if (!draft || !st) return;
      const map = await definitionMap(draft, st, (d) => controller.probeSketch(d), { cancelled: () => stale });
      if (!stale) app.viewport?.setSketchDefinition(Object.fromEntries(map));
    }, 350);
    return () => { stale = true; clearTimeout(timer); };
  }, [defKey, sketchPrefs.show.colours]);
  // curves and points a conflicting constraint names turn red at once, with or without the definition colouring.
  // The conflict markers are constraint markers, so turning the relation glyphs off hides them too (B5).
  useEffect(() => {
    const d = controller.sketchDraft();
    app.viewport?.setSketchConflicts(d && stForKey && sketchPrefs.show.relations && store.display.value.relations ? conflictingGeometry(d, stForKey) : null);
  }, [defKey, app.viewport, sketchPrefs.show.relations, store.display.value.relations]);
  // Show freedom: analyse when asked and again after each edit while it is on; the free curves and points turn amber
  useEffect(() => {
    if (!sketching || !showFree || !defKey) { freeSeq.current++; return; }
    const timer = setTimeout(() => void analyseFreedom(), 350);
    return () => clearTimeout(timer);
  }, [defKey, showFree, !!sketching]);
  useEffect(() => {
    const items = showFree && freeState ? freeState.items : [];
    app.viewport?.setSketchFreedom(freedomHighlight(items));
  }, [app.viewport, showFree, freeState]);
  const show = sketchPrefs.show;
  const markMode = effectiveMarkMode(sketchPrefs.showConstraints, sketchPrefs.constraintMarkers, sketchDraftNow?.entities.length ?? 0);
  const annotItems = sketchDraftNow ? (() => {
    const to = (u: number, v: number) => app.viewport?.sketchToScreen(u, v) ?? null;
    const all0 = [...annotate(sketchDraftNow, { upp: app.viewport?.sketchViewInfo()?.upp, squareRight: sketchPrefs.rightAngleSquare, coincident: true }), ...(show.reference ? refAnnotations(sketchDraftNow, { upp: app.viewport?.sketchViewInfo()?.upp, squareRight: sketchPrefs.rightAngleSquare }) : [])]
      .filter((a) => a.driven ? show.reference : a.kind === 'dimension' ? show.dimensions : show.relations && store.display.value.relations);   // View > Show > Relations (the layer) and the sketch's own Show Relations both have to be on
    const offs = { ...markOffsetsOf(sketchDraftNow), ...(markDragRef.current ? { [markDragRef.current.id]: markDragRef.current.off } : {}) };
    const all = withMarkOffsets(all0, offs);
    const pinned = new Set(Object.keys(offs));
    const onPoint = (q: { x: number; y: number }) => sketchDraftNow.points.some((pt) => Math.abs(pt.x - q.x) < 1e-9 && Math.abs(pt.y - q.y) < 1e-9);
    // where each dimension goes: no label over another, over a segment it does not measure, or over the view's controls (see dimLayout.ts)
    const host = document.getElementById('vp')?.getBoundingClientRect();
    const keepOut = host ? [...document.querySelectorAll<HTMLElement>('#vp .display-menu, #vp .viewcube, #vp button:not(.annot-flip)')].map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.left - host.left - 4, y: r.top - host.top - 4, w: r.width + 8, h: r.height + 8 })) : [];
    const focus = new Set<string>([...store.selection.value, ...(selEntityRef.current ? [selEntityRef.current.id] : []), ...multiSelRef.current, ...(hoverRef.current.entity ? [hoverRef.current.entity] : [])]);
    // what the constraint chips follow: the above, the pointer's entity or point (a moment after it leaves) and the points of those
    const markFocus = expandFocus(sketchDraftNow, [...focus, ...(hoverFocus && !sketchToolRef.current ? [hoverFocus] : []), ...(hoverRef.current.point ? [hoverRef.current.point] : [])]);
    const axisLocks = rectangleAxisLocks(sketchDraftNow);
    const placed = new Map(layoutDimensions(sketchDraftNow, all, { to, viewport: { w: host?.width ?? 1200, h: host?.height ?? 800 }, keepOut, display: sketchPrefs.showConstraints === true ? 'all' : sketchPrefs.dimDisplay, squareRight: sketchPrefs.rightAngleSquare, placements: dimDragRef.current ? { ...placementsOf(sketchDraftNow), [dimDragRef.current.id]: dimDragRef.current.place } : undefined, focus, dimensionTool: sketchToolRef.current === 'dimension', measure: (txt) => labelBox(txt) }).map((p) => [p.id, p]));
    const bl = (id: string) => (stForKey?.conflicts.includes(id) ? { blame: 'conflict' as const } : stForKey?.redundant.includes(id) ? { blame: 'redundant' as const } : {});
    return separateMarks(visibleChips(all.flatMap((a): AnnotationItem[] => {
      const pd = placed.get(a.id);
      if (a.kind === 'dimension' && pd) {
        if (pd.hidden && !pd.peek) return [];
        const dim = pd.shape ? projectShape(pd.shape, to, { outside: pd.outside, text: pd.label }) : null;
        return [{ id: a.id, text: a.text, kind: a.kind, type: a.type, driven: !!a.driven, ...bl(a.id), ...(a.expr ? { fx: true } : {}), ...(dim ? { dim } : {}), x: pd.label.x, y: pd.label.y }];
      }
      const p = app.viewport?.sketchToScreen(a.at.x, a.at.y);
      return p ? [{ id: a.id, text: a.text, kind: a.kind, type: a.type, driven: !!a.driven, ...bl(a.id), ...(a.expr ? { fx: true } : {}), x: p.x + (onPoint(a.at) ? 9 : 0), y: p.y + (onPoint(a.at) ? 15 : 10), refs: a.refs, ...(axisLocks.has(a.id) ? { axisLock: true } : {}), ...(pinned.has(a.id) ? { pinned: true } : {}) }] : [];
    }), { mode: markMode, focus: markFocus, hot: hotConstraint, selected: selConstraint }));
  })() : [];
  const stNow = sketching ? controller.sketchStatus() : null;
  const blame = (id: string) => (stNow?.conflicts.includes(id) ? 'conflict' as const : stNow?.redundant.includes(id) ? 'redundant' as const : undefined);
  const conRows = sketchDraftNow ? [
    ...sketchDraftNow.constraints.map((c) => ({ id: c.id, type: c.type, refs: c.refs ?? [], ...(typeof c.value === 'number' ? { value: shownValue(sketchDraftNow, c) ?? c.value } : {}), ...(typeof c.expr === 'string' && c.expr ? { expr: c.expr } : {}), ...(blame(c.id) ? { blame: blame(c.id)! } : {}) })),
    ...refDimsOf(sketchDraftNow).map((r) => ({ id: r.id, type: r.type, refs: r.refs, driven: true })),
  ] : [];
  const rowName = (id: string) => {
    const c = sketchDraftNow?.constraints.find((x) => x.id === id);
    return c ? `${t('app.sketch.constraint.' + c.type, undefined, c.type)}${typeof c.value === 'number' ? ' ' + Math.round((sketchDraftNow ? shownValue(sketchDraftNow, c) ?? c.value : c.value) * 100) / 100 : ''} (${id})` : id;
  };
  const sketchFeat = sketching && doc ? (doc.features.find((f) => f.id === sketching.id) as unknown as { plane?: unknown } | undefined) : undefined;
  const sketchPlaneLabel = (() => {
    const pl = sketchFeat?.plane;
    if (isPlaneId(pl)) return planeName(pl);
    return pl && typeof pl === 'object' ? t('app.sketch.dialog.onFace') : '';
  })();
  /** Place writes the corner points into the open hole sketch (replacing earlier ones) and keeps the record on the sketch; one sketch undo step. */
  const placeCornerHolesInSketch = (rec: CornerRecord, points: HolePt[], plate: PlateInfo) => {
    const d = controller.sketchDraft();
    if (!d) return;
    const next = withCornerHoles(d, points);
    next.extras = { ...(d.extras ?? {}), cornerHoles: { ...rec, rect: plate.rect, radius: plate.radius } };
    setHoleCorner({ plate, rec });
    void controller.applySketchDraft(next).then((r) => { setSketchHint(r.ok || r.stale ? t('cornerHoles.placed', { n: points.length }) : (r.hint ? t(r.hint) : null)); viewTick((n) => n + 1); });
  };
  const toggleFree = () => { const on = !showFree; setShowFree(on); if (!on) setFreeState(null); };
  /** Show constraints (Shift+C): every glyph and dimension, or only those of what is hovered. Turning it on also turns the dimension and relation display on. */
  const toggleShowConstraints = () => {
    const on = effectiveMarkMode(prefsRef.current.showConstraints, prefsRef.current.constraintMarkers, controller.sketchDraft()?.entities.length ?? 0) !== 'always';
    updatePrefs(on ? { showConstraints: true, show: { ...prefsRef.current.show, dimensions: true, relations: true } } : { showConstraints: false });
  };

  return {
    addExtrude,
    addUnderlay,
    annotItems,
    applyDraft,
    applyMaterial,
    calibrateApply,
    cancelAskedRef,
    cancelSketch,
    changeUnderlay,
    checkEquation,
    closeMaterial,
    conRows,
    confirmSketch,
    createFeature,
    defineParam,
    deleteConstraint,
    dimEditEvent,
    dimTabKey,
    dragDim,
    dropDim,
    entityFieldEvent,
    fieldEvent,
    finishAnd,
    flipDim,
    fullyDefineNow,
    hoverConstraint,
    lookNormal,
    markMode,
    newFeatureRef,
    offerJunction,
    openMaterial,
    placeCornerHolesInSketch,
    placeTyped,
    resetActiveTool,
    runDimMenu,
    runSuggestion,
    runTool,
    selectConstraintTargets,
    selectEntity,
    selectTool,
    selectedEntityIds,
    selectedEquation,
    selectedText,
    setCalib,
    setMultiSelection,
    show,
    sketchDraftNow,
    sketchPlaneLabel,
    stNow,
    startDimEdit,
    startEditing,
    startNewSketch,
    startRedefinePlane,
    textEdit,
    toggleDriven,
    toggleFree,
    toggleSelectedConstruction,
    toggleShowConstraints,
    ulNow,
    underlayActions,
    underlayTile,
    writeUnderlays,
  };
}
