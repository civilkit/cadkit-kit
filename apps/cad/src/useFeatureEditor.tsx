// The feature editor session: the feature being edited and its draft, the live preview and its diagnostics,
// the draft operations (opsFromDraft, onDraft, onConfirm, onCancel), the edge-flange sketch editing, threads,
// the move/rotate ball and the contextual handles. Extracted from main.tsx.
import { editingAids } from './editingAids';
import { livePullOn } from './livePull/state';
import { withoutUsedPicks } from './usedPicks';
import { frameFirstSolid } from './firstView';
import type { Viewport } from '@kit/viewport';
import { boundaryOps, boundaryStateFor, faultOf, keepTangent, tangencyRefused, toSlots, toWire } from './boundarySlots';
import { findMax, findThickness, thickenGroup, thickenGroupOps, thickenMade, thickenSurfaces, thickenTryOps } from './thickenRules';
import { useState, useEffect, useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { PickMode } from '@kit/viewport';
import type { PartDoc } from '@ck/part-model';
import type { Diagnosis, DiagRoot } from './errorSummary';
import type { TriPrefs } from './triball/triballPrefs';
import type { JSX } from 'preact';
import type { Workspace } from '@kit/store';
import { EditOp } from '@ck/session';
import { autoSizeFix, cutProblem, editorFixes } from './editorFixes';
import { featureLabel, loftMoveAfter, notRound } from './featureCreators';
import { blendSpanFromFaces } from './procSurfaceRules';
import { chainRefs, noRoundEdges } from './roundChain';
import { faceNames } from './featureCommands';
import { Command } from '@kit/ui';
import { opsFromDraftFor } from './pressPullDraft';
import { newBreakage } from './errorSummary';
import { maxSizeOf, maxSizeText } from './diagnosticsText';
import { DEFAULT_WIRE, defaultWireDiameter, helixData, helixShape, nextIds, normalPlane, wireOps, type WireOptions } from './helixWire';
import { asSurfaceOp, closeWithLineOp, joinGapsOp, openProfile, thinOf } from './thinRules';
import { withSketchAxisLine } from './revolveAxis';
import { featureMemory } from './featureMemory';
import { cylinderOfFace, faceExtent, holeWallFaces, isHoleWall, threadGroup } from './threadData';
import { holeThreadEditOps, linkedThreads, type HoleThread } from './holeThread';
import type { ThreadEntryLike } from './handles/threadHandle';
import { flangeActions, setSpanPicked } from './sheet/flangeActions';
import { legFrame, nearestOnPolyline, patchSpanPoints, profileOf, segBounds, spanOf } from './sheet/flangeShape';
import { freeFeatureNumber, outlineCandidates } from './sheet/flangeSketch';
import { legGeometry } from './sheet/legGeometry';
import { useEditorGone } from './sessionGone';
import { t } from './i18n';
import { useHandles } from './useHandles';
import { useSubdEdit } from './useSubdEdit';
import { reconcileSkip } from './patternRules';
import type { DepthArrowCtx } from './handles/depthArrow';
import { profileCentre } from './handles/sizeBox';
import { registerShapeSelect } from './shapeSelect';
import { useTriBall } from './triball/useTriBall';
import { componentOfName, insertIds } from './assembly/model';
import { sketchShapes, shapeAtPoint, sketchOpenChains, defaultShapeIds, toggleRegion, nextExtrudeTarget } from '@kit/sketch';
import { restRegionTarget, type RestRegion } from './restRegion';
import { app, controller, hlNames, motionState, netStore, platform, store, timed, feaStore } from './appContext';
import { useFreeformNet } from './useFreeformNet';
import type { useSketchSession } from './useSketchSession';

export type FeatureLate = Pick<ReturnType<typeof useSketchSession>, 'newFeatureRef' | 'offerJunction' | 'startEditing' | 'createFeature' | 'addExtrude'>;

export interface FeatureDeps {
  /** The Measure tool is on: the view's editing aids stay away. */
  measuring: boolean;
  commands: Command[];
  cornerSelRef: { current: string[] };
  ctxMenuRef: { current: ((n: string | null, x: number, y: number, m: import("@kit/viewport").PickMode) => void) | null };
  doc: PartDoc | null;
  draft: Record<string, unknown>;
  draftRef: { current: Record<string, unknown> };
  editingId: string | null;
  editingIdRef: { current: string | null };
  onPreviewResult: (r: { ok: boolean; hint?: string; diagnosis?: Diagnosis | null; stale?: boolean; }) => void;
  pickingPath: string | null;
  previewDiag: { d: Diagnosis; fresh: DiagRoot[]; } | null;
  redraw: Dispatch<StateUpdater<number>>;
  selectedId: string | null;
  setDraft: Dispatch<StateUpdater<Record<string, unknown>>>;
  setEditingId: Dispatch<StateUpdater<string | null>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  setPicked: Dispatch<StateUpdater<{ path: string; value: unknown; once?: boolean; } | null>>;
  setPickingPath: Dispatch<StateUpdater<string | null>>;
  setPreviewDiag: Dispatch<StateUpdater<{ d: Diagnosis; fresh: DiagRoot[]; } | null>>;
  setPreviewHint: (h: string | null) => void;
  setProblemPoke: Dispatch<StateUpdater<number>>;
  setRefSel: Dispatch<StateUpdater<string | null>>;
  setSelectedId: Dispatch<StateUpdater<string | null>>;
  setTriPrefs: Dispatch<StateUpdater<TriPrefs>>;
  sketching: { id: string; name: string; plane?: string; } | null;
  subdActiveRef: { current: boolean };
  tab: string;
  triPrefs: TriPrefs;
  triRef: { current: { on: boolean; attached: boolean; toggle: () => void; canToggle: () => boolean; menuEl: JSX.Element | null; dialogEl: JSX.Element | null; statusEl: JSX.Element | null; openSnap: () => void; } | null };
  ws: Workspace;
  /** Wizard controls the shell assigns right after its wizard hook is created (`Object.assign`); no call runs before then. */
  late: Partial<FeatureLate>;
}

export function useFeatureEditor(deps: FeatureDeps) {
  const { commands, cornerSelRef, ctxMenuRef, doc, draft, draftRef, editingId, editingIdRef, onPreviewResult, pickingPath, previewDiag, redraw, selectedId, setDraft, setEditingId, setLeftTab, setPicked, setPickingPath, setPreviewDiag, setPreviewHint, setProblemPoke, setRefSel, setSelectedId, setTriPrefs, sketching, subdActiveRef, tab, triPrefs, triRef, ws, late, measuring } = deps;
  // Sketch-session actions the shell wires once that hook has run; only handlers call them.
  const newFeatureRef = late.newFeatureRef as FeatureLate['newFeatureRef'];
  const offerJunction = late.offerJunction as FeatureLate['offerJunction'];
  const startEditing = late.startEditing as FeatureLate['startEditing'];
  const createFeature = late.createFeature as FeatureLate['createFeature'];
  const thickenIds = (id: string): string[] => thickenGroup(thickenMade.current, id);
  const docFeatures = (): Array<Record<string, unknown>> => (controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>;

  const editShapes = (() => {
    const ef = editingId && doc ? doc.features.find((f) => f.id === editingId) as unknown as { type?: string; sketch?: string } | undefined : undefined;
    if (!ef || (ef.type !== 'extrude' && ef.type !== 'revolve' && ef.type !== 'sheetCut') || !ef.sketch) return [];
    const sk = doc!.features.find((f) => f.id === ef.sketch);
    const all = sketchShapes(sk as never);
    // a thin wall can be made of open curves too: they are listed after the closed shapes
    const thin = !!thinOf({ ...ef, ...draft } as Record<string, unknown>);
    const chains = thin ? sketchOpenChains(sk as never).map((c, i) => ({ id: c.id, label: t('app.shape.chain', { n: i + 1, count: c.entityIds.length }), byDefault: true })) : [];
    // without `regions` the kernel extrudes by even-odd nesting (holes stay open): those are the boxes ticked by default (a thin wall uses every shape)
    const byDefault = new Set(thin ? all.map((sh) => sh.id) : defaultShapeIds(all));
    return [...all.map((sh, i) => {
      const parent = all.find((o) => o.id === sh.inside);
      const holes = all.filter((o) => o.inside === sh.id);
      // the projected-outline-plus-offset sketch gets plain names; other nestings say which shape they wrap or sit in
      const label = parent?.reference ? t('app.shape.insideOffset')
        : sh.reference && holes.length && !holes.every((h) => h.reference) ? t('app.shape.wall')
        : parent ? t('app.shape.insideShape', { m: all.indexOf(parent) + 1 })
        : holes.length ? t('app.shape.withHole', { n: i + 1, m: all.indexOf(holes[0]) + 1 })
        : t('app.shape.' + sh.kind, { n: i + 1, d: Math.round(sh.radius * 2 * 100) / 100, count: sh.entityIds.length });
      return { id: sh.id, label, byDefault: byDefault.has(sh.id) };
    }), ...chains];
  })();
  const editingFeature = editingId && doc ? (doc.features.find((f) => f.id === editingId) as unknown as Record<string, unknown> | undefined) ?? null : null;
  // An Undo (or a delete) can remove the very feature whose editor is open. The editor then has nothing to show ("No feature
  // selected.") and must not stand in for the feature tree: close it once the feature that was there is gone.
  const editorGone = useEditorGone(editingId, !!editingFeature, !!doc, () => {
    setEditingId(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null); setLeftTab('Features');
  });
  // An Extrude / Cut / Revolve of an open sketch (no thin wall): the editor shows a hint card with three ways out instead of the kernel's dead-end error.
  const openCard = editingFeature && (editingFeature.type === 'extrude' || editingFeature.type === 'revolve') && !thinOf({ ...editingFeature, ...draft })
    ? openProfile(doc, editingFeature.sketch) : null;
  useEffect(() => {
    const g = openCard?.gap;
    app.viewport?.highlightSketchGap(g && openCard ? openCard.sketchId : null, g?.a, g?.b);
    return () => app.viewport?.highlightSketchGap(null);
  }, [openCard?.sketchId, openCard?.gap?.a[0], openCard?.gap?.a[1], openCard?.gap?.b[0], openCard?.gap?.b[1], editingId]);
  // Click the shaded region of the sketch in the viewport to choose what an Extrude / Revolve uses (the same toggle as the Shapes list);
  // pointing at one lights its outline. The ref holds the current draft, so the hook installed below never goes stale.
  const regionRef = useRef<{ move(u: number, v: number | null): void; tap(u: number, v: number): boolean } | null>(null);
  // a Revolve being edited shows its axis line lit in the view (the Axis list names lines in words; this shows which one)
  const revAxis = (() => {
    const ef = editingFeature ? { ...editingFeature, ...draft } as { type?: string; sketch?: unknown; axis?: unknown } : null;
    return ef?.type === 'revolve' && typeof ef.sketch === 'string' && typeof ef.axis === 'string' ? { sketch: ef.sketch, axis: ef.axis } : null;
  })();
  const showAxis = () => app.viewport?.highlightSketchEntities(revAxis?.sketch ?? null, revAxis ? [revAxis.axis] : []);
  useEffect(() => {
    if (!revAxis) return;
    showAxis();
    return () => { app.viewport?.highlightSketchEntities(null, []); };
  }, [app.viewport, revAxis?.sketch, revAxis?.axis, doc]);
  regionRef.current = {
    move: (u, v) => {
      const ef = editingFeature as { sketch?: string } | null;
      const sk = ef?.sketch ? doc?.features.find((f) => f.id === ef.sketch) : null;
      const sh = v !== null && sk ? shapeAtPoint(sk as never, sketchShapes(sk as never), u, v) : null;
      if (!sh && revAxis) { showAxis(); return; }   // off a region: the revolve's axis stays lit
      app.viewport?.highlightSketchEntities(sh ? ef!.sketch! : null, sh?.entityIds ?? []);
    },
    tap: (u, v) => {
      const ef = editingFeature as { sketch?: string; regions?: string[] } | null;
      const sk = ef?.sketch ? doc?.features.find((f) => f.id === ef.sketch) : null;
      if (!ef || !sk || editShapes.length < 2) return false;
      const sh = shapeAtPoint(sk as never, sketchShapes(sk as never), u, v);
      if (!sh || !editShapes.some((x) => x.id === sh.id)) return false;
      const cur = (draft.regions !== undefined ? draft.regions : ef.regions) as string[] | null | undefined;
      const value = toggleRegion(editShapes.map((x) => x.id), cur, sh.id, editShapes.filter((x) => x.byDefault !== false).map((x) => x.id));
      if (value === undefined) return true;   // at least one stays
      setPicked({ path: 'regions', value });
      return true;
    },
  };
  const regionFrame = editShapes.length > 1 && editingFeature?.sketch ? controller.sketchFrameOf(String(editingFeature.sketch)) : null;
  useEffect(() => {
    if (!regionFrame) return;
    app.viewport?.setRegionPicker({ frame: regionFrame as never, move: (u, v) => regionRef.current?.move(u, v), tap: (u, v) => regionRef.current?.tap(u, v) ?? false });
    return () => { app.viewport?.setRegionPicker(null); app.viewport?.highlightSketchEntities(null, []); };
  }, [app.viewport, editingId, !!regionFrame]);
  // At rest (no editor, no sketch open): click inside a region of the newest sketch nothing has used yet, and that region lights up
  // with a strip offering Extrude / Cut of just it (Shapr3D's "tap a region, pull it"). A body in front of the sketch takes the click.
  const [restPick, setRestPick] = useState<RestRegion | null>(null);
  const restTarget = !editingId && !sketching && doc ? nextExtrudeTarget(doc.features as never, null) : null;
  const restSketch = restTarget ? doc!.features.find((f) => f.id === restTarget.sketchId) : null;
  const restFrame = restSketch ? controller.sketchFrameOf(restSketch.id) : null;
  const lastUp = useRef<{ x: number; y: number; box: DOMRect } | null>(null);
  const sketchingRef = useRef(false); sketchingRef.current = !!sketching;
  const openedView = useRef<ReturnType<Viewport['standardViewNow']>>(null);   // see firstView.ts
  useEffect(() => { if (editingId && newFeatureRef.current === editingId) openedView.current = app.viewport?.standardViewNow() ?? null; }, [editingId]);
  useEffect(() => {
    const up = (e: PointerEvent) => { if (e.target instanceof HTMLCanvasElement) lastUp.current = { x: e.clientX, y: e.clientY, box: e.target.getBoundingClientRect() }; };
    window.addEventListener('pointerup', up, true);
    return () => window.removeEventListener('pointerup', up, true);
  }, []);
  const restRef = useRef<{ move(u: number, v: number | null): void; tap(u: number, v: number): boolean } | null>(null);
  restRef.current = {
    move: (u, v) => {
      if (restPick || !restSketch || !restTarget) return;
      const r = v === null ? null : restRegionTarget(restSketch as never, restTarget.regions, u, v);
      app.viewport?.highlightSketchEntities(r ? restSketch.id : null, r?.entityIds ?? []);
    },
    tap: (u, v) => {
      const r = restSketch && restTarget ? restRegionTarget(restSketch as never, restTarget.regions, u, v) : null;
      if (!r || !lastUp.current) { if (restPick) { setRestPick(null); app.viewport?.highlightSketchEntities(null, []); } return false; }
      store.select([]);
      app.viewport?.highlightSketchEntities(restSketch!.id, r.entityIds);
      setRestPick({ ...r, sketchId: restSketch!.id, at: lastUp.current });
      return true;
    },
  };
  useEffect(() => {
    if (!restFrame || !app.viewport) return;
    app.viewport.setRegionPicker({ frame: restFrame as never, unoccluded: true, move: (u, v) => restRef.current?.move(u, v), tap: (u, v) => restRef.current?.tap(u, v) ?? false });
    return () => { app.viewport?.setRegionPicker(null); app.viewport?.highlightSketchEntities(null, []); setRestPick(null); };
  }, [app.viewport, restSketch?.id, !!restFrame, doc]);
  useEffect(() => { if (restPick && store.selection.value.length) { setRestPick(null); app.viewport?.highlightSketchEntities(null, []); } }, [store.selection.value]);
  const restStrip = restPick ? {
    at: restPick.at,
    items: [{ id: 'add-extrude', label: t('cmd.add-extrude'), enabled: true }, ...(controller.hasSolid() ? [{ id: 'add-cut', label: t('cmd.add-cut'), enabled: true }] : [])],
    run: (id: string) => {
      const p = restPick; setRestPick(null); app.viewport?.highlightSketchEntities(null, []);
      void late.addExtrude?.(id === 'add-cut' ? 'cut' : 'add', false, p.sketchId, p.regions);
    },
  } : null;
  const cutProblemNow = cutProblem(editingFeature ? { ...editingFeature, ...draft } : null, previewDiag?.d.roots ?? null);
  const editEff = editingFeature ? { ...editingFeature, ...draft } as Record<string, unknown> : null;
  const thinActions = {
    cutProblem: cutProblemNow,
    cutSide: cutProblemNow === 'miss' && editEff?.type === 'extrude' && typeof editEff.sketch === 'string' ? controller.cutSide(editEff.sketch, editEff.flip === true) : null,
    closeWithLine: (sketchId: string) => {
      const op = closeWithLineOp(doc, sketchId);
      if (op) void timed(() => controller.commit([op], 'closeProfile')).then(() => { redraw((n) => n + 1); if (editingId) { const ops = opsFromDraft(draft); if (ops.length) void controller.preview(ops).then((r) => setPreviewHint(r.ok ? null : (r.hint ?? null))); } });
    },
    joinGaps: (sketchId: string) => {
      const fix = joinGapsOp(doc, sketchId);
      if (fix) void timed(() => controller.commit([fix.op], 'joinGaps')).then(() => { redraw((n) => n + 1); if (editingId) { const ops = opsFromDraft(draft); if (ops.length) void controller.preview(ops).then((r) => setPreviewHint(r.ok ? null : (r.hint ?? null))); } });
    },
    addSketchAxis: async (sketchId: string, which: string): Promise<string | null> => {
      const sk = (doc?.features ?? []).find((f) => f.id === sketchId && f.type === 'sketch');
      if (!sk) return null;
      const r = withSketchAxisLine(sk as never, which);
      await timed(() => controller.commit([{ op: 'replace', id: sketchId, feature: r.sketch as never }], 'revolveAxis'));
      redraw((n) => n + 1);
      return r.axis;
    },
    asSurface: () => {
      if (!editingFeature) return;
      void timed(() => controller.commit([asSurfaceOp({ ...editingFeature, ...draft })], 'surfaceExtrude')).then(() => { setDraft({}); setPreviewHint(null); redraw((n) => n + 1); });
    },
    chainEdges: async (eff: Record<string, unknown>) => chainRefs(eff.edges, await controller.edgesBeforeCached(String(eff.id ?? ''))),
    faceRun: (faces: string[], beforeId?: string) => controller.faceRun(faces, beforeId),
    selectedFaces: () => faceNames(store.selection.value),
    blendOptions: (kind: 'fillet' | 'chamfer', picks: unknown[], beforeId?: string) => controller.blendOptions(kind, picks, beforeId),
    roundFace: async (face: string, beforeId: string) => {
      const edges = await controller.edgesBeforeCached(beforeId);
      return edges.some((e) => e.faces?.includes(face)) ? !notRound({ edges } as unknown as Parameters<typeof notRound>[0], face) : null;
    },
    marker: (id: string) => controller.markerOf(id),
    thickenSurfaces: (id: string) => thickenSurfaces(docFeatures(), thickenIds(id), {}),
    thickenLimit: async (id: string, draft: Record<string, unknown>) => {
      const probe = (v: number) => controller.tryOps(thickenTryOps(docFeatures(), thickenIds(id), draft, v));
      const box = controller.bodyBox();
      const big = box ? Math.hypot(...[0, 1, 2].map((i) => box.max[i] - box.min[i])) : 100;
      const now = Number(draft.thickness ?? docFeatures().find((f) => f.id === id)?.thickness ?? 1);
      const good = (await probe(now)).ok ? now : (await findThickness(probe, now)).value;
      return good === null ? null : findMax(probe, good, Math.max(big, good * 4));
    },
    view: { project: (at: readonly number[]) => app.viewport?.projectToClient(at) ?? null, onFrame: (fn: () => void) => app.viewport?.onFrame(fn) ?? (() => {}) },
    blendSides: (id: string) => { const s = controller.markerOf(id)?.sides; return Array.isArray(s) && s.length === 2 ? (s as number[]) : null; },
    blendSpan: (faces: string[]) => blendSpanFromFaces([controller.bodyFaces(), ...controller.surfaceMeshes()], faces[0], faces[1]),
  };
  const opsOne = (f: Record<string, unknown>, id: string, next0: Record<string, unknown>): EditOp[] => {
    const next = f.draftNew ? { ...next0, suppressed: null, draftNew: null } : next0;   // a draft loft (refused when made) becomes real with its first accepted edit
    // a field set to null is removed (`regions: null` means the default shapes again, a plain `set` cannot drop a field) and a changed type is replaced whole: see opsFromDraftFor
    return opsFromDraftFor(f, id, next);
  };
  // Threads made together (one Shift+T on several faces) are edited together: the draft goes to each of them. The group is read once per editor.
  const groupRef = useRef<{ id: string; ids: string[] } | null>(null);
  if (editingFeature?.type !== 'thread') groupRef.current = null;
  else if (groupRef.current?.id !== editingId) groupRef.current = { id: editingId!, ids: threadGroup((doc?.features ?? []) as unknown as Array<Record<string, unknown>>, editingId!) };
  const groupIds = groupRef.current?.ids ?? (editingId ? [editingId] : []);
  // A hole's threads (one per position) follow the hole editor's draft: added, replaced or removed with the hole's own ops.
  const holeWalls = editingFeature?.type === 'hole' && editingId ? holeWallFaces(editingId, controller.bodyEdges()) : [];
  const holeLinked = editingFeature?.type === 'hole' && editingId ? linkedThreads((doc?.features ?? []) as unknown as Array<Record<string, unknown>>, editingId) : [];
  const opsFromDraft = (next: Record<string, unknown>, thread?: HoleThread | null): EditOp[] => {
    if (!editingFeature) return [];
    const feats = (doc?.features ?? []) as unknown as Array<Record<string, unknown>>;
    if (editingFeature.type === 'boundarySurface' && editingId) return boundaryOps(editingFeature as unknown as Record<string, unknown>, editingId, next);
    if (editingFeature.type === 'thicken' && editingId) return thickenGroupOps(feats, thickenIds(editingId), next);
    const ops = editingFeature.type === 'thread' && groupIds.length > 1
      ? groupIds.flatMap((id) => { const f = feats.find((x) => x.id === id); return f ? opsOne(f, id, next) : []; })
      : opsOne(editingFeature, editingId!, next);
    const mv = editingFeature.type === 'loft' && Array.isArray(next.sketches) ? loftMoveAfter(feats as never, editingId!, next.sketches as string[]) : null;   // a loft picked a later sketch: it moves down after it
    if (mv) return [...ops, mv.op];
    return thread !== undefined && editingFeature.type === 'hole' ? [...ops, ...holeThreadEditOps(editingId!, holeLinked, thread, holeWalls)] : ops;
  };
  // Helix editor: "Add a wire along the helix" (HelixWirePanel). The options live per editor session; the ops are made on Done, in the helix's own add step.
  const hwRef = useRef<{ id: string | null; opts: WireOptions }>({ id: null, opts: DEFAULT_WIRE });
  const hwOpts: WireOptions = hwRef.current.id === editingId ? hwRef.current.opts : DEFAULT_WIRE;
  const setHw = (patch: Partial<WireOptions>): void => { hwRef.current = { id: editingId, opts: { ...hwOpts, ...patch } }; redraw((n) => n + 1); if (draftRef.current) onDraft(draftRef.current); };   // the preview follows the wire options too
  const isNewHelixNow = (): boolean => editingFeature?.type === 'helix' && !!editingId && (newFeatureRef.current === editingId || !!(editingFeature as { draftNew?: boolean }).draftNew);
  /** The radius and centre of the circle a helix is wound on, from its sketch in the document. */
  const helixCircle = (sketchId: unknown): { r: number; c: [number, number] } | null => {
    const sk = (doc?.features ?? []).find((f) => f.id === sketchId) as unknown as { points?: Array<{ id: string; x: number; y: number }>; entities?: Array<{ type: string; c?: string; r?: number }> } | undefined;
    const e = sk?.entities?.find((x) => x.type === 'circle'), pt = sk?.points?.find((q) => q.id === e?.c);
    return e && pt && typeof e.r === 'number' ? { r: e.r, c: [pt.x, pt.y] } : null;
  };
  /** The ops of the wire for the helix being edited, or why there are none. */
  const helixWireFor = (next: Record<string, unknown>): { ops: EditOp[] } | { error: string } => {
    const eff = { ...(editingFeature ?? {}), ...next } as Record<string, unknown>;
    const hwOpts: WireOptions = hwRef.current.id === editingId ? hwRef.current.opts : DEFAULT_WIRE;   // the latest choice, also right after a change
    const circ = helixCircle(eff.sketch);
    const shape = circ ? helixShape(eff, circ.r) : null;
    if (!circ || !shape) return { error: t('helixWire.warn.unknown') };
    const d = hwOpts.diameter ?? defaultWireDiameter(shape.pitch, shape.radius);
    const round = hwOpts.profile === 'circle' && hwOpts.result === 'solid';
    let plane = null;
    if (!round) {
      const fr = controller.lastFrameOf(String(eff.sketch));
      const h = fr ? helixData(eff, fr as never, circ.c, circ.r) : null;
      if (!h) return { error: t('helixWire.noCircle') };
      plane = normalPlane(h, hwOpts.at === 'end');
    }
    const [pl, sk, sw] = nextIds((doc?.features ?? []) as Array<{ id?: string }>, 3);
    return { ops: wireOps(hwOpts, String(editingId), d, plane, { plane: pl, sketch: sk, sweep: sw }, { plane: t('helixWire.plane'), sketch: t('helixWire.sketch'), sweep: t('helixWire.sweep') }) };
  };
  const onDraft = (next0: Record<string, unknown>, thread?: HoleThread | null) => {
    // a pattern whose count dropped loses the left-out copy numbers beyond its new last copy (the kernel refuses a number out of range)
    const keepSkip = editingFeature ? reconcileSkip({ ...editingFeature, ...next0 }) : null;
    const next = keepSkip ? { ...next0, ...keepSkip } : next0;
    setDraft(next); draftRef.current = next;
    // a fillet / chamfer with no edges left is the "pick edges" state, not a broken model: drop the preview instead of sending it to the kernel
    if (noRoundEdges(editingFeature?.type, next)) {
      void controller.cancelPreview(); setPreviewHint(null); setPreviewDiag(null); redraw((n) => n + 1);
      return;
    }
    const helixOps = opsFromDraft(next, thread);
    // a new helix with "Add a wire along the helix" ticked previews the wire as well (the same ops Done makes); a wire that cannot be made yet shows the helix alone
    const wire = isNewHelixNow() && hwRef.current.id === editingId && hwRef.current.opts.on ? helixWireFor(next) : null;
    const ops = wire && 'ops' in wire ? [...helixOps, ...wire.ops] : helixOps;
    // the draft is back to what the model already has (a radius typed 6, then 10 again): nothing to preview, and the view must go back to the model, not stay on the earlier preview
    if (!ops.length) { void controller.cancelPreview().then(() => redraw((n) => n + 1)); setPreviewHint(null); setPreviewDiag(null); return; }
    void controller.preview(ops).then(async (r) => {
      if (editingFeature?.type === 'boundarySurface' && editingId && !r.stale) {
        const st = boundaryStateFor(editingId), slots = toSlots({ ...editingFeature, ...next }), root = r.ok ? null : r.diagnosis?.roots[0];
        st.fault = root ? faultOf(slots, root.params) : null;
        const auto = root && tangencyRefused(root.code) ? [...st.auto].filter((k) => slots.continuity[k] === 'G1') : [];
        const touching = (flat: number[]) => slots.continuity.map((c, k) => (flat.includes(k) ? 'G0' : c));
        const flat = auto.length ? await keepTangent(async (rows) => (await controller.tryOps(boundaryOps(editingFeature, editingId, { ...next, continuity: touching(rows) }))).ok, auto) : null;
        if (draftRef.current !== next) return;   // changed while the sides were being tried: that preview answers
        if (flat?.length) {   // tangent sides the panel chose itself that cannot be made: touching, and their rows say so
          for (const k of flat) { st.auto.delete(k); st.fell.add(k); }
          st.fault = null;   // the retry is what the panel shows
          setHandleInject((x) => ({ seq: (x?.seq ?? 0) + 1, patch: { ...slots, continuity: touching(flat) } }));
          return;
        }
      }
      onPreviewResult(r);
      // a height typed past the tip: the field takes the number the model has, and the panel says why
      if (r.tip) { setPicked({ path: 'depth', value: r.tip.maxHeight, once: true }); setDraft({ ...next, depth: r.tip.maxHeight }); setPreviewHint(t('tip.limited', { h: String(Math.round(r.tip.maxHeight * 100) / 100) })); }
    });
  };
  const onConfirm = async (next: Record<string, unknown>, thread?: HoleThread | null) => {
    app.viewport?.highlightSketchEntities(null, []);
    if (noRoundEdges(editingFeature?.type, next)) { setPreviewHint(t('ui.editor.pickEdgesNote')); setPreviewDiag(null); return; }   // nothing to round yet: stay in the editor and say what to pick
    const ops = opsFromDraft(next, thread);
    if (editingFeature?.type === 'boundarySurface' && !toWire(toSlots({ ...editingFeature, ...next }))) { setPreviewHint(t('opt.boundary.incomplete')); return; }
    if (editingFeature?.type === 'thicken' && Array.isArray(next.surfaces) && !next.surfaces.length) { setPreviewHint(t('opt.thicken.noSurface')); return; }
    const moved = ops.find((o) => o.op === 'move' && o.id === editingId) as { to: number } | undefined;
    const movedAfter = moved ? (controller.document()?.features ?? [])[moved.to] : undefined;
    const hw = isNewHelixNow() && hwOpts.on ? helixWireFor(next) : null;
    if (hw && 'error' in hw) { setPreviewHint(hw.error); return; }
    if (hw && editingId) {
      // the helix and its wire in one step: one Undo takes back the helix with the wire, plane and profile made with it
      const r = await timed(() => controller.commitFoldedWithExtra(editingId, ops, hw.ops));
      if (!r.ok) {
        const rej = controller.rejection();
        setPreviewHint(t('helixWire.refused', { why: rej?.summary ?? (r.hints?.map((h) => h.hint).join('; ') || 'edit failed') }));
        if (rej) setPreviewDiag({ d: rej.diagnosis, fresh: newBreakage(rej.diagnosis, controller.diagnosis()) });
        setProblemPoke((n) => n + 1);
        redraw((n) => n + 1);
        return;
      }
    } else if (ops.length) {
      // a feature just made: its edits go into its add step, so one Undo takes back what was just made
      const fold = !!editingId && newFeatureRef.current === editingId && ops.every((o) => (o.op === 'set' || o.op === 'replace') && (o as { id?: string }).id === editingId) && !(editingFeature as { draftNew?: boolean } | null)?.draftNew;
      // the fold takes the add back for a moment: only when the edits are known to build (a refused edit must leave the feature, and the open panel, exactly as they were)
      const foldOk = fold && (await controller.preview(ops, 0)).ok;
      const r = await withoutUsedPicks(store, editingFeature?.type, () => timed(() => (foldOk ? controller.commitFoldedIntoAdd(editingId!, ops) : controller.commit(ops))));
      if (!r.ok) {
        // refused: the editor stays open on the same draft with the structured error and its hint (nothing is reverted or discarded silently)
        const rej = controller.rejection();
        setPreviewHint(rej?.summary ?? (r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed'));
        if (rej) setPreviewDiag({ d: rej.diagnosis, fresh: newBreakage(rej.diagnosis, controller.diagnosis()) });
        setProblemPoke((n) => n + 1);
        redraw((n) => n + 1);
        return;
      }
    }
    if (editingFeature) featureMemory.remember({ ...editingFeature, ...next });   // the options accepted here are the next feature's starting point
    setEditingId(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
    if (editingId && newFeatureRef.current === editingId) { newFeatureRef.current = null; offerJunction(editingId); frameFirstSolid(controller.document()?.features ?? [], editingId, () => app.viewport, { opened: openedView.current, busy: () => sketchingRef.current || editingIdRef.current !== null }); }
    if (movedAfter) store.notify(t('app.loft.moved', { name: featureLabel(controller.document(), movedAfter as never) }), 'info');
    if (editingId) setSelectedId(editingId);
    setLeftTab('Features');   // back to the history tree, with the feature you just edited selected
    redraw((n) => n + 1);
  };
  /** The refused edit's one-click fixes (suggested shell thickness, flip a cut that misses the body): they patch the draft, which previews again. */
  const diagFixes = () => {
    const root = previewDiag?.d.roots[0];
    if (!root || !editingFeature) return {};
    const r = editorFixes(root, editingFeature as never, draft);
    return { ...(r.message ? { message: r.message } : {}), fixes: r.fixes.map((f) => ({ key: f.key, label: f.label, run: () => setPicked({ path: f.path, value: f.value, once: true }) })) };
  };
  // a NEW fillet or chamfer (just made, or refused when made and kept as a draft) whose starting size is too big for its edges takes the largest size the kernel names, once, and says so
  const autoSized = useRef<string | null>(null);
  useEffect(() => {
    if (!editingId || autoSized.current === editingId) return;
    const root = previewDiag?.d.roots[0];
    const fix = editingFeature ? autoSizeFix(root, editingFeature as never, draft, newFeatureRef.current === editingId || !!(editingFeature as { draftNew?: boolean }).draftNew) : null;
    if (!fix || !root) return;
    autoSized.current = editingId;
    const from = (editingFeature as { radius?: number; distance?: number }).radius ?? (editingFeature as { distance?: number }).distance;
    setPicked({ path: fix.path, value: fix.value, once: true });
    const m = maxSizeOf(root.params);
    if (m) store.notify(t('diag.autoSize', { size: maxSizeText(m), from: String(from ?? '') }), 'info');
  }, [previewDiag, editingId]);
  /** The Hole editor's one-click fix: the largest counterbore depth / countersink diameter the kernel named for this hole. */
  const holeFix = () => {
    const root = previewDiag?.d.roots[0];
    const m = root && editingFeature ? maxSizeOf(root.params) : null;
    const f = m ? editorFixes(root, editingFeature as never, draft).fixes.find((x) => x.key === 'maxSize') : undefined;
    return m && f ? { note: t('diag.advice.maxSize', { size: maxSizeText(m) }), label: f.label, path: f.path, value: f.value } : null;
  };
  const selectFailed = (id: string) => { setSelectedId(id); if (!editingId) setLeftTab('Features'); };
  const onCancel = async () => {
    app.viewport?.highlightSketchEntities(null, []);
    await controller.cancelPreview();
    // a feature the command just made and the user never accepted goes away with its editor (the X on a NEW Fillet or Plane means "no feature"); the X on an edit of an existing one only closes it
    const isNew = !!editingId && newFeatureRef.current === editingId;
    if (isNew) newFeatureRef.current = null;
    // a feature never accepted goes away for good: when its add was the last step (a new feature, or a draft kept after a refusal) it is undone and forgotten, so neither
    // Ctrl+Z nor Redo after the X brings it back; otherwise (or if the undo was refused) it is removed with a step of its own
    const isDraft = !!(editingFeature as { draftNew?: boolean } | null)?.draftNew;
    if (editingId && (isNew || isDraft)) {
      const together = editingFeature?.type === 'thicken' ? thickenIds(editingId) : [editingId];   // Thickens made together go together
      if (together.includes(String(controller.document()?.features.at(-1)?.id))) await controller.undoAndForget();
      const left = together.filter((id) => controller.document()?.features.some((f) => f.id === id));
      if (left.length) await controller.deleteFeatures(left);
    }
    if (pickingPath === 'corners') { cornerSelRef.current = []; store.select([]); }   // the corners picked for a cancelled Corner must not feed the next command
    setEditingId(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
    setLeftTab('Features');
    redraw((n) => n + 1);
  };
  // ---- edge flange and hem editors: the two span points picked in the view, and the sketch that outlines the leg ----
  const spanPts = useRef<number[][]>([]);
  const flangeEff = (): Record<string, unknown> => {
    const eff: Record<string, unknown> = { ...(editingFeature ?? {}), ...draftRef.current };
    for (const k of Object.keys(eff)) if (eff[k] === null) delete eff[k];
    return eff;
  };
  /** The polylines of the edges the flange is picked on, as the body on screen has them (a pick names its two faces; a span of two points is its own line). */
  const flangeEdgeLines = (eff: Record<string, unknown>): number[][][] => {
    const edges = controller.bodyEdges();
    const out: number[][][] = [];
    for (const pk of Array.isArray(eff.edges) ? eff.edges as unknown[] : []) {
      const faces = (pk as { faces?: string[] } | null)?.faces;
      if (!faces) continue;
      for (const e of edges) if (e.pts && e.faces && faces.length === e.faces.length && faces.every((f) => e.faces!.includes(f))) out.push(e.pts);
    }
    return out;
  };
  flangeActions.current = editingId && editingFeature && (editingFeature.type === 'edgeFlange' || editingFeature.type === 'hem') ? {
    pickSpan: () => {
      if (pickingPath === 'span') { setPickingPath(null); spanPts.current = []; setSpanPicked(0); return; }
      spanPts.current = []; setSpanPicked(0); store.select([]); setPickingPath('span');
    },
    edgeLength: (eff) => {
      const sp = spanOf(eff, editingFeature.type === 'hem');
      if (sp.from && sp.to) return Math.hypot(sp.to[0] - sp.from[0], sp.to[1] - sp.from[1], sp.to[2] - sp.from[2]);
      const line = flangeEdgeLines(eff)[0];
      return line && line.length > 1 ? line.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - line[i][0], q[1] - line[i][1], q[2] - line[i][2]), 0) : null;
    },
    newSketch: () => void flangeSketch('new'),
    convert: () => void flangeSketch('convert'),
    editSketch: (sid) => void flangeSketch('edit', sid),
  } : null;
  useEffect(() => {   // while picking the span, a click in the view gives a point; the second one sets the span
    if (pickingPath !== 'span' || !app.viewport || !editingId) return;
    const hem = (editingFeature as { type?: string } | null)?.type === 'hem';
    app.viewport.setPickIntercept((_name, point) => {
      if (!point) return;
      const eff = flangeEff();
      let p: number[] = point;
      let best = Infinity;
      for (const line of flangeEdgeLines(eff)) {   // a click beside the picked edge lands on it
        const q = nearestOnPolyline(line, point);
        const d = q ? Math.hypot(q[0] - point[0], q[1] - point[1], q[2] - point[2]) : Infinity;
        if (q && d < best) { best = d; p = q; }
      }
      const pts = spanPts.current.length >= 2 ? [] : [...spanPts.current];
      pts.push(p);
      spanPts.current = pts;
      setSpanPicked(pts.length >= 2 ? 0 : pts.length);
      if (pts.length >= 2) {
        setHandleInject((x) => ({ seq: (x?.seq ?? 0) + 1, patch: patchSpanPoints(eff, pts[0], pts[1], hem) }));
        spanPts.current = []; setPickingPath(null);
      }
    });
    return () => { app.viewport?.setPickIntercept(null); setSpanPicked(0); spanPts.current = []; };
  }, [pickingPath, app.viewport, editingId]);
  // On the Motion tab a left-drag that starts on a part moves the mechanism: the part follows the cursor (the drivers do the moving), and Auto key keys it. A click
  // still selects, and the middle and right buttons still orbit. The document is read through a ref: a drag edits it (Auto key), which must not end the drag.
  const docNow = useRef(doc);
  docNow.current = doc;
  const hasDoc = !!doc;
  useEffect(() => {
    if (!app.viewport || tab !== 'Motion' || !hasDoc || sketching) return;
    const vp = app.viewport;
    let held: Promise<boolean> | null = null;
    vp.setPartDragHook({
      begin: (face, point) => {
        const d = docNow.current;
        const comp = face && d ? componentOfName(face, insertIds(d as never)) : null;
        if (!comp || !(motionState.drivers.value?.length) || !motionState.isMovable(comp)) return false;   // a fixed part still orbits
        held = motionState.beginDrag(comp, point);
        return true;
      },
      move: (x, y) => { void held?.then((ok) => { if (ok) void motionState.dragMove([x, y], (p) => vp.screenOf(p)); }); },
      end: () => { void held?.then(() => motionState.endDrag()); held = null; },
    });
    return () => { vp.setPartDragHook(null); motionState.endDrag(); };
  }, [app.viewport, tab, hasDoc, sketching]);
  /** Make the outline sketch of the open edge flange (`new`: the default leg as a rectangle; `convert`: the imported outline as lines and arcs) on a plane in the
   *  flange's own frame, put it before the flange, point the flange at it and open the sketcher; or (`edit`) apply the draft and open the flange's sketch. */
  const flangeSketch = async (kind: 'new' | 'convert' | 'edit', sid?: string): Promise<void> => {
    const fid = editingId, d = controller.document();
    if (!fid || !d || !editingFeature) return;
    const eff = flangeEff();
    if (kind === 'edit' && sid) {
      await onConfirm(draftRef.current);
      if (editingIdRef.current !== fid) startEditing(sid);
      return;
    }
    const at = d.features.findIndex((f) => f.id === fid);
    const prof = profileOf(eff);
    if (at < 0 || (kind === 'convert' && prof.kind !== 'inline')) return;
    const th = typeof (d.features.find((f) => f.type === 'sheetRules') as { thickness?: number } | undefined)?.thickness === 'number' ? (d.features.find((f) => f.type === 'sheetRules') as { thickness: number }).thickness : 2;
    const num = (v: unknown): number | null => (typeof v === 'number' && v > 0 ? v : typeof v === 'string' && Number.isFinite(+v) && +v > 0 ? +v : null);
    // a converted outline is as high as its outline; a new sketch starts from the default leg, as high as the Height field says
    const height = kind === 'convert' && prof.kind === 'inline' ? segBounds(prof.segs).maxH : num(eff.height) ?? 10 * th;
    const sp = spanOf(eff, false);
    let frame = null as ReturnType<typeof legFrame>;
    try {
      const g = legGeometry(await controller.sheetMetal(), fid, controller.bodyFaces());
      frame = g ? legFrame(g.leg, g.normal, g.tip, height, sp.from && sp.to ? [sp.to[0] - sp.from[0], sp.to[1] - sp.from[1], sp.to[2] - sp.from[2]] : null, sp.from) : null;
    } catch { frame = null; }
    const cands = outlineCandidates({ kind: kind === 'convert' ? 'convert' : 'new', eff, frame, seq: freeFeatureNumber(d), name: t('app.sheet.flange.sketchName'), planeName: t('app.sheet.flange.planeName'), height, width: sp.length !== undefined && num(sp.length) ? num(sp.length) : flangeActions.current?.edgeLength(eff) ?? null });
    if (cands.refused !== undefined) { store.notify(t('opt.sheet.leg.noConvertV', { by: String(cands.refused) }), 'warn'); return; }
    let chosen: { ops: EditOp[]; sketchId: string } | null = null;
    let firstFail = '';
    for (const pl of cands.plans) {   // the second candidate is the mirrored one (see flangeSketch.ts): tried only when the first does not build
      const ops: EditOp[] = [
        ...pl.add.map((feature, i) => ({ op: 'add', feature, index: at + i } as EditOp)),
        ...opsFromDraft({ ...draftRef.current, ...pl.patch }),
      ];
      const trial = await controller.preview(ops, 0);
      await controller.cancelPreview();
      if (trial.ok) {
        chosen = { ops, sketchId: pl.sketchId };
        if (pl.unpinned) {   // the direction is known: a flange on the whole edge goes back to no span, so its bend follows the outline
          const bare: EditOp[] = [...ops.slice(0, pl.add.length), ...opsFromDraft({ ...draftRef.current, ...pl.unpinned })];
          const again = await controller.preview(bare, 0);
          await controller.cancelPreview();
          if (again.ok) chosen = { ops: bare, sketchId: pl.sketchId };
        }
        break;
      }
      if (!firstFail) firstFail = controller.rejection()?.summary ?? trial.hint ?? '';
    }
    if (!chosen) { setPreviewHint(firstFail || t('app.sheet.flange.sketchFailed')); return; }
    const r = await timed(() => controller.commit(chosen!.ops));
    if (!r.ok) { setPreviewHint(controller.rejection()?.summary ?? (r.hints?.map((h) => h.hint).join('; ') || (r as { schemaError?: string }).schemaError || 'edit failed')); redraw((n) => n + 1); return; }
    setEditingId(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
    redraw((n) => n + 1);
    startEditing(chosen.sketchId);
    store.notify(t(frame ? 'app.sheet.flange.sketchOn' : 'app.sheet.flange.sketchFallback'), frame ? 'info' : 'warn');
  };
  // The Thread editor on the part: the threaded face lit, its length range bracketed, a length handle at the far end.
  // The face geometry is read once per editor (a modeled preview rebuilds the wall, which would change the reading).
  const threadFace = editingFeature?.type === 'thread' ? String(editingFeature.face ?? '') : '';
  const threadGeom = useRef<{ id: string; cyl: ReturnType<typeof cylinderOfFace>; ext: ReturnType<typeof faceExtent> } | null>(null);
  if (!threadFace) threadGeom.current = null;
  else if (threadGeom.current?.id !== editingId || (!threadGeom.current.cyl && controller.bodyEdges().length)) {
    const edges = controller.bodyEdges();
    threadGeom.current = { id: editingId!, cyl: cylinderOfFace(threadFace, edges), ext: faceExtent(threadFace, edges, controller.bodyFaces()) };
  }
  const threadCyl = threadGeom.current?.cyl ?? null;
  const threadExtent = threadGeom.current?.ext ?? null;
  const threadInternal = (controller.threadsNow() as Array<{ id?: string; internal?: boolean }>).find((x) => x.id === editingId)?.internal ?? (isHoleWall(threadFace) ? true : threadCyl?.internal);
  const threadEntry = threadFace ? (controller.threadsShown() as ThreadEntryLike[]).find((x) => x.id === editingId) : undefined;
  const [handleInject, setHandleInject] = useState<{ seq: number; patch: Record<string, unknown> } | null>(null);
  useEffect(() => { app.viewport?.setHighlight([...new Set([...hlNames(), ...(threadFace ? [threadFace] : [])])]); }, [threadFace, store.selection.value]);
  useEffect(() => { app.viewport?.setThreadFocus(threadFace ? editingId : null); return () => app.viewport?.setThreadFocus(null); }, [threadFace, editingId]);
  // The move / rotate ball (F10): see triball/useTriBall.tsx and docs/triball.md. While it is on, the contextual handles step aside.
  const tri = useTriBall({
    controller, store, viewport: () => app.viewport, selectedFeature: selectedId,
    commit: async (ops) => { const r = await timed(() => controller.commit(ops)); redraw((n) => n + 1); return r.ok; },
    editingId, sketching: !!sketching, prefs: triPrefs, onPrefs: setTriPrefs,
  });
  triRef.current = tri;
  // The Extrude / Cut card is open: one arrow on the preview sets the depth in the card's draft (handles/depthArrow.ts).
  const depthArrow: DepthArrowCtx | null = (() => {
    if (!editingFeature || editingFeature.type !== 'extrude' || !editingId || openCard) return null;
    const eff: Record<string, unknown> = { ...editingFeature, ...draft };
    for (const k of Object.keys(eff)) if (eff[k] === null) delete eff[k];
    const sk = doc?.features.find((f) => f.id === eff.sketch) as unknown as Record<string, unknown> | undefined;
    const frame = typeof eff.sketch === 'string' ? controller.sketchFrameOf(eff.sketch) : null;
    const centre = sk ? profileCentre(sk, eff.regions) : null;
    if (!frame || !centre) return null;
    return {
      id: editingId, op: eff.op === 'intersect' ? 'intersect' : eff.op === 'cut' ? 'cut' : 'add', end: typeof eff.end === 'string' ? eff.end : 'blind',
      depth: typeof eff.depth === 'number' ? eff.depth : null, flip: eff.flip === true, frame, centre, tipLimit: controller.tipLimit(editingId),
      autoOp: (eff.op === 'add' || eff.op === 'cut') && !thinOf(eff) && (sk?.plane as { kind?: string } | undefined)?.kind === 'face',   // drawn on a body's face
      ops: (patch) => opsFromDraft({ ...draft, ...patch }),
    };
  })();
  // Contextual handles (arrows and dots on the selection) and the right-click menu: see useHandles.tsx and docs/contextual-handles.md
  const sketchCommandsRef = useRef<Command[]>([]);   // filled further down, where the sketch's commands are built
  const commitHandleOps = async (ops: EditOp[]) => { const r = await timed(() => controller.commit(ops));; if (r && !r.ok) await controller.cancelPreview(); redraw((n) => n + 1); };
  // Edit SubD: a subdivision feature selected in the tree shows its cage and the card; the contextual handles stay off meanwhile
  const subdEdit = useSubdEdit({ controller, viewport: () => app.viewport, selectedId, commitInPlace: commitHandleOps, busy: !!sketching || !!editingId, onDone: () => setSelectedId(null) });
  subdActiveRef.current = subdEdit.active;
  // Freeform editor: the net of its face with the edits applied; a dragged point becomes an edit in the draft (the Control net command keeps the cage when it is on)
  useFreeformNet({ host: controller, vp: () => app.viewport, eff: editingFeature?.type === 'freeform' && !netStore.on.value ? { ...editingFeature, ...draft } : null, patch: (p) => setHandleInject((x) => ({ seq: (x?.seq ?? 0) + 1, patch: p })) });
  const aids = editingAids({ handles: ws.handles, selectionStrip: ws.selectionStrip !== false, livePull: livePullOn(ws), otherTool: tri.on || subdEdit.active, editing: !!editingId, measuring, stress: feaStore.state.value.open });
  const handles = useHandles({
    controller, store, viewport: () => app.viewport, commands, sketchCommands: () => sketchCommandsRef.current,
    create: (ops) => createFeature(ops),
    commitInPlace: commitHandleOps,
    editingId, selectedId, sketching: !!sketching, enabled: aids.handles, strip: aids.strip, restStrip,
    livePull: aids.livePull, frameMeter: ws.frameMeter === true, wasmUrl: () => platform.wasmUrl(),
    thread: threadEntry && editingId ? { id: editingId, entry: threadEntry, maxLength: threadExtent?.length ?? null, ops: (length) => opsFromDraft({ ...draft, length }) } : null,
    depthArrow,
    holePlace: editingFeature?.type === 'hole' && editingId && typeof editingFeature.face === 'string' && Array.isArray((draft.at ?? editingFeature.at)) && ((draft.at ?? editingFeature.at) as unknown[]).length === 3
      ? { id: editingId, face: String(editingFeature.face), at: ((draft.at ?? editingFeature.at) as number[]).map(Number) as [number, number, number], ops: (at) => opsFromDraft({ ...draft, at, around: null, alongAxis: null }) } : null,
    onDraftPatch: (patch) => setHandleInject((x) => ({ seq: (x?.seq ?? 0) + 1, patch })),
    restorePreview: () => { if (editingId) { const ops = opsFromDraft(draft); if (ops.length) void controller.preview(ops); } },
  });
  ctxMenuRef.current = handles.onContextMenu;
  // selectShapeFeature(id) (shapeSelect.ts): the catalog drop and commands select a shape so its size box shows at once
  useEffect(() => registerShapeSelect((id) => {
    store.select([]); setRefSel(null);
    setEditingId(null); setDraft({}); setPicked(null); setPickingPath(null); setPreviewHint(null);
    setSelectedId(id); setLeftTab('Features'); redraw((n) => n + 1);
  }), []);

  return {
    diagFixes,
    editShapes,
    editingFeature,
    editorGone,
    groupIds,
    handleInject,
    handles,
    helixCircle,
    holeFix,
    holeLinked,
    holeWalls,
    hwOpts,
    isNewHelixNow,
    onCancel,
    onConfirm,
    onDraft,
    openCard,
    selectFailed,
    setHw,
    sketchCommandsRef,
    subdEdit,
    thinActions,
    threadCyl,
    threadExtent,
    threadInternal,
    tri,
  };
}
