// The editor element: which feature or wizard editor is on screen (or the material editor), the problems and
// fixes list, the editing flags and the empty left-panel body. Extracted from main.tsx.
import { faultNames } from './boundarySlots';
import { onePerCode } from './thickenRules';
import { useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { MaterialChoice } from './MaterialEditor';
import type { JSX } from 'preact';
import type { BearingParams } from './bearing';
import type { ViewEdge } from './controller';
import type { BikeParams } from './bikeGear';
import type { BikeFrameParams } from './bikeFrame';
import type { CaseParams } from './case';
import type { PartDoc } from '@ck/part-model';
import type { FastenHole, HoleIndex } from './fastenHole';
import type { FastenerWizardState } from './fasteners';
import type { FrameParams } from './frame/frameLib';
import type { GearParams } from './gearData';
import type { Hidden } from './look';
import type { WireOptions } from './helixWire';
import type { ImpellerParams } from './impellerData';
import type { KnurlParams } from './knurl';
import type { KnurlOwner } from './knurlEdit';
import type { MeshRec } from './meshes/meshDoc';
import type { MeshSolidUi } from './meshes/useMeshSolid';
import type { HoleThread } from './holeThread';
import type { OpenProfile } from './thinRules';
import type { PluginSel } from './pluginRun';
import type { Diagnosis, DiagRoot } from './errorSummary';
import type { PropParams } from './propData';
import type { MarineParams } from './marineData';
import type { RefWorld } from './refHover';
import type { ScrewParams } from './screw';
import type { Draft3 } from './sketch3d/model';
import type { SpringParams } from './spring';
import type { FaceRunItem } from './FeatureOptions';
import type { BlendOptionsReply } from './optionRules';
import type { BlendSpan } from './procSurfaceRules';
import type { Cylinder, FaceExtent } from './threadData';
import type { TrayParams } from './tray';
import type { WasherParams } from './washer';
import { featureLabel } from './featureCreators';
import { tangentChainOn, edgeRuns } from './roundChain';
import { refLight } from './refHover';
import { LIST_PATHS } from './featureCommands';
import { PanelBoundary, FeatureEditor } from '@kit/ui';
import { Problem } from '@kit/ui';
import { DiagnosticsCard } from './DiagnosticsCard';
import { composeMessage } from './diagnosticsText';
import { PreviewTree } from './files/PreviewTree';
import { defaultWireDiameter, helixShape } from './helixWire';
import { HelixWirePanel } from './HelixWirePanel';
import { MaterialEditor } from './MaterialEditor';
import { HoleEditor } from './HoleEditor';
import { HelpButton } from './HelpButton';
import { optionsFor } from './FeatureOptions';
import { ThreadEditor } from './ThreadEditor';
import { GearEditor } from './GearEditor';
import { loadThreadPrefs } from './threadData';
import { flangeActions } from './sheet/flangeActions';
import { t } from './i18n';
import { problemDetails, withDetail } from './refusalDetail';
import { narrowTablet } from './layoutMode';
import { sketchShapes } from '@kit/sketch';
import { app, controller, lookStore, store } from './appContext';

export interface EditorViewDeps {
  applyMaterial: (c: MaterialChoice) => void;
  bearingEditor: JSX.Element | null;
  bearingWiz: { params: BearingParams; } | null;
  beforeRef: { current: { id: string; edges: ViewEdge[]; } | null };
  bikeEditor: JSX.Element | null;
  bikeWiz: { params: BikeParams; } | { frame: BikeFrameParams; } | null;
  caseEditor: JSX.Element | null;
  caseWiz: { params: CaseParams; } | null;
  closeMaterial: () => void;
  cornerHolesEdit: JSX.Element | null;
  cornerSelRef: { current: string[] };
  diagFixes: () => {};
  doc: PartDoc | null;
  draft: Record<string, unknown>;
  draftRef: { current: Record<string, unknown> };
  editComponent: (id: string) => void;
  editShapes: { id: string; label: string; byDefault: boolean; }[];
  editingFeature: Record<string, unknown> | null;
  editingId: string | null;
  editingIdRef: { current: string | null };
  editingMaterial: boolean;
  editorGone: boolean;
  fastenEditor: JSX.Element | null;
  fastenWiz: { pick: string; all: FastenHole[]; selected: FastenHole[]; pattern: FastenHole[]; ix: HoleIndex; } | null;
  fastenerEditor: JSX.Element | null;
  fastenerWiz: FastenerWizardState | null;
  fieldNow: (id: string | null, path: string) => unknown;
  frameEditor: JSX.Element | null;
  frameWiz: { params: FrameParams; editId: string | null; } | null;
  gearRec: { params: GearParams; roles: Record<string, string>; } | null;
  groupFaces: { id: string; face: string; dia: number | null; internal: boolean | undefined; }[] | null;
  handleInject: { seq: number; patch: Record<string, unknown>; } | null;
  helixCircle: (sketchId: unknown) => { r: number; c: [number, number]; } | null;
  hid: Hidden;
  holeEntry: { id?: string; face?: string; modeled?: boolean; } | undefined;
  holeFix: () => { note: string; label: string; path: string; value: unknown; } | null;
  holeLinked: Record<string, unknown>[];
  holeWallLength: number | null;
  hwOpts: WireOptions;
  impWiz: { params: ImpellerParams; roles: Record<string, string> | null; hubId?: string; } | null;
  impellerEditor: JSX.Element | null;
  isNewHelixNow: () => boolean;
  knurlEditor: JSX.Element | null;
  knurlWiz: { params: KnurlParams; reason: string | null; edit?: { owner: KnurlOwner; } | { cosmeticIndex: number; }; refusal?: string | null; } | null;
  lightRef: (r: unknown | null, group?: unknown[]) => void;
  meshEditor: JSX.Element | null;
  meshRec: MeshRec | undefined;
  meshSolid: MeshSolidUi;
  meshWiz: string | null;
  neutralHint: (h: string) => boolean;
  onCancel: () => Promise<void>;
  onConfirm: (next: Record<string, unknown>, thread?: HoleThread | null) => Promise<void>;
  onDraft: (next0: Record<string, unknown>, thread?: HoleThread | null) => void;
  onGearConfirm: (next: GearParams) => Promise<void>;
  onGearDraft: (next: GearParams) => void;
  openCard: OpenProfile | null;
  phone: boolean;
  pickQueueRef: { current: Promise<void> };
  picked: { path: string; value: unknown; once?: boolean; } | null;
  pickingPath: string | null;
  pluginEditor: JSX.Element | null;
  pluginWiz: { sel: PluginSel | null; } | null;
  previewDiag: { d: Diagnosis; fresh: DiagRoot[]; } | null;
  previewHint: string | null;
  previewIsChecking: boolean;
  problemPoke: number;
  propEditor: JSX.Element | null;
  propWiz: { params: PropParams; roles: Record<string, string> | null; hubId?: string; marine?: MarineParams; } | null;
  refWorld: () => RefWorld;
  screwEditor: JSX.Element | null;
  screwWiz: { params: ScrewParams; } | null;
  selectFailed: (id: string) => void;
  setHw: (patch: Partial<WireOptions>) => void;
  setPicked: Dispatch<StateUpdater<{ path: string; value: unknown; once?: boolean; } | null>>;
  setPickingPath: Dispatch<StateUpdater<string | null>>;
  setTreeHover: Dispatch<StateUpdater<string | null>>;
  sk3dEditor: JSX.Element | null;
  sk3dWiz: { editId: string | null; draft: Draft3; } | null;
  springEditor: JSX.Element | null;
  springWiz: { params: SpringParams; } | null;
  thinActions: { cutProblem: "nothing" | "miss" | null; cutSide: "toward" | "away" | "both" | null; closeWithLine: (sketchId: string) => void; joinGaps: (sketchId: string) => void; asSurface: () => void; addSketchAxis: (sketchId: string, which: string) => Promise<string | null>; chainEdges: (eff: Record<string, unknown>) => Promise<unknown[] | null>; faceRun: (faces: string[], beforeId?: string) => Promise<FaceRunItem[] | null>; selectedFaces: () => string[]; blendOptions: (kind: "fillet" | "chamfer", picks: unknown[], beforeId?: string) => Promise<BlendOptionsReply | null>; marker: (id: string) => Record<string, unknown> | null; blendSides: (id: string) => number[] | null; blendSpan: (faces: string[]) => BlendSpan | null; };
  threadCyl: Cylinder | null;
  threadExtent: FaceExtent | null;
  threadInternal: boolean | undefined;
  trayEditor: JSX.Element | null;
  trayWiz: { params: TrayParams; } | null;
  tree: JSX.Element;
  useMatColour: boolean;
  washerEditor: JSX.Element | null;
  washerWiz: { params: WasherParams; } | null;
}

export function useEditorView(deps: EditorViewDeps) {
  const { applyMaterial, bearingEditor, bearingWiz, beforeRef, bikeEditor, bikeWiz, caseEditor, caseWiz, closeMaterial, cornerHolesEdit, cornerSelRef, diagFixes, doc, draft, draftRef, editComponent, editShapes, editingFeature, editingId, editingIdRef, editingMaterial, editorGone, fastenEditor, fastenWiz, fastenerEditor, fastenerWiz, fieldNow, frameEditor, frameWiz, gearRec, groupFaces, handleInject, helixCircle, hid, holeEntry, holeFix, holeLinked, holeWallLength, hwOpts, impWiz, impellerEditor, isNewHelixNow, knurlEditor, knurlWiz, lightRef, meshEditor, meshRec, meshSolid, meshWiz, neutralHint, onCancel, onConfirm, onDraft, onGearConfirm, onGearDraft, openCard, phone, pickQueueRef, picked, pickingPath, pluginEditor, pluginWiz, previewDiag, previewHint, previewIsChecking, problemPoke, propEditor, propWiz, refWorld, screwEditor, screwWiz, selectFailed, setHw, setPicked, setPickingPath, setTreeHover, sk3dEditor, sk3dWiz, springEditor, springWiz, thinActions, threadCyl, threadExtent, threadInternal, trayEditor, trayWiz, tree, useMatColour, washerEditor, washerWiz } = deps;

  // what is wrong with the open editor, for every panel with a header (feature editors, wizards, gear, hole, thread...): one alert icon and flyout
  const editorProblems: Problem[] = (previewDiag ? (editingFeature?.type === 'thicken' ? onePerCode(previewDiag.d.roots) : previewDiag.d.roots).map((r) => { const m = composeMessage({ ...previewDiag.d, roots: [r] }, 'preview'); return { id: r.id + ':' + r.code, cause: faultNames(editingFeature?.type, withDetail(m.cause, r)), action: (r === previewDiag.d.roots[0] ? (diagFixes() as { message?: string }).message : undefined) ?? m.action, details: problemDetails(r.code, r.label && r.label !== r.id ? r.label : t('diag.summary.editor.thing'), r), ...(Array.isArray(r.params?.fields) ? { fields: (r.params!.fields as unknown[]).filter((f): f is string => typeof f === 'string') } : editingFeature?.type === 'thicken' ? { fields: ['thickness'] } : {}) }; }) : previewHint && !neutralHint(previewHint) ? [{ id: 'hint', cause: previewHint }] : []);
  const featureEditor = propEditor ? propEditor : impellerEditor ? impellerEditor : knurlEditor ? knurlEditor : screwEditor ? screwEditor : washerEditor ? washerEditor : fastenEditor ? fastenEditor : springEditor ? springEditor : caseEditor ? caseEditor : pluginEditor ? pluginEditor : trayEditor ? trayEditor : fastenerEditor ? fastenerEditor : bearingEditor ? bearingEditor : bikeEditor ? bikeEditor : frameEditor ? frameEditor : sk3dEditor ? sk3dEditor : meshSolid.panel ? meshSolid.panel : meshEditor ? meshEditor : gearRec ? (
    <GearEditor key={editingId} params={gearRec.params} name={String(editingFeature?.name ?? '').replace(/ profile$/, '')} onDraft={onGearDraft} onConfirm={onGearConfirm} onCancel={onCancel} hint={previewHint} />
  ) : editingFeature?.type === 'thread' ? (
    <ThreadEditor key={editingId} feature={editingFeature} extent={threadExtent} entryModeled={(controller.threadsNow() as Array<{ id?: string; modeled?: boolean }>).find((x) => x.id === editingId)?.modeled} modeledMs={loadThreadPrefs().modeledMs ?? null} inject={handleInject} onDraft={onDraft} onConfirm={onConfirm} onCancel={onCancel} hint={previewHint}
      loadStandards={() => controller.threadStandards()} loadSizes={(std) => controller.threadSizes(std)}
      group={groupFaces ?? undefined} warnings={store.featureWarnings.value}
      faceDiameter={threadCyl ? threadCyl.radius * 2 : null} internal={threadInternal} warning={editingId ? store.featureWarnings.value[editingId] ?? null : null} />
  ) : editingFeature?.type === 'hole' ? (
    <>
    {cornerHolesEdit}
    <HoleEditor key={editingId} feature={editingFeature} onDraft={onDraft} onConfirm={onConfirm} onCancel={onCancel} hint={previewHint} fix={holeFix()} linked={holeLinked} inject={handleInject} pickingPath={pickingPath} picked={picked} onPickRequest={(path) => { setPickingPath(pickingPath === path ? null : path); store.select([]); }}
      threads={{
        loadStandards: () => controller.threadStandards(), loadSizes: (std) => controller.threadSizes(std), wallLength: holeWallLength,
        entryModeled: holeEntry?.modeled, modeledMs: loadThreadPrefs().modeledMs ?? null, warning: holeEntry?.id ? store.featureWarnings.value[holeEntry.id] ?? null : null,
      }} />
    </>
  ) : (
    <FeatureEditor
      compact={phone}
      headExtra={editingFeature?.type ? <HelpButton topic={'feature:' + String(editingFeature.type)} /> : null}
      feature={(editingFeature as { draftNew?: boolean } | null)?.draftNew ? (({ suppressed: _s, ...rest }) => rest)(editingFeature as unknown as Record<string, unknown>) as never : editingFeature}
      onDraft={onDraft}
      onConfirm={onConfirm}
      onCancel={onCancel}
      onPickRequest={(path) => {
        if (LIST_PATHS.has(path)) {   // edge and face lists: add the selection now, then each pick adds or takes out until Done
          if (pickingPath === path) { setPickingPath(null); return; }
          const id = editingId, sel = store.selection.value, shown = controller.shownEdges();
          setPickingPath(path);
          pickQueueRef.current = pickQueueRef.current.then(async () => {
            const r = await controller.pickIntoList(id, path, () => fieldNow(id, path), () => [], sel, tangentChainOn(), true, shown).catch(() => null);
            if (r && editingIdRef.current === id) { draftRef.current = { ...draftRef.current, [path]: r.value }; setPicked({ path, value: r.value }); }
          });
          return;
        }
        if (path === 'span') { flangeActions.current?.pickSpan(); return; }   // the two points that bound a partial edge flange
        if (path === 'corners') {   // corners are vertices: switch the view to vertex picking and let each click add one
          if (pickingPath === path) { setPickingPath(null); return; }
          cornerSelRef.current = []; store.select([]); store.mode.value = 'vertex'; setPickingPath(path);
          return;
        }
        if (path === 'surfaces') {
          if (pickingPath === path) { setPickingPath(null); return; }
          store.mode.value = 'face'; store.select([]); setPickingPath(path); return;
        }
        if (path.startsWith('boundaries.')) { if (pickingPath === path) { setPickingPath(null); return; } store.mode.value = 'edge'; }
        setPickingPath(path); store.select([]);
      }}
      pickingPath={pickingPath}
      picked={picked}
      inject={handleInject}
      key={`${editingId}:${String(editingFeature?.type)}`}
      options={(a) => optionsFor(a, doc, thinActions, (r) => app.viewport?.setHoverPlane(r))}
      featureName={(id) => { const f = (doc?.features ?? []).find((x) => x.id === id); return f ? featureLabel(doc as never, f as never) : undefined; }}
      onChipHover={(r, g) => lightRef(r, g)}
      onRefHover={(_path, r) => lightRef(r)}
      refBroken={(_path, r) => { const l = refLight(r, refWorld()); return l.kind === 'none' && l.broken; }}
      edgeRuns={editingFeature?.type === 'fillet' || editingFeature?.type === 'chamfer' ? (edges) => edgeRuns(edges, beforeRef.current?.id === editingId ? beforeRef.current.edges : null, tangentChainOn()) : undefined}
      hint={openCard ? null : previewHint}
      problems={editorProblems}
      checking={previewIsChecking}
      openProblems={problemPoke}
      hintTone={previewHint && neutralHint(previewHint) ? 'neutral' : undefined}
      diag={previewDiag ? <DiagnosticsCard diagnosis={previewDiag.d} variant="editor" onSelect={selectFailed} onCancel={onCancel} {...diagFixes()} /> : null}
      okBlocked={previewDiag?.fresh.length ? t('diag.okBlocked') : null}
      shapes={editShapes}
      extra={isNewHelixNow() ? (() => {
        const eff = { ...(editingFeature ?? {}), ...draft } as Record<string, unknown>;
        const circ = helixCircle(eff.sketch);
        const shape = circ ? helixShape(eff, circ.r) : null;
        return <HelixWirePanel options={hwOpts} shape={shape} defaultDiameter={shape ? defaultWireDiameter(shape.pitch, shape.radius) : null} onChange={setHw} />;
      })() : editingFeature?.type === 'insertPart' && (editingFeature as { part?: unknown }).part && !(editingFeature as { draftNew?: boolean }).draftNew ? (
        <div class="fedit-extra">
          <button type="button" class="btn primary" data-action="edit-part-features" onClick={() => { const id = String(editingId); onCancel(); editComponent(id); }}>{t('asm.part.editPartBtn')}</button>
          <small>{t('asm.part.editPartHint', { name: String((editingFeature as { name?: string }).name ?? '') })}</small>
        </div>
      ) : null}
      onShapeHover={(id) => {
        const ef = editingFeature as { sketch?: string } | null;
        const sk = ef?.sketch ? doc?.features.find((f) => f.id === ef.sketch) : null;
        const shape = id && sk ? sketchShapes(sk as never).find((s) => s.id === id) : null;
        app.viewport?.highlightSketchEntities(shape ? ef!.sketch! : null, shape?.entityIds ?? []);
      }}
    />
  );
  const materialEditor = editingMaterial && doc ? (
    <MaterialEditor key="material" current={doc.material} useColour={useMatColour} onApply={applyMaterial} onCancel={closeMaterial}
      loadVolume={async () => { const m = controller.hasSolid() ? await controller.massProps() : null; return typeof m?.volume === 'number' ? m.volume : null; }} />
  ) : null;
  const editorRaw = materialEditor ?? featureEditor;
  const editor = editorRaw ? <PanelBoundary name="editor" resetKey={editingId}>{editorRaw}</PanelBoundary> : editorRaw;
  const editingNow = (editingId && !editorGone && editingFeature) || editingMaterial || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || caseWiz || pluginWiz || trayWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || (meshWiz && meshRec) || meshSolid.open;
  // On a desktop screen the editor of a feature (and the wizards) floats over the viewport as a card; the left panel keeps the tree. A phone and a narrow tablet keep one docked panel.
  const editorCard = !phone && !narrowTablet.value;
  const previewNodes = controller.previewTree();
  const leftBody = !doc ? <div class="empty">{t('app.left.empty')}</div>
    : editingNow && !editorCard ? editor : (
      <>
        {previewNodes ? <PreviewTree nodes={previewNodes} hiddenIds={hid.ids} onHover={setTreeHover} onShowAll={() => lookStore.showAll()}
          onSetHidden={(ids, hide) => { const h = lookStore.hidden.value; lookStore.hidden.value = { ...h, ids: hide ? [...new Set([...h.ids, ...ids])] : h.ids.filter((x) => !ids.includes(x)) }; }} /> : null}
        {tree}
      </>
    );

  return {
    editingNow,
    editor,
    editorCard,
    editorProblems,
    leftBody,
  };
}
