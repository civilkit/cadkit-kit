// The part wizards and their editors (propeller, impeller, knurl, screw, washer, spring, case, tray, fastener,
// bike, bearing, frame, 3D sketch, reference-mesh import and the plugin generator panel): their state, the mutual
// exclusion effects, the run/apply/cancel handlers and the editor elements. Extracted from main.tsx.
import { useState, useEffect, useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { PartDoc, SketchFeature, ExtrudeFeature, GenericFeature } from '@ck/part-model';
import type { MeshSolidUi } from './meshes/useMeshSolid';
import type { Diagnosis } from './errorSummary';
import type { PluginRegistry } from '@kit/plugin';
import type { PlaneId } from './planeNames';
import { EditOp } from '@ck/session';
import { effect } from '@preact/signals-core';
import { BODY } from '@kit/store';
import { CornerHolesPanel, plateFromOutline, type PlateInfo } from './CornerHolesPanel';
import { KnurlWizard } from './KnurlWizard';
import { ScrewWizard } from './ScrewWizard';
import { DEFAULT_SCREW, screwIssue, screwOps, type ScrewParams } from './screw';
import { WasherWizardHost } from './wizards/WasherWizardHost';
import { SpringWizard } from './SpringWizard';
import { CaseWizard } from './CaseWizard';
import { PluginPanel } from './PluginPanel';
import { pluginOps, PluginSel } from './pluginRun';
import { addCurvesToDraft, draftCurves, draftPicked, previewShapes } from './sketchPluginBridge';
import { checkParams, contextOf, defaultsOf, ReadResult, Values } from '@kit/plugin';
import { caseFor, caseIssue, caseOps, type CaseParams } from './case';
import { TrayWizard } from './TrayWizard';
import { DEFAULT_TRAY, trayIssue, trayOps, type TrayParams, trayOverlapHint } from './tray';
import { DEFAULT_SPRING, springIssue, springOps, type SpringParams } from './spring';
import { InsertWizard, NutWizard, StandoffWizard } from './FastenerWizards';
import { seatParams } from './heatSetSeat';
import { planNutPocket, nutPocketScript } from './nutPocket';
import { bodyNames, fastenerIssue, fastenerOps, openFastener as newFastener, type FastenerWizardState } from './fasteners';
import { DEFAULT_WASHER, type WasherParams } from './washer';
import { FastenHoleWizard } from './FastenHoleWizard';
import { TeardropChoice } from './TeardropDialog';
import { planTeardrop, teardropScript } from './teardrop';
import { wizardGroupName } from './wizardGroup';
import { applyTeardrop } from './teardropApply';
import { allHoles, HoleIndex, patternHoles, readFastenHole, type FastenHole } from './fastenHole';
import { fastenOps, type FastenTarget } from './fasten';
import { BearingWizard } from './BearingWizard';
import { BikeWizard } from './BikeWizard';
import { BikeFrameWizard } from './BikeFrameWizard';
import { bikeFrameIssue, bikeFrameOps, DEFAULT_BIKE_FRAME, type BikeFrameParams } from './bikeFrame';
import { FramePanel } from './frame/FramePanel';
import { rotatedEnd, skeletonJoints, skeletonSegments, toSketch2, type GeomJoint } from './frame/frameGeom';
import { adoptFrameLibraries } from './frame/frameUserLib';
import { Sketch3dPanel, Sketch3dResult } from './sketch3d/Sketch3dPanel';
import { draftOf as sk3dDraftOf, emptyDraft as sk3dEmpty, normalPlane as sk3dNormalPlane, sketch3dOps, Draft3, P3 as P3d } from './sketch3d/model';
import { MeshPanel } from './meshes/MeshPanel';
import { decode as decodeMesh, meshesOf, nearestOnMeshes, pickMeshes, worldBox, MESH_KEY, MeshRec } from './meshes/meshDoc';
import { DENSITY_MAX_AXIS, buildHalfShellCage, buildQuadBoxCage, chooseGridDivisions, shrinkwrapCage } from './subd/shrinkwrap';
import { symmetryPlaneRef } from './subd/sections';
import { buildMeshRecord, guessUnit, meshNoteLines, probeMesh, type MeshKind, type MeshProbe } from './meshes/meshImport';
import { planeThrough, type PlaneKind } from './meshes/meshEdit';
import type { StlUnit } from '@kit/io';
import { frameDrawing, refreshTables } from './frame/frameDrawing';
import { sanitizeDrawing } from './drawing/model';
import { DEFAULT_FRAME, ensureForDocument, ensureProfiles, frameProfileIds, regionLoaded, regionOfId, partMaterialFor, type FrameReport, jointFaces, jointOfFace, frameFeature, frameOps, freeId, paramsFromFeature, readFrames, skeletons, type FrameParams } from './frame/frameLib';
import { bikeIssue, bikeOps, DEFAULT_BIKE, type BikeParams } from './bikeGear';
import { bearingIssue, bearingOps, DEFAULT_BEARING, seatOnFace, type BearingParams } from './bearing';
import { knurlDependents, knurlOwner, knurlReplaceOps, paramsFromCosmetic, replaceCosmetic, type KnurlOwner } from './knurlEdit';
import { DEFAULT_KNURL, knurlCosmetic, knurlIssue, knurlOps, knurlTarget, readCosmeticKnurls, startParams, KnurlParams } from './knurl';
import { faceOutline, readCornerHoles, withCornerHoles, CornerRecord, Pt as HolePt } from './cornerHoles';
import { holeDiameter } from './holeData';
import { gearCommitOps, readGear, GearParams } from './gearData';
import { PropellerWizard } from './PropellerWizard';
import { MarineWizard } from './MarineWizard';
import { DEFAULT_MARINE, MarineError, marineErrors, marineOps, marineOthers, marinePlan, marineSpacings, MarineParams } from './marineData';
import { ImpellerWizard } from './ImpellerWizard';
import { DEFAULT_IMPELLER, ImpellerError, impellerErrors, impellerOps, impellerPlan, impellerStationsTried, ImpellerParams } from './impellerData';
import { DEFAULT_PROP, PropError, freePrefix, propErrors, propOps, propPlan, PropParams } from './propData';
import { readVars } from './variables';
import { cylinderOfFace, isHoleWall } from './threadData';
import { pluginDocContext, selectionItems } from './pluginDoc';
import { defaultPlace, previewOverlapKeys, rememberPlace, withPlaceAnchor } from './pluginPlace';
import { addPick, clearPicks, designChanged, docSketches, mergeViewPicks, pickHighlightKeys, pickPlan, profileItem, sketchItem, toggleViewPicks, type DesignRev } from './pluginPicks';
import { readout } from './sketchReadout';
import { t } from './i18n';
import { docUpAxis, loadNavPrefs } from './navPrefs';
import { sketchShapes, shapeAtPoint } from '@kit/sketch';
import { app, applyMeshes, base, bodyRowsFor, bodyViewNow, controller, hlNames, meshesShown, platform, pluginManager, refreshMeshes, shownBody, sketch3dHost, store, timed } from './appContext';

export interface WizardsDeps {
  autoPickRef: { current: boolean };
  doc: PartDoc | null;
  draft: Record<string, unknown>;
  editingFeature: Record<string, unknown> | null;
  editingId: string | null;
  groupIds: string[];
  meshSolid: MeshSolidUi;
  onPreviewResult: (r: { ok: boolean; hint?: string; diagnosis?: Diagnosis | null; stale?: boolean; }) => void;
  pluginPickRef: { current: ((names: string[], addOnly: boolean) => void) | null };
  pluginRegistry: PluginRegistry;
  previewHint: string | null;
  redraw: Dispatch<StateUpdater<number>>;
  revealLeft: () => void;
  selEntityRef: { current: { kind: "entity" | "point"; id: string; x: number; y: number; } | null };
  selectedEntityIds: () => string[];
  selectedFace: () => string | null;
  selectedId: string | null;
  selectedPlaneFeature: () => SketchFeature | ExtrudeFeature | GenericFeature | null;
  setDraft: Dispatch<StateUpdater<Record<string, unknown>>>;
  setDrawingOpen: Dispatch<StateUpdater<boolean>>;
  setEditingId: Dispatch<StateUpdater<string | null>>;
  setEditingMaterial: Dispatch<StateUpdater<boolean>>;
  setHubOpen: Dispatch<StateUpdater<boolean>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  setPicked: Dispatch<StateUpdater<{ path: string; value: unknown; once?: boolean; } | null>>;
  setPickingPath: Dispatch<StateUpdater<string | null>>;
  setPluginTick: Dispatch<StateUpdater<number>>;
  setPreviewHint: (h: string | null) => void;
  setSelectedId: Dispatch<StateUpdater<string | null>>;
  sketching: { id: string; name: string; plane?: string; } | null;
  startNewSketch: (plane: PlaneId | { kind: "face" | "feature"; id: string; }, after?: () => Promise<void>, planar?: boolean) => void;
  viewTick: Dispatch<StateUpdater<number>>;
}

export function useWizards(deps: WizardsDeps) {
  const { autoPickRef, doc, draft, editingFeature, editingId, groupIds, meshSolid, onPreviewResult, pluginPickRef, pluginRegistry, previewHint, redraw, revealLeft, selEntityRef, selectedEntityIds, selectedFace, selectedId, selectedPlaneFeature, setDraft, setDrawingOpen, setEditingId, setEditingMaterial, setHubOpen, setLeftTab, setPicked, setPickingPath, setPluginTick, setPreviewHint, setSelectedId, sketching, startNewSketch, viewTick } = deps;

  const [teardrop, setTeardrop] = useState<{ hole: FastenHole; others: FastenHole[] } | null>(null);   // Teardrop hole: the round hole the dialog is for
  // The Propeller wizard: a new propeller (roles null) or a built one being edited (its role map and the name of its hub sketch)
  const [propWiz, setPropWiz] = useState<{ params: PropParams; roles: Record<string, string> | null; hubId?: string; marine?: MarineParams } | null>(null);   // `marine` set: the marine family
  const [impWiz, setImpWiz] = useState<{ params: ImpellerParams; roles: Record<string, string> | null; hubId?: string } | null>(null);   // the turbo-impeller wizard (standalone)
  const [knurlWiz, setKnurlWiz] = useState<{ params: KnurlParams; reason: string | null; edit?: { owner: KnurlOwner } | { cosmeticIndex: number }; refusal?: string | null } | null>(null);   // the Knurl wizard: the cylinder read from the face selected when it opened
  useEffect(() => { if (!knurlWiz && app.knurlHidden !== null) { app.knurlHidden = null; app.viewport?.setBodyView(bodyViewNow()); } }, [knurlWiz]);   // the saved cosmetic knurl comes back when the wizard closes
  const [screwWiz, setScrewWiz] = useState<{ params: ScrewParams } | null>(null);   // the Screw wizard: a fastener over the screw() helper
  const [washerWiz, setWasherWiz] = useState<{ params: WasherParams } | null>(null);   // the Washer wizard: a flat or spring washer over the washer() helper
  const [springWiz, setSpringWiz] = useState<{ params: SpringParams } | null>(null);   // the Spring wizard: a compression spring over the spring() helper
  // the Plugins panel: sel is null while the list shows, else the chosen generator and its values (the form is generated from the plugin's parameter list)
  const [pluginWiz, setPluginWiz] = useState<{ sel: PluginSel | null } | null>(null);
  const [pluginBusy, setPluginBusy] = useState(false);
  const [pluginNote, setPluginNote] = useState<string | null>(null);
  const [pluginRead, setPluginRead] = useState<ReadResult | null>(null);   // what a read entry found (a cut list)
  const [pluginReadBusy, setPluginReadBusy] = useState(false);
  const [pluginPick, setPluginPick] = useState<string | null>(null);   // the selection field that takes the viewport's picks
  const pluginPickSeen = useRef<{ field: string; key: string } | null>(null);
  const [moveDlg, setMoveDlg] = useState<{ name: string; refs: Array<{ body: string }> } | null>(null);   // Move folder: every body the folder made, together
  const pluginSeq = useRef(0);
  const pluginTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [trayWiz, setTrayWiz] = useState<{ params: TrayParams } | null>(null);   // the Tray wizard: a tray or bin on a grid over the gridTray() helper
  const [caseWiz, setCaseWiz] = useState<{ params: CaseParams } | null>(null);   // the Case wizard: a closed box with a lipped lid over the caseBox() helper
  const [fastenWiz, setFastenWiz] = useState<{ pick: string; all: FastenHole[]; selected: FastenHole[]; pattern: FastenHole[]; ix: HoleIndex } | null>(null);   // Fasten this hole: a bolt (washers, nut) for the picked hole(s), see FastenHoleWizard.tsx
  const [fastenerWiz, setFastenerWiz] = useState<FastenerWizardState | null>(null);   // the Nut, Standoff and Heat-set insert wizards over the nut() / standoff() / heatSetInsert() helpers (one open at a time)
  const [bikeWiz, setBikeWiz] = useState<{ params: BikeParams } | { frame: BikeFrameParams } | null>(null);   // the Bicycle gears and chain wizard, or the Bicycle frame wizard (`frame`)
  const [bearingWiz, setBearingWiz] = useState<{ params: BearingParams } | null>(null);   // the Bearing wizard: a ball bearing over the bearing() helper
  const [frameWiz, setFrameWiz] = useState<{ params: FrameParams; editId: string | null } | null>(null);   // the Frame panel: a new frame, or the frame `editId` being edited
  const [frameJoint, setFrameJoint] = useState<string | null>(null);   // the joint picked in the viewport or the panel's list
  const [frameHover, setFrameHover] = useState<string | null>(null);
  const [frameReport, setFrameReport] = useState<FrameReport | null>(null);   // the kernel's report of the frame as drafted (joints, hardware placed)
  useEffect(() => { if (frameWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || bearingWiz || bikeWiz || editingId)) setFrameWiz(null); }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, bearingWiz, bikeWiz, editingId]);   // another editor took the panel
  const [sk3dWiz, setSk3dWiz] = useState<{ editId: string | null; draft: Draft3 } | null>(null);   // the 3D Sketch panel: a new sketch, or the sketch3d `editId` being edited
  useEffect(() => { if (sk3dWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || bearingWiz || bikeWiz || frameWiz || editingId)) setSk3dWiz(null); }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, bearingWiz, bikeWiz, frameWiz, editingId]);
  useEffect(() => { if (springWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) { void controller.cancelPreview(); setSpringWiz(null); } }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);   // another editor took the panel
  useEffect(() => { if (fastenerWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) { void controller.cancelPreview(); setFastenerWiz(null); } }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, springWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);   // another editor took the panel
  useEffect(() => { if (fastenWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) { void controller.cancelPreview(); setFastenWiz(null); } }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, springWiz, fastenerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);   // another editor took the panel
  useEffect(() => { if (caseWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) { void controller.cancelPreview(); setCaseWiz(null); } }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, springWiz, fastenWiz, fastenerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);   // another editor took the panel
  useEffect(() => { if (pluginWiz && (caseWiz || trayWiz || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) { pluginSeq.current++; app.pluginLook = null; app.pluginDocBase = null; setPluginPick(null); void controller.cancelPreview(); setPluginWiz(null); } }, [caseWiz, trayWiz, propWiz, impWiz, knurlWiz, screwWiz, washerWiz, springWiz, fastenWiz, fastenerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);   // another editor took the panel
  useEffect(() => { if (trayWiz && (caseWiz || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) { void controller.cancelPreview(); setTrayWiz(null); } }, [caseWiz, propWiz, impWiz, knurlWiz, screwWiz, washerWiz, springWiz, fastenWiz, fastenerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);   // another editor took the panel
  const [meshWiz, setMeshWiz] = useState<string | null>(null);   // the Mesh panel: the id of the reference mesh it is open on
  const [meshDlg, setMeshDlg] = useState<{ name: string; kind: MeshKind; bytes: Uint8Array; mtl?: string; buffers?: Record<string, Uint8Array>; probe: MeshProbe; unit: StlUnit } | null>(null);   // the reference mesh import dialog (STL, OBJ, GLB, 3MF)
  const [meshPick, setMeshPick] = useState<null | { stage: 'aim' } | { stage: 'plane'; pos: P3d; normal: P3d }>(null);   // starting a sketch by clicking the mesh surface
  useEffect(() => { if (meshWiz && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || editingId)) closeMeshPanel(); }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, editingId]);
  useEffect(() => { if (sk3dWiz && meshWiz) closeMeshPanel(); }, [sk3dWiz]);
  useEffect(() => { if (meshSolid.open && (propWiz || impWiz || knurlWiz || screwWiz || washerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || meshWiz || editingId)) meshSolid.close(); }, [propWiz, impWiz, knurlWiz, screwWiz, washerWiz, bearingWiz, bikeWiz, frameWiz, sk3dWiz, meshWiz, editingId]);
  const sk3dMounted = useRef(false);
  useEffect(() => {   // the sketch being edited is drawn by the panel: its committed curves leave the screen while the panel is open and come back after
    app.sk3dEditing = sk3dWiz?.editId ?? null;
    if (!sk3dMounted.current) { sk3dMounted.current = true; if (!sk3dWiz) return; }
    if (!app.viewport) return;
    app.viewport.setHoldView(true);
    try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); }
  }, [sk3dWiz?.editId ?? null, !!sk3dWiz]);
  // the faces of a group of threads: name, diameter and kind of each, for the group chip and the per-face fit line
  const groupFaces = groupIds.length > 1 ? groupIds.map((id) => {
    const face = String((doc?.features.find((f) => f.id === id) as unknown as { face?: string } | undefined)?.face ?? '');
    const cyl = cylinderOfFace(face, controller.bodyEdges());
    const entry = (controller.threadsNow() as Array<{ id?: string; internal?: boolean }>).find((x) => x.id === id);
    return { id, face, dia: cyl ? cyl.radius * 2 : null, internal: entry?.internal ?? (isHoleWall(face) ? true : cyl?.internal) };
  }) : null;
  // The Propeller wizard: every change previews the regenerated features (plain numbers, so a new propeller needs no variables yet); Create / Apply commits the
  // variables and the features as one document patch (one undo step; a changed section count or bore removes the old features first, a second step).
  const onPropDraft = (next: PropParams) => {
    if (!doc || propErrors(next).length) return;
    void controller.preview(propOps(doc as never, next, propWiz?.roles ?? undefined)).then(onPreviewResult);
  };
  // The marine family: the same live preview and commit, with one addition. The kernel sometimes cannot fuse a blade with the hub for one section spacing and builds it
  // for another (docs/propellers.md), so a failed preview retries with 7, 6, 4 and 3 degrees (marineSpacings); the spacing that built is the one kept (and said so).
  const buildMarine = async (next: MarineParams, delay: number): Promise<{ params: MarineParams; stale: boolean; last: Awaited<ReturnType<typeof controller.preview>> | null }> => {
    let last: Awaited<ReturnType<typeof controller.preview>> | null = null;
    for (const sp of marineSpacings(next.raySpacing)) {
      const cand = { ...next, raySpacing: sp };
      if (marineErrors(cand).length) continue;
      const r = await controller.preview(marineOps(doc as never, cand, propWiz?.roles ?? undefined), delay);
      if ((r as { stale?: boolean }).stale) return { params: next, stale: true, last: null };
      if (r.ok) return { params: cand, stale: false, last: r };
      last = r;
      delay = 0;
    }
    return { params: next, stale: false, last };
  };
  const onMarineDraft = (next: MarineParams) => {
    if (!doc || marineErrors(next).length) return;
    void buildMarine(next, 150).then((b) => {
      if (b.stale) return;
      if (b.last && b.params === next) { onPreviewResult(b.last); return; }
      setPreviewHint(b.params.raySpacing !== next.raySpacing ? t('marine.respaced', { from: String(next.raySpacing), to: String(b.params.raySpacing) }) : null);
    });
  };
  const onMarineCreate = async (next: MarineParams) => {
    if (!doc) return;
    const b = await buildMarine(next, 0);
    if (!b.last?.ok) { onPreviewResult(b.last ?? { ok: false }); return; }   // no spacing built it: the preview's own diagnosis is the answer
    let plan;
    try { plan = marinePlan(doc as never, b.params, propWiz?.roles ?? undefined); } catch (e) { setPreviewHint(e instanceof MarineError ? e.message : (e as Error).message); return; }
    await controller.cancelPreview();
    if (plan.before.length) {
      const r = await timed(() => controller.commit(plan.before, 'propeller'));
      if (!r.ok) { setPreviewHint(t('prop.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    }
    const r = await timed(() => controller.applyDocPatch(plan.patch as never, 'propeller'));
    if (!r.ok) { setPreviewHint(t('prop.failed', { reason: r.errors.map((e) => `${e.feature}: ${e.code}`).join('; ') })); return; }
    store.notify(t(propWiz?.roles ? 'prop.updated' : 'marine.created'));
    setPropWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  // The turbo-impeller wizard: the same live preview and commit as the marine family, with the station count as the retry knob (impellerStationsTried).
  const buildImpeller = async (next: ImpellerParams, delay: number): Promise<{ params: ImpellerParams; stale: boolean; last: Awaited<ReturnType<typeof controller.preview>> | null }> => {
    let last: Awaited<ReturnType<typeof controller.preview>> | null = null;
    for (const st of impellerStationsTried(next.stations)) {
      const cand = { ...next, stations: st };
      if (impellerErrors(cand).length) continue;
      const r = await controller.preview(impellerOps(doc as never, cand, impWiz?.roles ?? undefined), delay);
      if ((r as { stale?: boolean }).stale) return { params: next, stale: true, last: null };
      if (r.ok) return { params: cand, stale: false, last: r };
      last = r;
      delay = 0;
    }
    return { params: next, stale: false, last };
  };
  const onImpellerDraft = (next: ImpellerParams) => {
    if (!doc || impellerErrors(next).length) return;
    void buildImpeller(next, 150).then((b) => {
      if (b.stale) return;
      if (b.last && b.params === next) { onPreviewResult(b.last); return; }
      setPreviewHint(b.params.stations !== next.stations ? t('impeller.respaced', { from: String(next.stations), to: String(b.params.stations) }) : null);
    });
  };
  const onImpellerCreate = async (next: ImpellerParams) => {
    if (!doc) return;
    const b = await buildImpeller(next, 0);
    if (!b.last?.ok) { onPreviewResult(b.last ?? { ok: false }); return; }   // no station count built it: the preview's own diagnosis is the answer
    let plan;
    try { plan = impellerPlan(doc as never, b.params, impWiz?.roles ?? undefined); } catch (e) { setPreviewHint(e instanceof ImpellerError ? e.message : (e as Error).message); return; }
    await controller.cancelPreview();
    if (plan.before.length) {
      const r = await timed(() => controller.commit(plan.before, 'impeller'));
      if (!r.ok) { setPreviewHint(t('prop.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    }
    const r = await timed(() => controller.applyDocPatch(plan.patch as never, 'impeller'));
    if (!r.ok) { setPreviewHint(t('prop.failed', { reason: r.errors.map((e) => `${e.feature}: ${e.code}`).join('; ') })); return; }
    store.notify(t(impWiz?.roles ? 'impeller.updated' : 'impeller.created'));
    setImpWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onImpellerCancel = async () => {
    await controller.cancelPreview();
    setImpWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onPropCancel = async () => {
    await controller.cancelPreview();
    setPropWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onPropCreate = async (next: PropParams) => {
    if (!doc) return;
    let plan;
    try { plan = propPlan(doc as never, next, propWiz?.roles ?? undefined); } catch (e) { setPreviewHint(e instanceof PropError ? e.message : (e as Error).message); return; }
    await controller.cancelPreview();
    if (plan.before.length) {
      const r = await timed(() => controller.commit(plan.before, 'propeller'));
      if (!r.ok) { setPreviewHint(t('prop.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    }
    const r = await timed(() => controller.applyDocPatch(plan.patch as never, 'propeller'));
    if (!r.ok) { setPreviewHint(t('prop.failed', { reason: r.errors.map((e) => `${e.feature}: ${e.code}`).join('; ') })); return; }
    store.notify(t(propWiz?.roles ? 'prop.updated' : 'prop.created'));
    setPropWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const openPropeller = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setImpWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null);
    setPropWiz({ params: { ...DEFAULT_PROP, varPrefix: freePrefix(readVars(doc)) }, roles: null });
    setLeftTab('Editor');
  };
  const openImpeller = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null);
    setImpWiz({ params: { ...DEFAULT_IMPELLER }, roles: null });
    setLeftTab('Editor');
  };
  // The Knurl wizard: every change previews the grooves (the same cuts the Script tab's knurl() makes); Knurl commits them as ordinary features, one undo step.
  const onKnurlDraft = (next: KnurlParams) => {
    if (!doc || !next.target || knurlIssue(next)) return;
    if (next.cosmetic) {
      // instant: the shading is drawn from the record, nothing is built; a cut preview left from before is taken away
      app.knurlDraft = knurlCosmetic(next);
      void controller.cancelPreview().then(() => { setPreviewHint(null); app.viewport?.setBodyView(bodyViewNow()); });
      app.viewport?.setBodyView(bodyViewNow());
      return;
    }
    if (app.knurlDraft) { app.knurlDraft = null; app.viewport?.setBodyView(bodyViewNow()); }
    const owner = knurlWiz && knurlWiz.edit && 'owner' in knurlWiz.edit ? knurlWiz.edit.owner : null;
    void controller.preview(owner ? knurlReplaceOps(doc as never, next, owner) : knurlOps(doc as never, next), 400).then(onPreviewResult);
  };
  const onKnurlCancel = async () => {
    app.knurlDraft = null; app.knurlHidden = null;
    await controller.cancelPreview();
    app.viewport?.setBodyView(bodyViewNow());
    setKnurlWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onKnurlApply = async (next: KnurlParams) => {
    if (!doc) return;
    if (next.cosmetic) {
      // a record in the document (one undo step, no rebuild): the solid is not touched
      let rec;
      try { rec = knurlCosmetic(next); } catch (e) { setPreviewHint((e as Error).message); return; }
      const saved = readCosmeticKnurls((controller.document() as unknown as Record<string, unknown> | null)?.cosmeticKnurls);
      const at = knurlWiz?.edit && 'cosmeticIndex' in knurlWiz.edit ? knurlWiz.edit.cosmeticIndex : null;
      const list = at === null ? [...saved, rec] : replaceCosmetic(saved, at, rec);
      if (!list) { setPreviewHint(t('knurl.failed', { reason: 'the cosmetic knurl is gone' })); return; }
      app.knurlDraft = null; app.knurlHidden = null;
      await controller.cancelPreview();
      controller.setUndoableExtra('cosmeticKnurls', list);
      app.viewport?.setBodyView(bodyViewNow());
      store.notify(t(at === null ? 'knurl.createdCosmetic' : 'knurl.updated'));
      setKnurlWiz(null); setPreviewHint(null); setLeftTab('Features');
      redraw((n) => n + 1);
      return;
    }
    const owner = knurlWiz?.edit && 'owner' in knurlWiz.edit ? knurlWiz.edit.owner : null;
    if (owner) {   // the features it was made of may have changed since the wizard opened (an undo, another edit): look again
      const now = knurlOwner(doc.features as never, owner.ids[0]);
      const users = knurlDependents(doc.features as never, owner.ids);
      if (!now || users.length) { setPreviewHint(users.length ? t('knurl.refused', { ids: users.join(', ') }) : t('knurl.failed', { reason: 'the knurl is gone' })); return; }
    }
    let ops;
    try { ops = owner ? knurlReplaceOps(doc as never, next, owner) : knurlOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, 'knurl'));   // one batch: the old features out, the new ones in at the same place
    if (!r.ok) { setPreviewHint(t('knurl.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t(owner ? 'knurl.updated' : 'knurl.created'));
    setKnurlWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const openKnurl = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null); setBearingWiz(null); setBikeWiz(null);
    const face = selectedFace();
    const found = face ? knurlTarget(face, controller.bodyEdges() as never, controller.bodyFaces()) : { reason: 'notCylinder' as const };
    const target = 'target' in found ? found.target : null;
    setKnurlWiz({ params: target ? startParams(target) : { ...DEFAULT_KNURL, target, count: DEFAULT_KNURL.count, depth: DEFAULT_KNURL.depth }, reason: face && 'reason' in found ? found.reason : null });
    if (!target) { store.mode.value = 'face'; app.viewport?.setPickMode('face'); }   // no cylinder yet: the wizard waits for a click on a round face
    setLeftTab('Editor');
  };
  /** Reopen an existing knurl in the wizard on its own parameters (Update replaces it in place). `owner`: cut knurls; `cosmeticIndex`: a cosmetic record. */
  const openKnurlEdit = (edit: { owner: KnurlOwner } | { cosmeticIndex: number }) => {
    if (!doc) return;
    const recs = readCosmeticKnurls((controller.document() as unknown as Record<string, unknown> | null)?.cosmeticKnurls);
    const rec = 'cosmeticIndex' in edit ? recs[edit.cosmeticIndex] : null;
    if ('cosmeticIndex' in edit && !rec) return;
    const params = 'owner' in edit ? edit.owner.params : paramsFromCosmetic(rec!);
    const users = 'owner' in edit ? knurlDependents(doc.features as never, edit.owner.ids) : [];
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setScrewWiz(null); setWasherWiz(null);
    app.knurlHidden = 'cosmeticIndex' in edit ? edit.cosmeticIndex : null;
    setKnurlWiz({ params, reason: null, edit, refusal: users.length ? t('knurl.refused', { ids: users.join(', ') }) : null });
    if ('owner' in edit) setSelectedId(edit.owner.ids[0]);
    setLeftTab('Editor');
  };
  // The Screw wizard: every change previews the fastener (the same features the Script tab's screw() makes); Add screw commits them, one undo step.
  const onScrewDraft = (next: ScrewParams) => {
    if (!doc || screwIssue(next)) return;
    void controller.preview(screwOps(doc as never, next), next.thread ? 1500 : 400).then(onPreviewResult);
  };
  const onScrewCancel = async () => {
    await controller.cancelPreview();
    setScrewWiz(null); setWasherWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onScrewApply = async (next: ScrewParams) => {
    if (!doc) return;
    let ops;
    try { ops = screwOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, 'screw'));
    if (!r.ok) { setPreviewHint(t('screw.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t('screw.created'), 'success');
    setScrewWiz(null); setWasherWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const openScrew = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null);
    setScrewWiz({ params: { ...DEFAULT_SCREW } });
    setLeftTab('Editor');
  };
  const openWasher = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null);
    setWasherWiz({ params: { ...DEFAULT_WASHER } });
    setLeftTab("Editor");
  };
  // The Spring wizard: every change previews the spring (the same features the Script tab's spring() makes); Add spring commits them as one folder, one undo step.
  const onSpringDraft = (next: SpringParams) => {
    if (!doc || springIssue(next)) return;
    void controller.preview(springOps(doc as never, next), 600).then(onPreviewResult);
  };
  const onSpringCancel = async () => {
    await controller.cancelPreview();
    setSpringWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  const onSpringApply = async (next: SpringParams) => {
    if (!doc) return;
    let ops;
    try { ops = springOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, "spring"));
    if (!r.ok) { setPreviewHint(t("spring.failed", { reason: r.hints?.map((h) => h.hint).join("; ") || (r as { schemaError?: string }).schemaError || "edit failed" })); return; }
    store.notify(t("spring.created"), 'success');
    setSpringWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  // The Case wizard: every change previews the case (the same features the Script tab's caseBox() makes); Add case commits them as one folder, one undo step.
  const onCaseDraft = (next: CaseParams) => {
    if (!doc || caseIssue(next)) return;
    void controller.preview(caseOps(doc as never, next), 700).then(onPreviewResult);
  };
  const onCaseCancel = async () => {
    await controller.cancelPreview();
    setCaseWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  const onCaseApply = async (next: CaseParams) => {
    if (!doc) return;
    let ops;
    try { ops = caseOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, "case"));
    if (!r.ok) { setPreviewHint(t("case.failed", { reason: r.hints?.map((h) => h.hint).join("; ") || (r as { schemaError?: string }).schemaError || "edit failed" })); return; }
    store.notify(t("case.created"), 'success');
    setCaseWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  // The Plugins panel: pick a generator, the form comes from its parameter list; every valid change previews the result on the scratch build,
  // Add commits it as one folder and one undo step. The ops come from packages/plugin through pluginRun.ts (the same script path as the Script tab).
  /** A point on an edge, in the plugin's frame (Z up; a Y-up document is turned) and millimetres: an edge pick carries it, as SolidCraft's selection reference does
   *  (a plugin that takes edges, such as hole rims, reads it). The middle point of the edge's polyline lies on the edge. */
  const edgePointFor = (key: string): number[] | undefined => {
    const pts = app.lastBody?.edges?.find((e) => e.key === key)?.pts;
    const p = pts?.[Math.floor((pts?.length ?? 0) / 2)];
    if (!p || p.length < 3) return undefined;
    return (doc && docUpAxis(doc) ? docUpAxis(doc) : loadNavPrefs().upAxis) === 'y' ? [p[0], 0 - p[2], p[1]] : [p[0], p[1], p[2]];
  };
  /** What a plugin's `model.edges` and `model.threads` read: the edge polylines of the body on screen and the thread features of the open document. */
  const modelReadOpts = (): { edgePts: (key: string) => number[][] | undefined; threads: Array<Record<string, unknown>> } => ({
    edgePts: (key) => app.lastBody?.edges?.find((e) => e.key === key)?.pts,
    threads: ((doc as unknown as { features?: Array<Record<string, unknown>> } | null)?.features ?? []).filter((f) => f.type === 'thread' && !f.suppressed).map((f) => ({ id: f.id, face: f.face, standard: f.standard, size: f.size, length: f.length, hand: f.hand, modeled: f.modeled === true })),
  });
  const runPlugin = async (sel: PluginSel, preview = false, full = false) => {
    if (!doc) return null;
    const found = pluginRegistry.find(sel.pluginId, sel.generatorId);
    if (!found || !checkParams(found.decl.params, sel.values).ok) return null;
    // a sketch the user has open is offered to the plugin: it reads its curves and draws into it
    const draftNow = sketching ? controller.sketchDraft() : null;
    const openSketchIn = draftNow ? { name: String(draftNow.name ?? sketching?.name ?? 'Sketch'), curves: draftCurves(draftNow as never), picked: draftPicked(draftNow as never, [...selectedEntityIds(), ...(selEntityRef.current?.kind === 'point' ? [selEntityRef.current.id] : [])]) } : null;
    return pluginOps(pluginRegistry, doc as never, sel, scriptHostFor(async () => {}) as never, docUpAxis(doc) ?? loadNavPrefs().upAxis, withPlaceAnchor(sel.edit ? [] : found.decl.params, sel.values, pluginDocContext((app.pluginDocBase ?? { rows: bodyRowsFor(true), mesh: controller.bodyFaces() }).rows, (app.pluginDocBase ?? { rows: [], mesh: controller.bodyFaces() }).mesh, [...store.selection.value], (doc as unknown as { variables?: Array<{ name?: unknown; expr?: unknown }> }).variables ?? [], (doc as unknown as { pluginRuns?: Record<string, { meta?: Record<string, unknown> }> }).pluginRuns ?? {}, modelReadOpts())), { preview, full, ...(openSketchIn ? { openSketch: openSketchIn } : {}) });
  };
  const pluginPreview = (sel: PluginSel, delay = 400) => {
    if (pluginTimer.current) clearTimeout(pluginTimer.current);
    const n = ++pluginSeq.current;
    pluginTimer.current = setTimeout(async () => {
      // a read entry adds nothing, so there is nothing to preview
      if (pluginRegistry.find(sel.pluginId, sel.generatorId)?.decl.effect === 'read') { app.pluginLook = null; await controller.cancelPreview(); setPluginBusy(false); setPluginNote(null); return; }
      setPluginBusy(true); setPluginNote(null);
      const r = await runPlugin(sel, true);
      if (n !== pluginSeq.current) return;
      setPluginBusy(false);
      if (!r) { app.pluginLook = null; await controller.cancelPreview(); setPreviewHint(null); return; }
      if (!r.ok) { app.pluginLook = null; await controller.cancelPreview(); setPreviewHint(r.message === 'noScratch' ? t('plugin.noScratch') : r.message); return; }
      if (r.sketchAdds) { app.pluginLook = null; await controller.cancelPreview(); setPreviewHint(null); app.viewport?.setSketchPreview(previewShapes(r.sketchAdds)); setPluginNote(t('plugin.sketchLines', { count: r.sketchAdds.length })); return; }
      setPluginNote(r.previewSkipped?.length ? t('plugin.previewSkipped', { what: r.previewSkipped.join(', ') }) : null);
      // The run's colours (a Material choice) and body names are not features: they are drawn over the preview from here, so a change of material shows at once
      // and, when the geometry is the same as the preview already on screen, without building it again.
      const key = JSON.stringify(r.ops);
      const same = app.pluginLook?.ops === key;
      app.pluginLook = { ...(r.extras.appearance ? { appearance: r.extras.appearance as Record<string, unknown> } : {}), ...(r.extras.bodyNames ? { bodyNames: r.extras.bodyNames as Record<string, unknown> } : {}), ops: key, ...(same ? { overlap: app.pluginLook?.overlap } : {}) };
      if (same) { app.viewport?.setBodyView(bodyViewNow()); redraw((k) => k + 1); return; }
      let pr = await controller.preview(r.ops, 0);
      // the preview left slow detail out and still did not build: try once with everything in it (the same as Add would build)
      if (n === pluginSeq.current && !pr.ok && !(pr as { stale?: boolean }).stale && r.trimmedScript) {
        const f = await runPlugin(sel, true, true);
        if (n !== pluginSeq.current) return;
        if (f && f.ok) { setPluginNote(f.previewSkipped?.length ? t('plugin.previewSkipped', { what: f.previewSkipped.join(', ') }) : null); app.pluginLook = { ...(f.extras.appearance ? { appearance: f.extras.appearance as Record<string, unknown> } : {}), ...(f.extras.bodyNames ? { bodyNames: f.extras.bodyNames as Record<string, unknown> } : {}), ops: JSON.stringify(f.ops) }; pr = await controller.preview(f.ops, 0); }
      }
      if (n !== pluginSeq.current) return;
      onPreviewResult(pr);
      // new bodies that land on the document's (a second cabinet at the origin) are drawn see-through, and the panel says so
      if (pr.ok && app.pluginLook && !sel.edit) app.pluginLook.overlap = previewOverlapKeys(app.pluginDocBase, bodyRowsFor(false), controller.previewModel()?.data.mesh);
      app.viewport?.setBodyView(bodyViewNow()); redraw((k) => k + 1);
    }, delay);
  };
  const openPlugins = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null); setSpringWiz(null); setFastenerWiz(null); setFastenWiz(null); setTrayWiz(null); setCaseWiz(null);
    setPluginWiz({ sel: null });
    setLeftTab("Editor");
  };
  const onPluginPick = (pluginId: string, generatorId: string) => {
    const found = pluginRegistry.find(pluginId, generatorId);
    if (!found) return;
    const values = defaultsOf(found.decl.params);
    // the document as it is now, kept for the picks and for `selection.get` while previews come and go
    app.pluginDocBase = { rows: bodyRowsFor(true), mesh: controller.bodyFaces() };
    // the first selection field takes what is selected now, and then the picks made in the view; the others start empty
    const first = found.decl.params.find((d) => d.type === 'selection');
    if (first) {
      const cur = pluginDocContext(app.pluginDocBase.rows, app.pluginDocBase.mesh, [...store.selection.value], [], {}, { edges: true, edgePoint: edgePointFor }).selection;
      values[first.name] = selectionItems(cur, first);
      pluginPickSeen.current = { field: first.name, key: JSON.stringify([...store.selection.value]) };
      setPluginPick(first.name);
    } else setPluginPick(null);
    // with cabinets in the document, Place starts next to the row (a preview at the origin lands on them)
    const place = defaultPlace(`${pluginId}/${generatorId}`, found.decl.params, pluginDocContext(app.pluginDocBase.rows, app.pluginDocBase.mesh, [...store.selection.value]));
    if (place !== null) values.place = place;
    const sel = { pluginId, generatorId, values };
    setPluginWiz({ sel }); setPreviewHint(null);
    pluginPreview(sel, 0);
  };
  const onPluginChange = (values: Values) => {
    if (!pluginWiz?.sel) return;
    const sel = { ...pluginWiz.sel, values };
    if (values.place !== pluginWiz.sel.values.place) rememberPlace(`${sel.pluginId}/${sel.generatorId}`, values.place as string);
    setPluginWiz({ sel }); setPluginRead(null);
    pluginPreview(sel);
  };
  // Run (a read entry): the plugin reads the open document, as it was when the form opened, and gives back what it found; nothing is added or previewed.
  const onPluginRun = async () => {
    const sel = pluginWiz?.sel;
    if (!sel || !doc) return;
    const found = pluginRegistry.find(sel.pluginId, sel.generatorId);
    if (!found) return;
    const checked = checkParams(found.decl.params, sel.values);
    if (!checked.ok) return;
    setPluginReadBusy(true); setPreviewHint(null); setPluginRead(null);
    try {
      const base = app.pluginDocBase ?? { rows: bodyRowsFor(true), mesh: controller.bodyFaces() };
      const d = doc as unknown as { variables?: Array<{ name?: unknown; expr?: unknown }>; pluginRuns?: Record<string, { meta?: Record<string, unknown> }> };
      const up = docUpAxis(doc) ?? loadNavPrefs().upAxis;
      const dctx = pluginDocContext(base.rows, base.mesh, [...store.selection.value], d.variables ?? [], d.pluginRuns ?? {}, modelReadOpts());
      setPluginRead(await pluginManager.read(sel.pluginId, sel.generatorId, checked.values, contextOf([], { ...(up ? { up } : {}), doc: dctx })));
    } catch (e) { setPreviewHint(t('plugin.readFailed', { reason: (e as Error).message })); }
    finally { setPluginReadBusy(false); }
  };
  const onPluginBack = async () => {
    app.viewport?.setSketchPreview([]);
    pluginSeq.current++; if (pluginTimer.current) clearTimeout(pluginTimer.current);
    await controller.cancelPreview(); setPreviewHint(null); setPluginBusy(false); app.pluginLook = null; app.pluginDocBase = null; setPluginPick(null); setPluginRead(null);
    setPluginWiz({ sel: null });
  };
  const onPluginCancel = async () => {
    app.viewport?.setSketchPreview([]);
    pluginSeq.current++; if (pluginTimer.current) clearTimeout(pluginTimer.current);
    await controller.cancelPreview(); app.pluginLook = null; app.pluginDocBase = null; setPluginPick(null); setPluginRead(null);
    setPluginWiz(null); setPreviewHint(null); setPluginBusy(false); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  const onPluginApply = async () => {
    if (!pluginWiz?.sel) return;
    pluginSeq.current++; if (pluginTimer.current) clearTimeout(pluginTimer.current);
    const r = await runPlugin(pluginWiz.sel);
    if (!r || !r.ok) { const why = r ? (r.message === 'noScratch' ? t('plugin.noScratch') : r.message) : null; setPreviewHint(why); if (why) store.notify(why, 'error'); return; }   // the badge keeps the message, and the toast says the Add did not happen
    if (r.sketchAdds) {
      // the run drew into the open sketch: the curves join the draft (one sketch-undo step) and the form closes with the sketch still open
      const draft = controller.sketchDraft();
      if (!draft) { setPreviewHint(t('plugin.sketchGone')); return; }
      const res = await controller.applySketchDraft(addCurvesToDraft(draft as never, r.sketchAdds) as never);
      if (!res.ok && !res.stale) { setPreviewHint(t('plugin.failed', { reason: res.hint ?? 'sketch' })); return; }
      app.viewport?.setSketchPreview([]);
      await controller.cancelPreview(); app.pluginLook = null; app.pluginDocBase = null; setPluginPick(null);
      store.notify(t('plugin.sketchAdded', { count: r.sketchAdds.length }), 'success');
      setPluginWiz(null); setPreviewHint(null); setPluginBusy(false); setLeftTab("Features");
      viewTick((n) => n + 1); redraw((n) => n + 1);
      return;
    }
    await controller.cancelPreview(); app.pluginLook = null; app.pluginDocBase = null; setPluginPick(null);
    // a run that only colours or names bodies has no feature to add: its colours are an undo step of their own
    const featureless = r.ops.length === 0;
    const c = featureless ? { ok: true } as { ok: boolean; hints?: Array<{ hint: string }> } : await timed(() => controller.commit(r.ops, "plugin"));
    if (!c.ok) { const why = t('plugin.failed', { reason: c.hints?.map((h) => h.hint).join("; ") || (c as { schemaError?: string }).schemaError || "edit failed" }); setPreviewHint(why); store.notify(why, 'error'); return; }
    controller.setUndoableExtras(r.extras, featureless ? {} : { withLastEdit: true });   // colours, body names and the run's record: view state, undone and redone WITH the edit
    app.viewport?.setBodyView(bodyViewNow());
    store.notify(t('plugin.created', { name: r.group ?? r.title }), 'success');
    setPluginWiz(null); setPreviewHint(null); setPluginBusy(false); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  // While a selection field is the one picking, what is selected in the view (and the field takes) becomes its value; one selection never fills two fields.
  useEffect(() => {
    if (!pluginPick || !pluginWiz?.sel || !app.pluginDocBase) return;
    const key = JSON.stringify([...store.selection.value]);
    const seen = pluginPickSeen.current;
    if (!seen || seen.field !== pluginPick) { pluginPickSeen.current = { field: pluginPick, key }; return; }   // just switched on: keep what the field holds until the selection changes
    if (seen.key === key) return;
    pluginPickSeen.current = { field: pluginPick, key };
    const d = pluginRegistry.find(pluginWiz.sel.pluginId, pluginWiz.sel.generatorId)?.decl.params.find((x) => x.name === pluginPick);
    if (!d || !pickPlan(d.accept).view) return;
    const view = selectionItems(pluginDocContext(app.pluginDocBase.rows, app.pluginDocBase.mesh, [...store.selection.value], [], {}, { edges: true, edgePoint: edgePointFor }).selection, d);
    const cur = pluginWiz.sel.values[d.name];
    const items = mergeViewPicks(Array.isArray(cur) ? cur : [], view);
    if (JSON.stringify(items) !== JSON.stringify(cur ?? [])) onPluginChange({ ...pluginWiz.sel.values, [d.name]: items });
  }, [store.selection.value, pluginPick]);
  // The picking field's kinds (pluginPicks.ts): one kind of the view's sets the pick mode; a sketch chosen in the Features list joins a sketch field and is the
  // sketch whose closed regions a profile field picks by clicking them.
  const pluginPickDef = pluginPick && pluginWiz?.sel ? pluginRegistry.find(pluginWiz.sel.pluginId, pluginWiz.sel.generatorId)?.decl.params.find((x) => x.name === pluginPick) ?? null : null;
  const pluginPlan = pickPlan(pluginPickDef?.accept);
  // Direct 3D viewport mouse picking: clicking a body/face/edge toggles it directly in the active selection field without needing Shift; empty space changes nothing.
  pluginPickRef.current = pluginPickDef && pluginWiz?.sel && app.pluginDocBase && pluginPlan.view ? (names, addOnly) => {
    const sel = pluginDocContext(app.pluginDocBase!.rows, app.pluginDocBase!.mesh, names, [], {}, { edges: true, edgePoint: edgePointFor }).selection;
    const picked = selectionItems(sel, pluginPickDef);
    if (!picked.length) return;
    const cur = pluginWiz.sel!.values[pluginPickDef.name];
    const items = toggleViewPicks(pluginPickDef, Array.isArray(cur) ? cur : [], picked, addOnly);
    if (JSON.stringify(items) !== JSON.stringify(cur ?? [])) {
      onPluginChange({ ...pluginWiz.sel!.values, [pluginPickDef.name]: items });
    }
  } : null;
  useEffect(() => {
    const m = pluginPlan.mode;
    if (!m) return;
    const prevMode = store.mode.value;
    if (store.mode.value !== m) { store.mode.value = m; app.viewport?.setPickMode(m); }
    app.viewport?.setAutoPick(false);
    return () => {
      app.viewport?.setAutoPick(autoPickRef.current);
      if (store.mode.value !== prevMode) { store.mode.value = prevMode; app.viewport?.setPickMode(prevMode); }
    };
  }, [pluginPick, pluginPlan.mode]);
  // Highlight the currently picked bodies/faces/edges of the active plugin selection field in the 3D viewport.
  const pluginPickVal = pluginPickDef && pluginWiz?.sel ? pluginWiz.sel.values[pluginPickDef.name] : undefined;
  useEffect(() => {
    if (!pluginPickDef || !app.pluginDocBase || !pluginPlan.view) return;
    const keys = pickHighlightKeys(Array.isArray(pluginPickVal) ? pluginPickVal : [], app.pluginDocBase.rows);
    app.viewport?.setHighlight([...new Set([...hlNames(), ...keys])]);
    return () => { app.viewport?.setHighlight(hlNames()); };
  }, [pluginPick, pluginPickVal]);
  const pluginSketchOf = (id: string | null) => { const f = id ? doc?.features.find((x) => x.id === id) : null; return f && f.type === 'sketch' ? { id: f.id, name: (f as { name?: string }).name ?? f.id, f } : null; };
  useEffect(() => {
    const sk = pluginSketchOf(selectedId);
    if (!sk || !pluginPickDef || !pluginWiz?.sel || !pluginPickDef.accept?.includes('sketch')) return;
    const cur = pluginWiz.sel.values[pluginPickDef.name];
    const picks = Array.isArray(cur) ? cur : [];
    if (!picks.some((x) => typeof x === 'object' && x.type === 'sketch' && x.id === sk.id)) onPluginChange({ ...pluginWiz.sel.values, [pluginPickDef.name]: addPick(pluginPickDef, picks, sketchItem(sk)) });
  }, [selectedId, pluginPick]);
  // a profile field: the regions of the sketch chosen in the Features list (else of the last region picked) are clicked in the view
  const pluginRegionSketch = pluginPlan.regions && pluginPickDef && pluginWiz?.sel ? (pluginSketchOf(selectedId) ?? (() => { const cur = pluginWiz.sel.values[pluginPickDef.name]; const last = Array.isArray(cur) ? [...cur].reverse().find((x) => typeof x === 'object' && x.type === 'profile') : undefined; return pluginSketchOf(last && typeof last === 'object' ? String(last.sketch) : null); })()) : null;
  const pluginRegionRef = useRef<{ move(u: number, v: number | null): void; tap(u: number, v: number): boolean } | null>(null);
  pluginRegionRef.current = {
    move: (u, v) => { const sk = pluginRegionSketch; const sh = sk && v !== null ? shapeAtPoint(sk.f as never, sketchShapes(sk.f as never), u, v) : null; app.viewport?.highlightSketchEntities(sh && sk ? sk.id : null, sh?.entityIds ?? []); },
    tap: (u, v) => {
      const sk = pluginRegionSketch, d = pluginPickDef;
      if (!sk || !d || !pluginWiz?.sel) return false;
      const shapes = sketchShapes(sk.f as never).filter((x) => !x.reference), sh = shapeAtPoint(sk.f as never, shapes, u, v);
      if (!sh) return false;
      const cur = pluginWiz.sel.values[d.name];
      onPluginChange({ ...pluginWiz.sel.values, [d.name]: addPick(d, Array.isArray(cur) ? cur : [], profileItem(sk, sh.id, shapes.indexOf(sh))) });
      return true;
    },
  };
  const pluginRegionFrame = pluginRegionSketch ? controller.sketchFrameOf(pluginRegionSketch.id) : null;
  useEffect(() => {
    if (!pluginRegionFrame) return;
    app.viewport?.setRegionPicker({ frame: pluginRegionFrame as never, move: (u, v) => pluginRegionRef.current?.move(u, v), tap: (u, v) => pluginRegionRef.current?.tap(u, v) ?? false });
    return () => { app.viewport?.setRegionPicker(null); app.viewport?.highlightSketchEntities(null, []); };
  }, [app.viewport, pluginRegionSketch?.id, !!pluginRegionFrame]);
  // Any change to the design while the form is open (an edit, undo, redo, the rollback marker, another document): every pick is cleared and the
  // document is taken again, so a pick of the design as it was never reaches the plugin.
  const pluginRev = useRef<DesignRev | null>(null);
  const designNow: DesignRev = { features: doc?.features ?? null, rollback: controller.rollbackCount() };
  useEffect(() => {
    const was = pluginRev.current;
    pluginRev.current = designNow;
    if (!pluginWiz?.sel || !was || !designChanged(was, designNow)) return;
    const found = pluginRegistry.find(pluginWiz.sel.pluginId, pluginWiz.sel.generatorId);
    if (!found) return;
    pluginSeq.current++; if (pluginTimer.current) clearTimeout(pluginTimer.current);
    app.pluginLook = null;
    const cleared = clearPicks(found.decl.params, pluginWiz.sel.values);
    void controller.cancelPreview().then(() => {
      app.pluginDocBase = { rows: bodyRowsFor(true), mesh: controller.bodyFaces() };
      pluginPickSeen.current = pluginPick ? { field: pluginPick, key: JSON.stringify([...store.selection.value]) } : null;
      if (cleared) store.notify(t('plugin.picksCleared'), 'info');
      onPluginChange(cleared ?? pluginWiz.sel!.values);
    });
  }, [designNow.features, designNow.rollback]);
  // The Tray wizard: every change previews the tray (the same features the Script tab's gridTray() makes); Add tray commits them as one folder, one undo step.
  const onTrayDraft = (next: TrayParams) => {
    if (!doc || trayIssue(next)) return;
    void controller.preview(trayOps(doc as never, next), 700).then((r) => { const h = trayOverlapHint(r as never, next); onPreviewResult(h ? { ...r, hint: h } : r); });
  };
  const onTrayCancel = async () => {
    await controller.cancelPreview();
    setTrayWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  const onTrayApply = async (next: TrayParams) => {
    if (!doc) return;
    let ops;
    try { ops = trayOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, "tray"));
    if (!r.ok) { setPreviewHint(trayOverlapHint(r as never, next) ?? t("tray.failed", { reason: r.hints?.map((h) => h.hint).join("; ") || (r as { schemaError?: string }).schemaError || "edit failed" })); return; }
    store.notify(t("tray.created"), 'success');
    setTrayWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  // The fastener wizards (Nut, Standoff, Heat-set insert): every change previews the part (the same features the Script tab's helper makes); Add commits them as one folder, one undo step.
  const onFastenerDraft = (next: FastenerWizardState) => {
    if (!doc || fastenerIssue(next)) return;
    void controller.preview(fastenerOps(doc as never, next), next.kind === 'insert' ? 400 : 600).then(onPreviewResult);
  };
  const onFastenerCancel = async () => {
    await controller.cancelPreview();
    setFastenerWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  const onFastenerApply = async (next: FastenerWizardState) => {
    if (!doc) return;
    let ops;
    try { ops = fastenerOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, next.kind === 'insert' ? 'heat-set insert' : next.kind));
    if (!r.ok) { const reason = r.hints?.map((h) => h.hint).join("; ") || (r as { schemaError?: string }).schemaError || "edit failed"; setPreviewHint(next.kind === 'nut' ? t('nut.failed', { reason }) : next.kind === 'standoff' ? t('standoff.failed', { reason }) : t('insert.failed', { reason })); return; }
    store.notify(next.kind === 'nut' ? t('nut.created') : next.kind === 'standoff' ? t('standoff.created') : t('insert.created'));
    setFastenerWiz(null); setPreviewHint(null); setLeftTab("Features");
    redraw((n) => n + 1);
  };
  // Fasten this hole: the holes read off the part (cached per shown geometry), the selection and the tree rows that name holes, and the panel's draft / commit.
  const holeScan = useRef<{ edges: unknown; ix: HoleIndex; all: FastenHole[] | null } | null>(null);
  /** The index of the shown geometry (cached until it changes); `all()` reads every hole of the part, once, when the dialog needs it. */
  const holeScanNow = (): { ix: HoleIndex; all(): FastenHole[] } | null => {
    const mesh = controller.bodyFaces(), edges = controller.bodyEdges();
    if (!mesh || !edges.length) return null;
    if (holeScan.current?.edges !== edges) holeScan.current = { edges, ix: new HoleIndex(edges as never, mesh), all: null };
    const c = holeScan.current;
    return { ix: c.ix, all: () => (c.all ??= allHoles(c.ix)) };
  };
  /** The selected faces that are hole walls, as the faces to read. */
  const fastenable = (): string[] => {
    const sel = store.selection.value;
    if (store.mode.value !== 'face' || !sel.length || sel.includes(BODY)) return [];
    const sc = holeScanNow();
    return sc ? sel.filter((f) => readFastenHole(f, sc.ix).ok) : [];
  };
  /** The faces of the holes a tree row stands for: a Hole feature, or a pattern of holes (its copies and its seeds). */
  const holeFacesOfFeature = (id: string): string[] => {
    const sc = holeScanNow();
    const feats = (doc?.features ?? []) as unknown as Array<{ id: string; type: string; seeds?: string[] }>;
    const f = feats.find((x) => x.id === id);
    if (!sc || !f) return [];
    const seedsOf = (x: { id: string; type: string; seeds?: string[] }): string[] => (x.type === 'hole' ? [x.id] : (x.seeds ?? []).flatMap((sid) => { const y = feats.find((z) => z.id === sid); return y ? seedsOf(y) : []; }));
    const holes = seedsOf(f);
    return sc.all().filter((h) => holes.some((hid) => h.face.startsWith(`${hid}.`))).map((h) => h.face);
  };
  const openFasten = (faces: string[]) => {
    if (!doc) return;
    const sc = holeScanNow();
    if (!sc) { store.notify(t('fasten.refuse.noGeometry'), 'warn'); return; }
    const reads = faces.map((f) => readFastenHole(f, sc.ix));
    const found = reads.flatMap((r) => (r.ok ? [r.hole] : []));
    if (!found.length) { const bad = reads.find((r) => !r.ok); const why = bad && !bad.ok ? bad.reason : 'none'; store.notify(t('fasten.refuse.' + why), 'warn'); return; }
    const ref = found[0];
    // the pattern the picked hole belongs to: the copies' names end @<pattern>.<n>, a pattern lists its seeds
    const feats = (doc.features ?? []) as unknown as Array<{ id: string; type: string; seeds?: string[] }>;
    const m = /^(F\d+)\..*?(?:@(F\d+)\.\d+)?$/.exec(ref.face);
    const src = m?.[1] ?? '', pats = new Set<string>(m?.[2] ? [m[2]] : feats.filter((x) => x.seeds?.includes(src)).map((x) => x.id));
    const all = sc.all();
    const pattern = [...pats].flatMap((pid) => patternHoles(all, pid, src));
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    void controller.cancelPreview();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null); setSpringWiz(null); setFastenerWiz(null);
    setFastenWiz({ pick: ref.face, all, selected: found.slice(1), pattern, ix: sc.ix });
    setLeftTab('Editor');
  };
  /** Heat-set seat: the Heat-set insert panel, started from the picked hole (its mouth, its axis, the nearest size). */
  const openHeatSetSeat = (faces: string[]) => {
    const sc = holeScanNow();
    if (!sc) { store.notify(t('fasten.refuse.noGeometry'), 'warn'); return; }
    const hole = faces.map((f) => readFastenHole(f, sc.ix)).flatMap((r) => (r.ok ? [r.hole] : []))[0];
    if (!hole) { store.notify(t('seat.refuse.none'), 'warn'); return; }
    const seat = seatParams(hole);
    if (!seat.ok) { store.notify(seat.reason === 'axis' ? t('seat.refuse.axis') : t('seat.refuse.none'), 'warn'); return; }
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    void controller.cancelPreview();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null); setSpringWiz(null); setFastenWiz(null);
    setFastenerWiz({ kind: 'insert', params: seat.params });
    setLeftTab('Editor');
  };
  /** Teardrop hole: read the picked hole and show the dialog for it. */
  const openTeardrop = (faces: string[]) => {
    const sc = holeScanNow();
    if (!sc) { store.notify(t('fasten.refuse.noGeometry'), 'warn'); return; }
    const hole = faces.map((f) => readFastenHole(f, sc.ix)).flatMap((r) => (r.ok ? [r.hole] : []))[0];
    if (!hole) { store.notify(t('teardrop.refuse.none'), 'warn'); return; }
    // the holes of the same pattern (the copies' names end @<pattern>.<n>), as for Add fastener to hole
    const feats = (doc?.features ?? []) as unknown as Array<{ id: string; type: string; seeds?: string[] }>;
    const m = /^(F\d+)\..*?(?:@(F\d+)\.\d+)?$/.exec(hole.face);
    const src = m?.[1] ?? '', pats = new Set<string>(m?.[2] ? [m[2]] : feats.filter((x) => x.seeds?.includes(src)).map((x) => x.id));
    const all = sc.all();
    // the other positions of the same Hole feature (F4.S.h1, F4.S.h2, ...) and the holes of its patterns, when they are the same kind of hole
    const same = (h: FastenHole) => h.face !== hole.face && h.through === hole.through && Math.abs(h.diameter - hole.diameter) < 1e-6 && Math.abs(h.out[0] * hole.out[0] + h.out[1] * hole.out[1] + h.out[2] * hole.out[2]) > 0.999;
    const pool = [...all.filter((h) => src && h.face.startsWith(`${src}.`)), ...[...pats].flatMap((pid) => patternHoles(all, pid, src))];
    const others = [...new Map(pool.filter(same).map((h) => [h.face, h] as const)).values()];
    setTeardrop({ hole, others });
  };
  /** Teardrop hole, Add: the peak is cut along the hole's axis as one folder and one undo step. */
  const addTeardrop = async (choice: TeardropChoice) => {
    setTeardrop(null);
    const plans = choice.holes.flatMap((h) => { const r = planTeardrop(h, choice.opts); return r.ok ? [r.plan] : []; });
    const d = Math.round(choice.holes[0].diameter * 100) / 100;
    const base = plans.length > 1 ? t('teardrop.folder.many', { count: plans.length, d }) : t('teardrop.folder.one', { d });
    const folder = wizardGroupName((doc?.features ?? []) as never, base) ?? base;
    const r = plans.length ? await applyTeardrop(controller, teardropScript(plans, t('teardrop.folder')), folder) : { ok: false as const, message: t('teardrop.refuse.none') };
    if (r.ok) { redraw((n) => n + 1); store.notify(plans.length > 1 ? t('teardrop.done.many', { count: plans.length }) : t('teardrop.done')); } else store.notify(t('teardrop.failed', { message: r.message }), 'error');
  };
  const onFastenDraft = (targets: FastenTarget[]) => {
    if (!doc) return;
    let ops;
    try { ops = fastenOps(doc as never, targets); } catch (e) { setPreviewHint((e as Error).message); return; }
    void controller.preview(ops, 400).then(onPreviewResult);
  };
  const onFastenCancel = async () => {
    await controller.cancelPreview();
    setFastenWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onFastenApply = async (targets: FastenTarget[]) => {
    if (!doc) return;
    try { fastenOps(doc as never, targets); } catch (e) { setPreviewHint((e as Error).message); return; }   // refuse early, before anything is cut
    await controller.cancelPreview();
    // printed parts: the nut pockets are cut first (one step), then the bolts and nuts go in
    const pockets = targets.flatMap((x) => { if (!x.params.pocket || !x.params.nut) return []; const r = planNutPocket(x.hole, x.params.size); return r.ok ? [r.plan] : []; });
    let pocketed = false;
    if (pockets.length) {
      const pr = await applyTeardrop(controller, nutPocketScript(pockets, t('fasten.pocket.title')), wizardGroupName((doc.features ?? []) as never, t('fasten.pocket.title')) ?? t('fasten.pocket.title'), 'Nut pocket');
      if (!pr.ok) { setPreviewHint(t('fasten.failed', { reason: pr.message })); return; }
      pocketed = true;
    }
    let ops;   // built after the pockets, so their feature ids are taken
    try { ops = fastenOps((controller.document() ?? doc) as never, targets); } catch (e) { if (pocketed) await controller.undo(); setPreviewHint((e as Error).message); return; }
    const r = await timed(() => controller.commit(ops, 'fasten'));
    if (!r.ok) { if (pocketed) await controller.undo(); setPreviewHint(t('fasten.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t(targets.length === 1 ? 'fasten.created1' : 'fasten.created', { count: targets.length }));
    setFastenWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const openFastener = (kind: FastenerWizardState['kind']) => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    void controller.cancelPreview();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null); setSpringWiz(null);
    setFastenerWiz(newFastener(kind));
    setLeftTab("Editor");
  };
 const openTray = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null); setSpringWiz(null); setFastenerWiz(null); setFastenWiz(null); setCaseWiz(null);
    setTrayWiz({ params: { ...DEFAULT_TRAY } });
    setLeftTab("Editor");
  };
  const openCase = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null); setSpringWiz(null); setFastenerWiz(null); setFastenWiz(null); setTrayWiz(null);
    setCaseWiz({ params: caseFor(docUpAxis(doc) ?? loadNavPrefs().upAxis) });
    setLeftTab("Editor");
  };
  const openSpring = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setBearingWiz(null); setBikeWiz(null); setScrewWiz(null); setWasherWiz(null);
    setSpringWiz({ params: { ...DEFAULT_SPRING } });
    setLeftTab("Editor");
  };
  // The Bicycle gears and chain wizard: every change previews the sprockets (and the chain); Add commits them, one undo step.
  const onBikeDraft = (next: BikeParams) => {
    if (!doc || bikeIssue(next)) return;
    void controller.preview(bikeOps(doc as never, next), next.chain.mode === 'links' ? 1200 : 700).then(onPreviewResult);
  };
  const onBikeCancel = async () => {
    await controller.cancelPreview();
    setBikeWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onBikeApply = async (next: BikeParams) => {
    if (!doc) return;
    let ops;
    try { ops = bikeOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, 'bike'));
    if (!r.ok) { setPreviewHint(t('bike.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t('bike.created'), 'success');
    setBikeWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  // The Bicycle frame wizard: every change previews the skeleton sketch and the frame on it; Add frame commits both, one undo step.
  const onBikeFrameDraft = (next: BikeFrameParams) => {
    if (!doc || bikeFrameIssue(next)) return;
    void controller.preview(bikeFrameOps(doc as never, next), 600).then(onPreviewResult);
  };
  const onBikeFrameApply = async (next: BikeFrameParams) => {
    if (!doc) return;
    let ops;
    try { ops = bikeFrameOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, 'bike frame'));
    if (!r.ok) { setPreviewHint(t('bikeframe.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t('bikeframe.created'), 'success');
    setBikeWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const openBikeFrame = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null);
    setBikeWiz({ frame: { ...DEFAULT_BIKE_FRAME, tubes: { ...DEFAULT_BIKE_FRAME.tubes } } });
    setLeftTab('Editor');
  };
  const openBike = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null);
    setBikeWiz({ params: { ...DEFAULT_BIKE, ring: { ...DEFAULT_BIKE.ring }, cassette: { ...DEFAULT_BIKE.cassette, teeth: [...DEFAULT_BIKE.cassette.teeth] }, chain: { ...DEFAULT_BIKE.chain } } });
    setLeftTab('Editor');
  };
  // The Bearing wizard: every change previews the bearing (the same features the Script tab's bearing() makes); Add bearing commits them, one undo step.
  const onBearingDraft = (next: BearingParams) => {
    if (!doc || bearingIssue(next)) return;
    void controller.preview(bearingOps(doc as never, next), next.seal === 'open' ? 900 : 500).then(onPreviewResult);
  };
  const onBearingCancel = async () => {
    await controller.cancelPreview();
    setBearingWiz(null); setBikeWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onBearingApply = async (next: BearingParams) => {
    if (!doc) return;
    let ops;
    try { ops = bearingOps(doc as never, next); } catch (e) { setPreviewHint((e as Error).message); return; }
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, 'bearing'));
    if (!r.ok) { setPreviewHint(t('bearing.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t('bearing.created'), 'success');
    setBearingWiz(null); setBikeWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  // A flat face selected when it opens: the bearing sits in that face (first face centre at the middle of it, extending into the body) and the pocket can be cut.
  const openBearing = () => {
    if (!doc) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null);
    const face = selectedFace();
    const placed = face ? seatOnFace(face, controller.bodyFaces()) : null;
    setBearingWiz({ params: { ...DEFAULT_BEARING, ...(placed && face ? { origin: placed.origin, axis: placed.axis, placedOn: face, placedAt: { origin: placed.origin, axis: placed.axis } } : {}) } });
    setLeftTab('Editor');
  };
  // The Frame panel: every change previews the frame; Create adds one `frame` feature (Update replaces the one being edited), one undo step.
  const frameDraftOps = (next: FrameParams): EditOp[] | null => {
    if (!doc || !frameWiz) return null;
    const feat = frameFeature(frameWiz.editId ?? freeId(doc as never), next);
    return feat ? frameOps(feat, !!frameWiz.editId) as EditOp[] : null;
  };
  const onFrameDraft = (next: FrameParams) => {
    const ops = frameDraftOps(next);
    if (!ops) return;
    const id = (ops[0] as { id?: string; feature?: { id?: string } }).id ?? (ops[0] as { feature?: { id?: string } }).feature?.id;
    void controller.preview(ops, 400).then((r) => {
      onPreviewResult(r);
      if (r.ok && r.body && !(r as { stale?: boolean }).stale) void controller.frameReportsOf(ops).then((fr) => setFrameReport(readFrames(fr).find((f) => f.id === id) ?? null));
    });
  };
  const onFrameCancel = async () => {
    await controller.cancelPreview();
    setFrameWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const onFrameApply = async (next: FrameParams) => {
    const ops = frameDraftOps(next);
    if (!ops) return;
    const edit = !!frameWiz?.editId;
    await controller.cancelPreview();
    const r = await timed(() => controller.commit(ops, 'frame'));
    if (!r.ok) { setPreviewHint(t('frame.failed', { reason: r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t(edit ? 'frame.updated' : 'frame.created'));
    const mat = edit ? null : partMaterialFor(next.profile, doc?.material);   // a catalogue profile brings its grade to a part that has no material of its own yet
    if (mat && controller.setMaterial(mat)) store.notify(t('frame.materialSet', { name: mat }));
    setFrameWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const openFrame = async (editId: string | null) => {
    if (!doc) return;
    const f = editId ? (doc.features as unknown as Array<Record<string, unknown>>).find((x) => x.id === editId) : undefined;
    if (editId) await ensureForDocument([f as Record<string, unknown>]).catch(() => {});   // the frame's profile may live in a region that is not loaded yet
    const params = editId ? paramsFromFeature(f) : null;
    if (editId && !params) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null);
    setFrameReport(null); setFrameJoint(null); setFrameHover(null);
    setFrameWiz({ params: params ?? DEFAULT_FRAME, editId });
    setLeftTab('Editor');
  };
  // Cut list: open the Drawings workspace on a drawing of the frame (views, numbered pieces, cut list and BOM tables). A sheet the user
  // already has is kept: only its frame tables are replaced.
  // The 3D Sketch panel: Create adds one `sketch3d` feature (Update replaces the one being edited) and, for a spline path, a plane normal to its start: one undo step.
  const openSketch3d = (editId: string | null) => {
    if (!doc) return;
    const f = editId ? (doc.features as unknown as Array<Record<string, unknown>>).find((x) => x.id === editId) : undefined;
    const draft = editId ? sk3dDraftOf(f) : sk3dEmpty();
    if (!draft) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null); setFrameWiz(null);
    setSk3dWiz({ editId, draft });
    setLeftTab('Editor');
  };
  const onSk3dCancel = () => { setSk3dWiz(null); setPreviewHint(null); setLeftTab('Features'); };
  const onSk3dApply = async (r: Sketch3dResult) => {
    if (!doc || !sk3dWiz) return;
    const edit = !!sk3dWiz.editId;
    const id = String(r.feature.id);
    const planeId = freeId({ features: [...doc.features, { id }] } as never);
    const ops = sketch3dOps(r.feature, edit, r.normalPlane ? sk3dNormalPlane(planeId, id) : undefined) as EditOp[];
    const res = await timed(() => controller.commit(ops, 'sketch3d'));
    if (!res.ok) { setPreviewHint(t('sk3d.failed', { reason: res.hints?.map((h) => h.hint).join('; ') || (res as { schemaError?: string }).schemaError || 'edit failed' })); return; }
    store.notify(t(edit ? 'sk3d.updated' : 'sk3d.created'));
    setSk3dWiz(null); setPreviewHint(null); setLeftTab('Features');
    redraw((n) => n + 1);
  };
  // ---- reference meshes (an imported STL) ----
  const closeMeshPanel = () => {
    app.meshPreview = null; app.meshOpen = null;
    setMeshWiz(null); setLeftTab('Features');
    applyMeshes();
  };
  /** An STL, OBJ, GLB or 3MF file arrived (drop, Open, Import): read it, and ask for the unit (when the file has none) with what it holds. `mtl`: an OBJ's material file, when it was dropped with it. */
  const importStlBytes = (bytes: Uint8Array, file: string, kind: MeshKind = 'stl', mtl?: () => Promise<string>, buffers?: () => Promise<Record<string, Uint8Array>>) => {
    if (!controller.document()) { store.notify(t('mesh.noDoc'), 'warn'); return; }
    // reading a big file takes a moment: let the page paint the notice first
    store.notify(t('mesh.import.reading', { name: file }));
    setTimeout(() => void (async () => {
      const mtlText = mtl ? await mtl() : undefined;
      const bufs = buffers ? await buffers() : undefined;
      const r = await probeMesh(kind, bytes, { mtl: mtlText, buffers: bufs }).catch((e: Error) => ({ ok: false as const, code: 'failed', message: e.message }));
      if (!r.ok) { store.notify(t('mesh.failed', { name: file, reason: 'message' in r ? r.message : t('mesh.err.' + r.code) }), 'error'); return; }
      setMeshDlg({ name: file, kind, bytes, ...(mtlText !== undefined ? { mtl: mtlText } : {}), ...(bufs ? { buffers: bufs } : {}), probe: r.probe, unit: r.probe.unitFixed ?? guessUnit(r.probe.size) });
    })(), 30);
  };
  /** The dialog of an OBJ that named a .mtl nobody opened: pick it with the file picker and read the OBJ again with its colours. */
  const pickMtlForDialog = () => void (async () => {
    const dlg = meshDlg;
    if (!dlg) return;
    const f = await platform.openFile({ accept: ['.mtl'] });
    if (!f) return;
    const r = await probeMesh(dlg.kind, dlg.bytes, { mtl: f.text }).catch(() => null);
    if (!r || !r.ok) return;
    if (!r.probe.colours) { store.notify(t('mesh.import.mtlNone', { name: f.name }), 'warn'); return; }
    setMeshDlg({ ...dlg, mtl: f.text, probe: r.probe });
  })();
  const commitMeshImport = (unit: StlUnit, ground: boolean, scale = 1) => {
    const dlg = meshDlg;
    if (!dlg) return;
    setMeshDlg(null);
    setTimeout(() => void (async () => {
      try {
        const have = meshesOf(controller.document());
        const { rec } = await buildMeshRecord(dlg.kind, dlg.bytes, dlg.name, unit, have, ground ? app.viewport?.getUpAxis() ?? 'y' : null, dlg.mtl, scale, dlg.buffers);
        controller.setUndoableExtra(MESH_KEY, [...have, rec]);
        refreshMeshes(true);
          redraw((n) => n + 1);
        store.notify(t('mesh.added', { name: rec.name, tris: rec.tris.toLocaleString() }));
        // what the file held that a reference mesh does not keep, and what was converted
        const lines = meshNoteLines(dlg.probe.notes ?? []);
        if (lines.length) store.notify(t('mesh.notes', { name: dlg.name, list: lines.join(' ') }), 'warn');
      } catch (e) {
        store.notify(t('mesh.failed', { name: dlg.name, reason: (e as Error).message }), 'error');
      }
    })(), 30);
  };
  const saveMeshes = (list: MeshRec[]) => { controller.setUndoableExtra(MESH_KEY, list.length ? list : null); refreshMeshes(); redraw((n) => n + 1); };
  const openMesh = (id: string) => {
    const rec = meshesOf(controller.document()).find((m) => m.id === id);
    if (!rec) return;
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null); setFrameWiz(null); setSk3dWiz(null);
    app.meshPreview = null; app.meshOpen = id;
    setMeshWiz(id); setLeftTab('Editor');
    applyMeshes();
  };
  const toggleMeshShown = (id: string) => saveMeshes(meshesOf(controller.document()).map((m) => (m.id === id ? { ...m, visible: !m.visible } : m)));
  const onMeshApply = (r: MeshRec) => {
    const list = meshesOf(controller.document()).map((m) => (m.id === r.id ? r : m));
    closeMeshPanel();
    saveMeshes(list);
  };
  const onMeshDelete = () => {
    const id = meshWiz;
    const rec = meshesOf(controller.document()).find((m) => m.id === id);
    closeMeshPanel();
    if (!id) return;
    saveMeshes(meshesOf(controller.document()).filter((m) => m.id !== id));
    if (rec) store.notify(t('mesh.deleted', { name: rec.name }));
  };
  const onMeshCancel = () => { closeMeshPanel(); refreshMeshes(); };
  /** Start a sketch by clicking a point on the mesh: the next click on the surface sets the point, then the plane through it is chosen. */
  const stopMeshPick = () => { app.viewport?.setPlacementHook(null); app.viewport?.setHandles(null, null); setMeshPick(null); };
  const startMeshPick = () => {
    if (!app.viewport || !meshesShown().some((m) => m.visible)) return;
    closeMeshPanel();
    setMeshPick({ stage: 'aim' });
    const aim = (x: number, y: number) => {
      const ray = app.viewport!.rayAt(x, y);
      return ray ? pickMeshes(meshesShown(), ray) : null;
    };
    app.viewport.setPlacementHook({
      move: (x, y) => {
        const h = aim(x, y);
        if (!h) { app.viewport?.setHandles(null, null); return; }
        const k = 8 * app.viewport!.worldPerPixel(h.pos), c = h.pos, n = h.normal;
        app.viewport?.setHandles([{ id: 'mesh:aim', kind: 'wire', origin: c, axis: [0, 0, 1], color: '#2fe0a0', lines: [[c[0] - k, c[1], c[2]], [c[0] + k, c[1], c[2]], [c[0], c[1] - k, c[2]], [c[0], c[1] + k, c[2]], [c[0], c[1], c[2] - k], [c[0], c[1], c[2] + k], c, [c[0] + n[0] * 4 * k, c[1] + n[1] * 4 * k, c[2] + n[2] * 4 * k]] } as never], null);
      },
      tap: (x, y) => {
        const h = aim(x, y);
        if (!h) { store.notify(t('mesh.pick.miss'), 'warn'); return; }
        app.viewport?.setPlacementHook(null);
        const k = 8 * app.viewport!.worldPerPixel(h.pos), c = h.pos, n = h.normal;
        app.viewport?.setHandles([{ id: 'mesh:aim', kind: 'wire', origin: c, axis: [0, 0, 1], color: '#ffd23f', lines: [[c[0] - k, c[1], c[2]], [c[0] + k, c[1], c[2]], [c[0], c[1] - k, c[2]], [c[0], c[1] + k, c[2]], [c[0], c[1], c[2] - k], [c[0], c[1], c[2] + k], c, [c[0] + n[0] * 4 * k, c[1] + n[1] * 4 * k, c[2] + n[2] * 4 * k]] } as never], null);
        setMeshPick({ stage: 'plane', pos: h.pos, normal: h.normal });
      },
      leave: () => app.viewport?.setHandles(null, null),
    });
  };
  const sketchOnMeshPlane = async (kind: PlaneKind) => {
    const mp = meshPick;
    if (!mp || mp.stage !== 'plane') return;
    stopMeshPick();
    const before = controller.document()?.features.length ?? 0;
    await timed(() => controller.edit([{ op: 'add', feature: { ...planeThrough(mp.pos, mp.normal, kind, t('mesh.pick.planeName')), visible: false } as never }]));
    const made = controller.document()?.features;
    const pl = made && made.length > before ? made[made.length - 1] : null;
    const bad = store.featureStatus.value.find((x) => x.id === pl?.id && !x.ok);
    if (!pl || bad) {
      if (pl) await timed(() => controller.edit([{ op: 'remove', id: pl.id }]));
      store.notify(t('mesh.sketchFailed'), 'error');
      return;
    }
    startNewSketch({ kind: 'feature', id: pl.id });
  };
  useEffect(() => {   // Esc leaves the pick
    if (!meshPick) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); stopMeshPick(); } };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [meshPick?.stage ?? null]);
  const openCutList = async () => {
    if (!doc) return;
    const frames = readFrames(await controller.frameReports());
    if (!frames.length) { store.notify(t('frame.cutlist.empty'), 'warn'); return; }
    await ensureProfiles(frames.flatMap((fr) => fr.members.map((m) => m.profile))).catch(() => {});   // masses and grades come from the regional stock
    const fresh = await frameDrawing(frames, controller.drawingQuery(), { name: doc.name, upAxis: app.viewport?.getUpAxis() ?? 'y' });
    const cur = sanitizeDrawing((doc as unknown as { drawing?: unknown }).drawing, doc.name, '');
    controller.setDocExtra('drawing', cur.views.length ? refreshTables(cur, fresh.doc) : fresh.doc);
    setDrawingOpen(true);
  };
  // The Gear editor works on the whole parameter record: every draft regenerates the gear's features (preview), OK commits them as one edit.
  const gearRec = editingFeature?.type === 'sketch' ? readGear(editingFeature) : null;
  const gearEditOps = (next: GearParams): EditOp[] => gearCommitOps(doc as never, next, gearRec?.roles);
  const onGearDraft = (next: GearParams) => { void controller.preview(gearEditOps(next)).then(onPreviewResult); };
  const onGearConfirm = async (next: GearParams) => {
    await timed(() => controller.commit(gearEditOps(next), 'gear'));
    setEditingId(null); setDraft({}); setPreviewHint(null);
    setLeftTab('Features');
    redraw((n) => n + 1);
  };
  const switchFamily = async (marine: boolean) => {
    await controller.cancelPreview();
    setPreviewHint(null);
    setPropWiz((w) => (w ? { params: w.params, roles: null, ...(marine ? { marine: { ...DEFAULT_MARINE } } : {}) } : w));
  };
  const propEditor = propWiz && doc && propWiz.marine ? (
    <MarineWizard key={'marine-' + (propWiz.hubId ?? 'new')} params={propWiz.marine} edit={!!propWiz.roles} name={propWiz.hubId ? String((doc.features.find((f) => f.id === propWiz.hubId) as { name?: string } | undefined)?.name ?? '').replace(/ hub sketch$/, '') : undefined}
      others={marineOthers(doc.features as never, propWiz.hubId)} onDraft={onMarineDraft} onCreate={onMarineCreate} onCancel={onPropCancel} onFamily={() => { void switchFamily(false); }} hint={previewHint} />
  ) : propWiz && doc ? (
    <PropellerWizard key={propWiz.hubId ?? 'new'} params={propWiz.params} edit={!!propWiz.roles} name={propWiz.hubId ? String((doc.features.find((f) => f.id === propWiz.hubId) as { name?: string } | undefined)?.name ?? '').replace(/ hub sketch$/, '') : undefined}
      onDraft={onPropDraft} onCreate={onPropCreate} onCancel={onPropCancel} onFamily={() => { void switchFamily(true); }} hint={previewHint} />
  ) : null;
  const impellerEditor = impWiz && doc ? (
    <ImpellerWizard key={'impeller-' + (impWiz.hubId ?? 'new')} params={impWiz.params} edit={!!impWiz.roles} name={impWiz.hubId ? String((doc.features.find((f) => f.id === impWiz.hubId) as { name?: string } | undefined)?.name ?? '').replace(/ hub sketch$/, '') : undefined}
      onDraft={onImpellerDraft} onCreate={onImpellerCreate} onCancel={onImpellerCancel} hint={previewHint} />
  ) : null;
  // A hole made by Corner holes reopens with the control above the Hole editor: Update moves the holes (one edit), the hole parameters stay.
  const cornerSketch = editingFeature?.type === 'hole' ? (doc?.features.find((f) => f.id === editingFeature.sketch) as unknown as { id: string; plane?: { kind?: string; id?: string }; points: Array<{ id: string }>; entities: Array<{ id: string }> } | undefined) : undefined;
  const cornerRec = cornerSketch ? readCornerHoles(cornerSketch) : null;
  const cornerHolesEdit = (() => {
    if (!cornerSketch || !cornerRec || !editingFeature) return null;
    const frame = controller.sketchFrameOf(cornerSketch.id);
    const o = frame && cornerSketch.plane?.kind === 'face' && cornerSketch.plane.id ? faceOutline(frame, controller.bodyEdges(), cornerSketch.plane.id) : null;
    // the face outline when it can be read, else the plate the holes were placed against
    const plate: PlateInfo | null = o ? plateFromOutline(o) : cornerRec.rect ? { rect: cornerRec.rect, radius: cornerRec.radius ?? null, notes: [{ code: 'noFace', params: {} }] } : null;
    if (!plate) return null;
    const update = async (rec: CornerRecord, points: HolePt[], pl: PlateInfo) => {
      const next = { ...withCornerHoles(cornerSketch, points), cornerHoles: { ...rec, rect: pl.rect, radius: pl.radius } };
      await timed(() => controller.commit([{ op: 'replace', id: cornerSketch.id, feature: next as never }], 'corner holes'));
      store.notify(t('cornerHoles.placed', { n: points.length }));
      redraw((n) => n + 1);
    };
    return <CornerHolesPanel key={editingId} update value={cornerRec} plate={plate} holeDiameter={holeDiameter({ ...editingFeature, ...draft })} onPlace={update} />;
  })();
  const knurlEditor = knurlWiz && doc ? (
    <KnurlWizard face={selectedFace()} edges={controller.bodyEdges() as never} mesh={controller.bodyFaces()} key={knurlWiz.edit ? 'knurl-edit-' + ('owner' in knurlWiz.edit ? knurlWiz.edit.owner.ids.join('+') : 'c' + knurlWiz.edit.cosmeticIndex) : 'knurl'} params={knurlWiz.params} reason={knurlWiz.reason} edit={!!knurlWiz.edit} refusal={knurlWiz.refusal} scriptNote={!!knurlWiz.edit && !!(doc as unknown as { script?: string }).script} onDraft={onKnurlDraft} onApply={onKnurlApply} onCancel={onKnurlCancel} hint={previewHint} />
  ) : null;
  const screwEditor = screwWiz && doc ? (
    <ScrewWizard key="screw" params={screwWiz.params} onDraft={onScrewDraft} onApply={onScrewApply} onCancel={onScrewCancel} hint={previewHint} />
  ) : null;
  const washerEditor = washerWiz && doc ? (
    <WasherWizardHost key="washer" params={washerWiz.params} doc={doc} controller={controller} store={store} viewport={() => app.viewport} timed={timed} hint={previewHint} setHint={setPreviewHint}
      onPreviewResult={onPreviewResult} onClose={() => { setWasherWiz(null); setPreviewHint(null); setLeftTab('Features'); redraw((n) => n + 1); }} />
  ) : null;
  const springEditor = springWiz && doc ? (
    <SpringWizard key="spring" params={springWiz.params} onDraft={onSpringDraft} onApply={onSpringApply} onCancel={onSpringCancel} hint={previewHint} />
  ) : null;
  const caseEditor = caseWiz && doc ? (
    <CaseWizard key="case" params={caseWiz.params} hasOthers={doc.features.length > 0} onDraft={onCaseDraft} onApply={onCaseApply} onCancel={onCaseCancel} hint={previewHint} />
  ) : null;
  const pluginEditor = pluginWiz && doc ? (
    <PluginPanel key="plugins" registry={pluginRegistry} manager={pluginManager} onInstalled={() => setPluginTick((n) => n + 1)} onOpenHub={() => setHubOpen(true)} sel={pluginWiz.sel} onPick={onPluginPick} onChange={onPluginChange} onApply={onPluginApply} onRun={onPluginRun} readResult={pluginRead} readBusy={pluginReadBusy} pickField={pluginPick} onPickField={setPluginPick} onBack={onPluginBack} onCancel={onPluginCancel} hint={previewHint} note={pluginNote} busy={pluginBusy} overlap={!!app.pluginLook?.overlap?.length} sketches={pluginWiz.sel && pluginRegistry.find(pluginWiz.sel.pluginId, pluginWiz.sel.generatorId)?.decl.params.some((x) => x.accept?.includes('sketch') || x.accept?.includes('profile')) ? docSketches(doc?.features ?? [], sketchShapes as never) : undefined} />
  ) : null;
  const trayEditor = trayWiz && doc ? (
    <TrayWizard key="tray" params={trayWiz.params} hasOthers={doc.features.length > 0} onDraft={onTrayDraft} onApply={onTrayApply} onCancel={onTrayCancel} hint={previewHint} />
  ) : null;
  const fastenerEditor = fastenerWiz && doc ? (
    fastenerWiz.kind === 'nut' ? <NutWizard key="nut" params={fastenerWiz.params} onDraft={(p) => onFastenerDraft({ kind: 'nut', params: p })} onApply={(p) => onFastenerApply({ kind: 'nut', params: p })} onCancel={onFastenerCancel} hint={previewHint} />
    : fastenerWiz.kind === 'standoff' ? <StandoffWizard key="standoff" params={fastenerWiz.params} onDraft={(p) => onFastenerDraft({ kind: 'standoff', params: p })} onApply={(p) => onFastenerApply({ kind: 'standoff', params: p })} onCancel={onFastenerCancel} hint={previewHint} />
    : <InsertWizard key="insert" params={fastenerWiz.params} bodies={bodyNames(doc.features as never)} canCut={controller.hasSolid()} onDraft={(p) => onFastenerDraft({ kind: 'insert', params: p })} onApply={(p) => onFastenerApply({ kind: 'insert', params: p })} onCancel={onFastenerCancel} hint={previewHint} />
  ) : null;
  const fastenEditor = fastenWiz && doc ? (
    <FastenHoleWizard key={'fasten:' + fastenWiz.pick} pick={fastenWiz.pick} all={fastenWiz.all} selected={fastenWiz.selected} pattern={fastenWiz.pattern}
      read={(face, flip) => { const r = readFastenHole(face, fastenWiz.ix, { flip }); return r.ok ? r.hole : null; }}
      onDraft={onFastenDraft} onApply={onFastenApply} onCancel={onFastenCancel} onInsert={(face) => openHeatSetSeat([face])} hint={previewHint} />
  ) : null;
  const bikeEditor = bikeWiz && doc ? ('frame' in bikeWiz ? (
    <BikeFrameWizard key="bikeframe" params={bikeWiz.frame} onDraft={onBikeFrameDraft} onApply={onBikeFrameApply} onCancel={onBikeCancel} hint={previewHint} onGuides={(m) => app.viewport?.setGuides(m)} />
  ) : (
    <BikeWizard key="bike" params={bikeWiz.params} onDraft={onBikeDraft} onApply={onBikeApply} onCancel={onBikeCancel} hint={previewHint} />)
  ) : null;
  const bearingEditor = bearingWiz && doc ? (
    <BearingWizard key="bearing" params={bearingWiz.params} onDraft={onBearingDraft} onApply={onBearingApply} onCancel={onBearingCancel} hint={previewHint} />
  ) : null;
  // Frame panel: a click or tap on a bracket, a member or a joint's hardware picks its joint; hovering lights it; the panel's list shows and scrolls to it
  const frameSel = store.selection.value;
  const frameReportRef = useRef(frameReport); frameReportRef.current = frameReport;
  useEffect(() => { if (frameWiz && frameReport) { const k = jointOfFace(frameSel[0], frameReport, readout.model.value); if (k) setFrameJoint(k); } }, [frameSel]);
  // hover is followed by a signals effect, so a pointer move does not redraw the whole app
  useEffect(() => effect(() => {
    const hov = store.hover.value;
    const rep = frameReportRef.current;
    if (frameWiz && rep) setFrameHover(jointOfFace(hov ?? undefined, rep, null)); else setFrameHover((h) => (h ? null : h));
  }), [frameWiz]);
  useEffect(() => {
    if (!frameWiz || !app.viewport) return;
    const key = frameHover ?? frameJoint;
    if (key) app.viewport.setHighlight([...new Set([...frameSel, ...jointFaces(key, frameReport, controller.pickableNames('face'))])]);
    else app.viewport.setHighlight([...frameSel]);
  }, [frameJoint, frameHover, frameReport, frameWiz]);
  useEffect(() => { if (doc) adoptFrameLibraries(doc.features as unknown as Array<Record<string, unknown>>); }, [doc]);   // a frame from a shared file brings its own stock and fittings
  useEffect(() => {   // a document that names a regional profile loads that region when it opens
    // the app is drawn again only when a region had to be loaded: the document object changes with every view-state edit (each eye in the Bodies list), and an unconditional redraw doubled the cost of those
    if (!doc) return;
    const missing = frameProfileIds(doc.features as unknown as Array<Record<string, unknown>>).some((id) => { const r = regionOfId(id); return r !== null && !regionLoaded(r); });
    if (missing) void ensureForDocument(doc.features as unknown as Array<Record<string, unknown>>).then(() => redraw((n) => n + 1), () => {});
  }, [doc]);
  /** The skeleton sketch read as members and joints (angle readout in the Frame panel). */
  const frameGeometryOf = (sketch: string, segments: string[] | null) => {
    const f = (doc?.features as unknown as Array<Record<string, unknown>> | undefined)?.find((x) => x.id === sketch);
    const segs = skeletonSegments(f, controller.sketchFrameOf(sketch), segments);
    return segs.length ? { segs, joints: skeletonJoints(segs) } : null;
  };
  /** An angle typed for a joint of the skeleton: move the far end of the second member (its sketch point) about the joint and redo the frame preview. */
  const onFrameAngle = async (sketch: string, segments: string[] | null, joint: GeomJoint, moves: string, deg: number) => {
    const f = (controller.document()?.features as unknown as Array<Record<string, unknown>> | undefined)?.find((x) => x.id === sketch);
    const fr = controller.sketchFrameOf(sketch);
    const segs = skeletonSegments(f, fr, segments);
    const r = rotatedEnd(segs, joint, moves, deg);
    if (!f || !r) return;
    const ent = (f.entities as Array<{ id: string; p1: string; p2: string }>).find((e) => e.id === moves);
    const pid = ent ? (r.end === 0 ? ent.p1 : ent.p2) : null;
    const idx = (f.points as Array<{ id: string }>).findIndex((p) => p.id === pid);
    if (idx < 0) return;
    const planar = f.type !== 'sketch3d';
    const xy = planar && fr ? toSketch2(fr, r.point) : null;
    const ops = (planar ? [['x', xy![0]], ['y', xy![1]]] : [['x', r.point[0]], ['y', r.point[1]], ['z', r.point[2]]] as Array<[string, number]>).map(([k, v]) => ({ op: 'set', id: sketch, path: `points.${idx}.${k}`, value: Math.round((v as number) * 1e6) / 1e6 }));
    await controller.cancelPreview();
    const res = await timed(() => controller.commit(ops as EditOp[], 'frame'));
    if (!res.ok) setPreviewHint(t('frame.failed', { reason: res.hints?.map((h) => h.hint).join('; ') || 'edit failed' }));
    redraw((n) => n + 1);
  };
  const frameEditor = frameWiz && doc ? (
    <FramePanel key={'frame-' + (frameWiz.editId ?? 'new')} params={frameWiz.params} skeletons={skeletons(doc as never)} edit={!!frameWiz.editId} onDraft={onFrameDraft} onApply={onFrameApply} onCancel={onFrameCancel} hint={previewHint} report={frameReport} focusJoint={frameJoint} onFocusJoint={setFrameJoint} onHoverJoint={setFrameHover} geometryOf={frameGeometryOf} onAngle={onFrameAngle} />
  ) : null;
  const meshRec = meshWiz && doc ? meshesOf(doc).find((m) => m.id === meshWiz) : undefined;
  const meshEditor = meshRec ? (
    <MeshPanel key={'mesh-' + meshRec.id} rec={meshRec} upAxis={app.viewport?.getUpAxis() ?? 'y'}
      onChange={(r) => { app.meshPreview = r; applyMeshes(); }}
      onApply={onMeshApply} onCancel={onMeshCancel} onDelete={onMeshDelete}
      onSketchOn={() => { app.meshPreview = null; startMeshPick(); }}
      onToSolid={() => { const id = meshRec.id; closeMeshPanel(); void meshSolid.start(id); }}
      onShrinkwrap={(preset) => {
        const rec = app.meshPreview && app.meshPreview.id === meshRec.id ? app.meshPreview : meshRec;
        const up = app.viewport?.getUpAxis() ?? 'y';
        closeMeshPanel();
        void (async () => {
          await decodeMesh(rec).prepare();
          const box = worldBox(rec);
          const [nx, ny, nz] = chooseGridDivisions(box, DENSITY_MAX_AXIS[preset.density]);
          const base = preset.mode === 'halfShell'
            ? buildHalfShellCage(box, nx, ny, nz, up, preset.mirrorPlane)
            : buildQuadBoxCage(box, nx, ny, nz);
          const points = shrinkwrapCage(base.points, base.faces, (pt) => nearestOnMeshes([rec], pt), {
            offsetMm: preset.offsetMm,
            mirrorPlane: preset.mode === 'halfShell' ? preset.mirrorPlane : null,
            clipFloor: preset.clipFloor,
            upAxis: up,
          });
          const id = freeId((controller.document() ?? { features: [] }) as never);
          const half = preset.mode === 'halfShell';
          const feat: Record<string, unknown> = {
            id, name: `${rec.name} (SubD)`, type: 'subd',
            op: half && !(preset.thickness > 0) ? 'surface' : 'newBody',
            level: 1, cage: { points, faces: base.faces }, creases: [], corners: [],
            ...(half ? { symmetry: { plane: symmetryPlaneRef(preset.mirrorPlane) } } : {}),
            ...(half && preset.thickness > 0 ? { thickness: { t: preset.thickness, side: preset.side } } : {}),
          };
          await timed(() => controller.edit([{ op: 'add', feature: feat as never }], 'shrinkwrap'));
          setSelectedId(id);
          redraw((n) => n + 1);
          store.notify(t('mesh.shrinkwrapped', { name: rec.name }), 'success');
        })();
      }}
      onDraw={() => { const keep = app.meshPreview; closeMeshPanel(); if (keep) saveMeshes(meshesOf(controller.document()).map((m) => (m.id === keep.id ? keep : m))); openSketch3d(null); }} />
  ) : null;
  const sk3dEditor = sk3dWiz && doc ? (
    <Sketch3dPanel key={'sk3d-' + (sk3dWiz.editId ?? 'new')} host={sketch3dHost} initial={sk3dWiz.draft} featureId={sk3dWiz.editId ?? freeId(doc as never)} base={sk3dWiz.editId ? (doc.features as unknown as Array<Record<string, unknown>>).find((x) => x.id === sk3dWiz.editId) : undefined}
      edit={!!sk3dWiz.editId} startPlane={selectedPlaneFeature()?.id ?? null} onApply={onSk3dApply} onCancel={onSk3dCancel} hint={previewHint} />
  ) : null;
  // what the script host needs from the app: build into the open document, or scratch builds when the kernel can
  const scriptHostFor = (loadDoc: (d: Record<string, unknown>) => Promise<unknown>) => ({
    load: loadDoc as never,
    edit: async (ops: never, why?: string) => (await controller.edit(ops, why)) as never,
    geometry: () => ({ mesh: controller.bodyFaces(), edges: controller.bodyEdges(), box: controller.bodyBox() }),
    ...(controller.canScratchBuild() ? {
      build: (d: unknown, view?: unknown) => controller.scratchBuild(d as never, view as never) as never,
      release: () => controller.scratchRelease(),
      facts: (need: never) => controller.scratchFacts(need),
    } : {}),
  });

  return {
    addTeardrop,
    bearingEditor,
    bearingWiz,
    bikeEditor,
    bikeWiz,
    caseEditor,
    caseWiz,
    closeMeshPanel,
    commitMeshImport,
    cornerHolesEdit,
    fastenEditor,
    fastenWiz,
    fastenable,
    fastenerEditor,
    fastenerWiz,
    frameEditor,
    frameWiz,
    gearRec,
    groupFaces,
    holeFacesOfFeature,
    impWiz,
    impellerEditor,
    importStlBytes,
    knurlEditor,
    knurlWiz,
    meshDlg,
    meshEditor,
    meshPick,
    meshRec,
    meshWiz,
    moveDlg,
    onGearConfirm,
    onGearDraft,
    onPluginPick,
    openBearing,
    openBike,
    openBikeFrame,
    openCase,
    openCutList,
    openFasten,
    openFastener,
    openFrame,
    openHeatSetSeat,
    openImpeller,
    openKnurl,
    openKnurlEdit,
    openMesh,
    openPlugins,
    openPropeller,
    openScrew,
    openSketch3d,
    openSpring,
    openTeardrop,
    openTray,
    openWasher,
    pickMtlForDialog,
    pluginEditor,
    pluginPreview,
    pluginWiz,
    propEditor,
    propWiz,
    saveMeshes,
    screwEditor,
    screwWiz,
    scriptHostFor,
    setBearingWiz,
    setBikeWiz,
    setFrameWiz,
    setImpWiz,
    setKnurlWiz,
    setMeshDlg,
    setMoveDlg,
    setPluginWiz,
    setPropWiz,
    setScrewWiz,
    setSk3dWiz,
    setTeardrop,
    setWasherWiz,
    sk3dEditor,
    sk3dWiz,
    sketchOnMeshPlane,
    springEditor,
    springWiz,
    stopMeshPick,
    teardrop,
    toggleMeshShown,
    trayEditor,
    trayWiz,
    washerEditor,
    washerWiz,
  };
}
