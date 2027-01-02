import type { BlendOptionsReply } from './optionRules';
import { isNewerPart, normalizePartFormat } from './partVersion';
import type { SolveReply, SweepReply } from '@kit/motion';
import { originalCandidates, originalsToHide, type LumpVolume } from './referenceBody';
import { type Session, type EditRecord, type EditOp, type EditResult, type PreviewResult, type ViewFrame, type ExportMeshReport } from '@ck/session';; import { quietPreview, type PreviewSlot } from './quietPreview'; import { undraft } from './undraft';
import { BODY_RULES, type PartDoc, type SketchFeature, type SketchSolverStatus } from '@ck/part-model';
import { vertexName, BODY, type Store } from '@kit/store';
import { bumpViewportContent } from './startContent';
import { SelModel } from './select/model';
import { blockedIssues, blockMessage, runProfile, withMould, type Issue, type ProfileList, type ProfileReport } from './designCheck';
import type { CheckPolicy } from './checkSettings';
import { importStepView, importSldprtView, importF3dView, type StepImportResult } from './files/stepImport';
import { previewStep, type StepPreviewResult } from './files/stepPreview';
import type { PreviewNode } from './files/stepPreviewMesh';
import { withDetail } from './refusalDetail';
import { sldprtAsPart, type SldprtPartResult } from './files/sldprtImport';
import { importSkpView, type SkpImportResult, type SkpLook, type SkpOrient } from './files/skpImport';
import { applyOpsLocal, saveThreadPrefs, warningsById, type ThreadRow, type ThreadStd } from './threadData';
import { buildFolder, frozenPart, FOLDER_TAG, type FolderFormat } from './folderExport';
import { bakedDoc, recordsInFaces, type FaceFact } from './exportKnurl';
import type { BakeCache } from './bakeCache';
import { queryContinuity, type ContReport, type Level } from './continuity';
import { isNetGrid, type NetGridData } from '@kit/viewport';
import { isRefusal, type FreeformSettings, type NetData, type NetRefusal } from './netEdit'; import { faceNetOf } from './netSource';
import { queryInterference, queryIntersection, queryMass, queryMeasure, sessionQuery, type FaceRunItem, type Interference, type IntersectionCheck } from './inspect/kernel';
import { keyOf, type LumpInfo } from './bodies';
import { namesBodies } from './bodyOps';
import { drawingQuery } from './drawing/kernel';
import type { DrawingQuery } from './drawing/layout';
import type { KernelMeasure } from './inspect/measure';
import type { MassRaw } from './inspect/mass';
import { t } from './i18n';
import { refWarner } from './refNotices';
import { offerTies, tieOffer } from './refTieOffer';
import { featureLabel } from './featureLabels';
import { Profiler, lastProfile, profileLine, PROFILE_NOTE_MS, recipeStamp, rememberBuild, startProgress, typicalBuild } from './regenProfile';
import { clampDepthOps, clampToTip, editsDraft, limitsOf, mayHaveTip, tipErrors, type Tip } from '@kit/viewdata';
import { refLabel, syncNameOps } from './featureCreators';
import { deleteOps, repairAnchor, rollbackCount as countOf, takeFileRollback, withRollbackInsert } from './treeActions';
import { detachDeleteOps, isValidFrame } from './frozenPose';
import { listPick } from './listPick';
import { fetchSurfaces, hasSurfaceFeatures, mergedView, surfaceNames, toViewSurfaces, withSurfaces } from './surfaceView';
import { withSmoothEdges, markSmoothEdges } from './smoothEdges';
import type { BodyMesh, ViewSurface } from '@kit/viewport';
import { readCurvatureBodies, type ExactCurvatureBody } from '../../../packages/viewport/src/analysis';   // the pure reader only: the controller does not load the WebGL viewport
import { openSheetEdges, withPartDefaults, type CosmeticKnurl, type InertiaFact } from '@kit/script';
import { previewChecking, previewRefused, previewRefusal } from './previewState'; import { previewLayers } from './previewLayers';
import { userReason, diagnose, summaryLine, composeMessage, diagnoseErrors as diagnoseErrorList, featureStatuses, type Diagnosis } from '@kit/viewdata';
import { setDocFields, type DocPatch } from './docFields';
import { cosmeticOnly, LABEL_BUSY_MS } from './cosmeticOps';
import { editSummaries, featureSigs, laterIds, summarize, type RefWarn } from './timelineDiff';
import { isSheetFeature, type SheetEntry } from './sheet/model';
import { onFoldFraction, setFoldFraction } from './sheet/foldFraction';
import { setFoldIssues } from './sheet/foldReport';
import './sheet/register';
import './pressPullType';
import { watchComponents, partMassProps, urdfKernelData, type AsmComponent, type AsmExtra, type UrdfKernelData } from './assembly/kernel';
import {
  breakComponentLinkOps, expandFlexibleSubassemblyMates, getLinkedComponentStatus, isSubassemblyFlexible, linkInsertedPartOps, setSubassemblyFlexibleOps, updateLinkedComponentsOps,
  type AvailableSourcesInput, type ExpandedMatesResult, type LinkedComponentRef, type LinkedComponentStatus,
} from './assembly/linkedComponents';
import type { ViewData } from './files/viewCache';
import { DocFontPool, type FontProblem, type FontResult } from './docFonts';
import { pinOf, readDocFonts, textFontsUsed, type DocFont, type FontSource } from './fonts';
import { cutBodySide, planeTouchesBox } from './extrudeOp';
import { evalExpr } from '@kit/ui';
import { scopeOf } from './variables';
import { defaultFlip, ensureTextOutlines, foldSolution, fromFeature, handleScale, movePoint, parseHandlePoint, pruneDimPlacement, pruneMarkOffsets, tangentFromHandle, withHandleShapes, withTangent, type Vec2, problemHint, refusedBy, toFeature, type SketchDraft, type TextOutlineData, type EquationResult, type EquationSpec } from '@kit/sketch';

/** The solved sketch a viewport draws while a sketch feature is open for editing. */
/** Why an export with its cosmetic knurls cut did not produce a file. */
export type BakeFailure = 'cancelled' | 'timeout' | 'failed';
/** The kernel tag the export copy with real knurl grooves is built on. */
const BAKE_TAG = 'knurl-export';

export interface SketchEditView {
  featureId: string;
  frame: ViewFrame;
  sketch: SketchFeature;
  status?: SketchSolverStatus;
  /** The kernel's tangent at every fit point of each spline of the sketch (`null`: the spline does not build), for the handles. */
  fitTangents?: Record<string, Array<[number, number]> | null>;
}

/** A point drag under way in the open sketch (see Controller.dragSketchPoint). */
interface SketchDrag {
  start: SketchDraft;
  status: SketchSolverStatus | null;
  view: SketchEditView | null;
  /** The last pinned draft sent to the solver, and its answer (null while it waits). */
  last: SketchDraft | null;
  lastResult: SketchPreview | null;
}

/** Result of a speculative sketch drag: `stale` when a newer drag superseded it. */
export interface SketchPreview {
  ok: boolean;
  stale?: boolean;
  view?: SketchEditView;
  hint?: string;
  status?: SketchSolverStatus;
  /** The kernel did not take the solve (it would shrink a curve to a point): nothing changed on screen. */
  refused?: boolean;
}


/** One edge as the kernel reports it: `key` is the persistent name the viewport selects by. */
export interface ViewEdge { key?: string; faces?: string[]; mid?: number[]; /** world-space polyline of the edge */ pts?: number[][]; /** its two faces meet without a crease (see smoothEdges.ts) */ smooth?: boolean; /** within 10 degrees (the Tangent edges layer) */ gentle?: boolean }

export interface ViewSink {
  setBody(b: unknown | null): void;
  setHighlight(n: string[]): void;
  setSketchEdit(v: SketchEditView | null): void;
  setThreads?(items: unknown[]): void;
  /** Light up the length range of the thread being edited (null clears it). */
  setThreadFocus?(id: string | null): void;
}

/** What the viewer is handed: the solid's view body plus the surface bodies. */
export type ShownBody = NonNullable<Awaited<ReturnType<Session['bodyForView']>>> & { surfaces?: ViewSurface[] };

export interface KernelFactory {
  open(doc: PartDoc): Promise<Session>;
  cancel?(): void;
}

/** One undoable change of the part's material, or (with `extra`) of a document field the session has no op for (the cosmetic knurls): no rebuild, ordered with the session's own steps. */
interface MaterialStep { at: number; before: unknown; after: unknown; extra?: string; /** several document fields changed in this one step (a plugin run: colours and its record) */ multi?: Array<{ key: string; before: unknown; after: unknown }>; /** undone and redone together with the edit step just before it, as one step for the user */ chain?: boolean }

/** Feature types whose regen carries warnings or markers the Session does not pass on: threads (markers, carry warnings) and patterns (copies that miss, stand apart or overlap). */
const hasExtras = (type: string | undefined): boolean => type === 'thread' || type === 'lpattern' || type === 'cpattern' || type === 'curvepattern';

/** With several bodies the kernel tags each face of the view with the index of its body: face id -> index. */
function lumpsOf(body: Record<string, unknown>): { faceLumps?: Record<string, number> } {
  const faces = body.faces as Array<{ id?: string; lump?: number }> | undefined;
  if (!faces?.some((f) => typeof f.lump === 'number')) return {};
  const faceLumps: Record<string, number> = {};
  for (const f of faces) if (typeof f.id === 'string' && typeof f.lump === 'number') faceLumps[f.id] = f.lump;
  return { faceLumps };
}

/** The kernel's body identity of a regen result (older kernels send none): the body index of each solid face and the name of each body. */
export function kernelBodies(body: unknown): { faceBody?: ArrayLike<number>; bodyNames?: Array<string | null> } {
  const b = body as { faceBody?: unknown; bodyNames?: unknown } | null;
  if (!b || !Array.isArray(b.faceBody) || !Array.isArray(b.bodyNames)) return {};
  return { faceBody: b.faceBody as number[], bodyNames: (b.bodyNames as unknown[]).map((n) => (typeof n === 'string' && n ? n : null)) };
}

/** JSON with the keys of every object in order, so two features that differ only in key order compare equal. */
const stableJson = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
let docIdSeq = 0;
/** Whether a reference warning of feature `id` that only says a face's position changed is quiet: the feature is a mate (its faces move with the parts by design). */
export const quietMatePosition = (features: ReadonlyArray<{ id: string; type?: string }>, id: string | undefined): boolean => features.find((f) => f.id === id)?.type === 'mate';

/** How long one feature of a Cell grid preview may run, in ms (the kernel stops it with booleanBudgetExceeded past this). */
const CELL_GRID_PREVIEW_MS = 8000;
export class Controller {
  private readonly store: Store;
  private readonly view: ViewSink;
  private readonly kernel: KernelFactory;
  private session: Session | null = null;
  private lastGood: PartDoc | null = null;
  private pendingCancel: (() => void) | null = null;
  private redoStack: Array<EditOp[] | MaterialStep | { patch: DocPatch; reason: string }> = [];
  /** The patch of each variables / configurations step by its record id, so redo can apply it again. */
  private docSteps = new Map<string, { patch: DocPatch; reason: string }>();
  /** The material set in the app (the session has no document-level op for it, like the part name); applied to `document()`. */
  private material: string | null = null;
  /** Material changes in order, each with how many session records existed when it was made, so undo and redo keep them in line with the session's. */
  private materialSteps: MaterialStep[] = [];
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private previewSeq = 0;
  /** The last preview that failed: its ops, the document it ran on and its reply. The same ops on the same document fail the same way, so they are not run again (a slow failing boolean cost a minute each time the editor asked). */
  private failedPreview: { key: string; reply: PreviewResult & { hint?: string; diagnosis?: Diagnosis | null } } | null = null;
  private previewWake: (() => void) | null = null;
  /** Rollback marker: id of the last feature that is on (`''` none, null = all). View only: the session has no op that sets the document's `rollback`. */
  private rollbackAnchor: string | null = null;
  private lastIds: string[] = [];
  /** A part name set in the app (the session cannot rename the document); applied to what `document()` returns. */
  private docName: string | null = null;
  /** Viewer-state fields kept in the document file that the session has no op for (the exploded view). Applied to `document()`; not a history step. */
  private docExtra: Record<string, unknown> = {};
  /** The kernel's `components[]` of the last regen of the document (id, dof, place), for the assembly panel. */
  private asmComponents: AsmComponent[] = [];
  /** The degrees-of-freedom report and rejected-mate details of the last regen (asked with `opts.dofReport`). */
  private asmExtra: AsmExtra = { report: null, errors: new Map() };

  /** The session hands out a deep copy of the document on every `document` read (1.4 MB of JSON for a 500-feature part, ~0.3 s each).
   *  One copy is kept until the session changes; callers get the same object and must not mutate it. */
  private readonly bakeCache: BakeCache | null;
  private snap: PartDoc | null = null;
  private sdoc(): PartDoc {
    if (!this.session) return this.cachedDoc!;   // the cached view is up and the kernel is still building the session
    return (this.snap ??= this.session.document);
  }
  private hasDoc(): boolean { return !!(this.session || this.cachedDoc); }

  constructor(deps: { store: Store; view: ViewSink; kernel: KernelFactory; /** where curated fonts come from (default: none, so a document with a curated font opens without it) */ fonts?: FontSource; /** size above which a user font travels as a subset (tests) */ fontEmbedMax?: number; /** results of the export bake, reused when the same part is exported again (default: none) */ bakeCache?: BakeCache }) {
    this.bakeCache = deps.bakeCache ?? null;
    this.store = deps.store;
    this.view = deps.view;
    this.kernel = deps.kernel;
    // the fold slider of the hinge editors: build the open editor's preview again at the new fraction
    onFoldFraction((f) => {
      void this.viewFoldFraction(f);
    });
    this.fontPool = new DocFontPool({ request: () => { const k = this.transport(); return k ? (m) => k.request(m) : null; }, source: deps.fonts ?? null, embedMax: deps.fontEmbedMax });
  }

  // ---- fonts of the document (docs/text.md, "Fonts") ----
  private readonly fontPool: DocFontPool;
  /** Fonts of the document that could not be loaded at the last open (the document still opens; its text reports textFontNotLoaded). */
  fontProblems: FontProblem[] = [];
  private reportFontProblems(ps: FontProblem[]): void {
    this.fontProblems = ps;
    for (const p of ps) this.store.notify(t('app.font.loadFailed', { name: p.name, reason: p.code + ': ' + p.message }), 'error');
  }
  private fontKernel: unknown = null;
  /** The pool's fonts are loaded into one kernel instance; a session on another one needs them loaded again. */
  private noteKernel(): void {
    const k = this.transport();
    if (k !== this.fontKernel) { this.fontPool.invalidate(); this.fontKernel = k; }
  }
  /** Load a font for the text tool: a curated one by id, or the bytes of a file / system font. The document's `fonts` field follows when a text entity uses it. */
  async addFont(src: { curated: string } | { bytes: Uint8Array; family: string; name: (hash: string) => string }): Promise<FontResult & { pin?: string }> {
    const r = 'curated' in src ? await this.fontPool.addCurated(src.curated) : await this.fontPool.addBytes(src.bytes, src.family, src.name);
    return r.ok ? { ...r, pin: this.fontPool.pinFor(r.name) } : r;
  }
  /** The loaded fonts (pool) with what the kernel said, and whether the document carries one only as a subset. */
  fontInfo(name: string): { loaded: boolean; subset: boolean; info?: ReturnType<DocFontPool['infoOf']>; pin?: string } {
    return { loaded: this.fontPool.has(name), subset: this.fontPool.isSubset(name), info: this.fontPool.infoOf(name), pin: this.fontPool.pinFor(name) };
  }
  /** Curated fonts a list of features names but the kernel does not hold yet (a script writes `font: 'barlow'`): fetched and loaded before the features build. */
  private async ensureFontsFor(features: unknown[] | undefined): Promise<void> {
    if (!features?.length) return;
    const ps = await this.fontPool.ensureFor(features);
    if (ps.length) this.reportFontProblems(ps);
  }

  /**
   * Open a part. With `opts.cached` (a view snapshot whose key and kernel build the caller has already matched to this document)
   * the stored view is shown at once and the real build runs in the background: `document()` answers from the recipe, every
   * change waits for the build (`whenReal`), and `store.cached` is true until it is done. Without it, this returns when the
   * part is built.
   */
  async load(doc: PartDoc, opts: { cached?: ViewData; /** no "Opened N features in s" timing notice: the caller gives its own (an import) */ quiet?: boolean;
    /** `cached` is a picture made without the kernel (a Python CAD import's preview), not a stored view of this part: when the real build fails it stays on screen and the caller says it is only a picture */ picture?: boolean } = {}): Promise<void> {
    this.store.busy.value = true;
    setFoldFraction(1);   // a new session builds folded; the fold slider follows
    try {
      normalizePartFormat(doc); const fromFile = takeFileRollback(doc); doc = fromFile.doc;
      if (isNewerPart(doc)) this.store.notify(t('app.notice.newerPart', { version: String((doc as { version?: unknown }).version) }), 'warn');
      if (this.realLoad) await this.whenReal();   // an earlier part is still being built in the background: it finishes first
      // the fonts travel in the file, not in the session's document (they would be copied with every edit and sent with every regen)
      // the reference meshes (an imported STL) are viewer-side data like the fonts: the kernel never needs them, and they can be megabytes
      const { fonts: docFonts, meshes: _meshes, allowedOverlaps: _overlaps, wireMesh: _wireMesh, textures: _textures, ...forKernel } = doc as PartDoc & { fonts?: unknown; meshes?: unknown; allowedOverlaps?: unknown; wireMesh?: unknown; textures?: unknown };
      const reset = () => {
        // viewer-state fields kept in the file: the exploded view and the drawing sheet
        this.documentId = `d${++docIdSeq}-${Math.random().toString(36).slice(2, 8)}`;
        this.docExtra = {}; this.extraRev++;
        for (const k of ['explode', 'drawing', 'script', 'scriptLang', 'scriptSig', 'appearance', 'faceAppearance', 'bodyNames', 'view', 'sources', 'cosmeticKnurls', 'meshes', 'underlays', 'pluginRuns', 'allowedOverlaps', 'wireMesh', 'textures', 'mechanism']) { const v = (doc as unknown as Record<string, unknown>)[k]; if (v) this.docExtra[k] = structuredClone(v); }
        this.rollbackAnchor = fromFile.anchor; this.rejected = null; this.lastIds = []; this.docName = null; this.material = null; this.materialSteps = []; this.redoStack = []; this.docSteps.clear();
        this.tipNoteV = null; this.limits = new Map();
        this.dropSketchSession();   // a sketch open on the old part has nothing to stand on in the new one
      };
      this.realFailure = null;
      if (opts.cached && this.showCached(doc, opts.cached, reset)) {
        const mine = ++this.loadSeq;
        const job = this.openReal(doc, forKernel as PartDoc, docFonts, mine, !!opts.quiet, !!opts.picture).finally(() => { if (this.realLoad === job) this.realLoad = null; });
        this.realLoad = job;
        return;   // the caller gets the part on screen; `settled()` is the real one
      }
      this.cachedDoc = null; this.store.cached.value = false;
      const own = this.beginJob('load', doc.features.length, doc);
      try {
        this.session = await this.ph('kernel', () => this.kernel.open(forKernel as PartDoc));
        this.snap = null;
        // a kernel instance starts with no fonts: the document's go in before anything is built (a kernel the pool has not seen: all again)
        this.noteKernel();
        this.reportFontProblems(await this.ph('fonts', () => this.fontPool.loadAll(readDocFonts(docFonts))));
        this.asmComponents = []; this.asmExtra = { report: null, errors: new Map() };
        watchComponents(this.session, (c, x) => { this.asmComponents = c; this.asmExtra = x; });
        this.session.forgetReplies?.();   // the warm-up regen of open() predates the watch: ask again so its components are seen
        reset();
        await this.hideReplacedOriginal(doc);
        await this.refresh();
      } finally { this.endJob(own, !!opts.quiet, true); }
    } finally {
      this.store.busy.value = false;
    }
    if (!opts.quiet) void this.noteBodyRules(doc, this.documentId);   // an older file: say if the current body rules would change it (it opens as it was made)
    await this.repairTip();   // a document saved past the tip opens with the height at the tip (once; an edit that still fails is left alone)
  }

  // ---- the cached view: a stored snapshot on screen while the kernel builds the real state ----
  /** The document while only the cached view is up (no session yet). */
  private cachedDoc: PartDoc | null = null;
  /** The background build that follows a cached open; null when there is none. */
  private realLoad: Promise<void> | null = null;
  private loadSeq = 0;
  /** True while the view on screen is a stored snapshot and the kernel has not finished building the real state. */
  isCached(): boolean { return this.store.cached.value; }
  /** Resolves when the real state is there (immediately when it already is). Never rejects: a failed build is reported by `load`'s notice. */
  settled(): Promise<void> { return this.realLoad ? this.whenReal() : Promise.resolve(); }
  /** Why the build behind the last cached open failed (the stored or preview view is then still on screen, with no model behind it); null when it did not. */
  private realFailure: string | null = null;
  realBuildFailure(): string | null { return this.session ? null : this.realFailure; }
  private whenReal(): Promise<void> { return (this.realLoad ?? Promise.resolve()).then(() => {}, () => {}); }

  /** Put the snapshot on screen. False (nothing shown) when it does not fit the document. */
  private showCached(doc: PartDoc, v: ViewData, reset: () => void): boolean {
    try {
      const body = (v.body ?? null) as ShownBody | null;
      const ids = new Set(doc.features.map((f) => f.id));
      if (v.status.some((x) => !ids.has(x.id)) || !Array.isArray((v.diag as Diagnosis | null)?.roots)) return false;   // a status for a feature the recipe does not have: not this document's
      this.session = null; this.snap = null;
      this.cachedDoc = doc;
      reset();
      this.lastIds = doc.features.map((f) => f.id);
      this.revision++;
      this.shown = body;
      this.lastFrames.clear();
      this.recordFrames(body);
      this.lastView = body ? withSmoothEdges(mergedView(body)) : null;
      this.importedOnScreen = false; bumpViewportContent();
      this.asmComponents = (v.components ?? []) as AsmComponent[]; this.asmExtra = { report: null, errors: new Map() };
      this.committedExtras = v.extras as { threads: unknown[]; warnings: unknown[] };
      this.lastErrors = v.errors as never;
      this.committedDiag = v.diag as Diagnosis;
      this.limits = new Map(v.limits);
      this.store.cached.value = true;
      this.show(body);
      this.applyExtras(this.committedExtras);
      this.store.featureStatus.value = v.status;
      return true;
    } catch {
      this.cachedDoc = null; this.store.cached.value = false;
      return false;
    }
  }

  /** The real build behind a cached open. Any failure leaves the cached view and says so. */
  /** A converted part holds its original solid next to the body its history rebuilds: when the rebuilt body is there and has the original's volume the
   *  original is hidden (viewer state), in every other case it stays visible. Only asks the kernel when the part has such an original. */
  private async hideReplacedOriginal(doc: PartDoc): Promise<void> {
    if (!originalCandidates(doc).length || !this.session) return;
    try {
      const m = await queryMass(this.session);
      const ids = originalsToHide(doc, (m?.bodies ?? []) as LumpVolume[]);
      if (ids.length) { this.docExtra.view = { ...((this.docExtra.view as object | undefined) ?? {}), hiddenBodies: ids }; this.extraRev++; }
    } catch { /* the original simply stays visible */ }
  }

  private async openReal(doc: PartDoc, forKernel: PartDoc, docFonts: unknown, mine: number, quiet = false, picture = false): Promise<void> {
    const own = this.beginJob('load', doc.features.length, doc);
    let failed = false;   // a failed load's time is not remembered as the typical build
    try {
      const s = await this.ph('kernel', () => this.kernel.open(forKernel));
      this.session = s;
      this.cachedDoc = null;
      this.snap = null;
      this.noteKernel();
      this.reportFontProblems(await this.fontPool.loadAll(readDocFonts(docFonts)));
      this.asmComponents = []; this.asmExtra = { report: null, errors: new Map() };
      watchComponents(s, (c, x) => { this.asmComponents = c; this.asmExtra = x; });
      s.forgetReplies?.();
      await this.hideReplacedOriginal(doc);
      await this.refresh();
      if (mine === this.loadSeq) this.store.cached.value = false;
      await this.repairTip();
    } catch (e) {
      failed = true;
      // the stored view (possibly one from another kernel build) is not this build's state: with the real build failed it goes, with its statuses, errors and counts
      // (a preview picture stays: the caller marks it as a picture, not a model, with the reason)
      if (this.store.cached.value && mine === this.loadSeq && !picture) this.dropCachedView();
      this.store.cached.value = false;
      { const f = this.openFailure(e); this.realFailure = f.text; this.store.notify(f.text, f.level); }
      throw e;
    } finally { this.endJob(own, failed || quiet, !failed); }
  }

  /** The stored view comes off the screen with everything it brought (statuses, errors, diagnosis, limits, warnings), after the real build failed. */
  private dropCachedView(): void {
    this.shown = null; this.lastView = null; this.lastFrames.clear(); this.show(null);
    this.lastErrors = []; this.committedDiag = diagnose([], []); this.limits = new Map();
    this.committedExtras = { threads: [], warnings: [] }; this.applyExtras(this.committedExtras);
    this.store.featureStatus.value = [];
    this.revision++; bumpViewportContent();
  }

  // ---- profiling: where the time of a load or a regeneration goes (see regenProfile.ts) ----
  private job: { prof: Profiler; prog: ReturnType<typeof startProgress>; stamp?: string; name?: string } | null = null;
  /** Starts a profiled job unless one is already running (an edit's refresh belongs to the edit); true when this call owns it. */
  private beginJob(kind: 'load' | 'edit' | 'rebuild', features: number, doc?: { name?: string; features: unknown }): boolean {
    if (this.job) return false;
    // a long load or rebuild remembers how long it took, so the next one can say "of about 9:00" (an edit's refresh is cached and short)
    const stamp = doc && kind !== 'edit' && features >= 200 ? recipeStamp(doc.features) : undefined;
    const name = doc?.name ?? '';
    const typical = stamp ? typicalBuild(stamp, name) : undefined;
    this.job = { prof: new Profiler(kind, features), prog: startProgress(features, 'kernel', 800, undefined, typical, true), ...(stamp ? { stamp, name } : {}) };
    return true;
  }
  /** `quiet`: the job ended in a refusal whose notice is on screen, or an import gives its own notice; a slow rebuild's "Rebuilt N features" line must not replace it. */
  private endJob(own: boolean, quiet = false, /** keep the time as the typical build of this recipe (not after a refusal or a failed load) */ remember = !quiet): void {
    if (!own || !this.job) return;
    const p = this.job.prof.finish();
    if (this.job.stamp && remember) rememberBuild(this.job.stamp, this.job.name ?? '', p.totalMs);
    this.job.prog.end(); this.job = null;
    lastProfile.value = p;
    // an empty part has nothing to report: the first blank part of a session carries the kernel's start-up time, and "Opened 0 features in 5.9 s" next to a restored 4-feature part is noise
    if (!quiet && p.features > 0 && p.totalMs >= PROFILE_NOTE_MS) this.store.notify(profileLine(t, p), 'info', undefined, { ttl: 8000 });
  }
  /** Times `f` as a phase of the running job (and shows it on the progress line); runs it plain when no job is running. */
  private ph<T>(phase: string, f: () => Promise<T>): Promise<T> {
    const j = this.job;
    if (!j) return f();
    j.prog.phase(phase);
    return j.prof.time(phase, f);
  }

  /** What the viewer shows now, for the snapshot a save keeps; null unless it is exactly the built state of the document
   *  (not a preview, not rolled back, not a cached view, no sketch open, nothing imported on top). */
  viewData(): ViewData | null {
    if (!this.session || this.isCached() || this.realLoad || this.store.busy.value) return null;
    if (this.rollbackCount() !== null || this.sketchOpen || this.importedOnScreen) return null;
    if (this.store.featureStatus.value.length !== this.sdoc().features.length) return null;
    return {
      body: this.shown,
      status: this.store.featureStatus.value,
      extras: this.committedExtras,
      errors: this.lastErrors,
      diag: this.committedDiag,
      limits: [...this.limits],
      components: this.asmComponents,
    };
  }

  /** The kernel transport the open session talks to (null for a session that has none, e.g. a test double). */
  private transport(): { request(m: Record<string, unknown>): Promise<{ ok?: boolean; trap?: string; error?: unknown; result?: unknown }> } | null {
    const k = (this.session as unknown as { kernel?: { request?: unknown } } | null)?.kernel;
    return k && typeof k.request === 'function' ? (k as never) : null;
  }
  /** The kernel transport for Convert mesh to solid (meshes/useMeshSolid.ts), which runs on a preview tag of its own and never touches the
   *  document's; null without a session. Waits for a part that is still being built. */
  async meshSolidKernel(): Promise<{ request(m: Record<string, unknown>): Promise<{ ok?: boolean; trap?: string; error?: unknown; result?: unknown }> } | null> {
    if (this.realLoad) await this.whenReal();
    return this.transport();
  }
  /**
   * Whether a document written under older body rules (no `bodyRules`, or fewer than the kernel's) would build with different bodies under the
   * current ones. The document itself always builds as it was made; this only tells the user an update would change it. Two scratch builds on
   * their own tags: the open document and the view are untouched. False when the document has no combine feature (the rules only touch those),
   * is already current, or either build fails.
   */
  async bodyRulesWouldChange(doc: PartDoc): Promise<boolean> {
    const rules = (doc as { bodyRules?: unknown }).bodyRules;
    if (typeof rules === 'number' && rules >= BODY_RULES) return false;
    if (!doc.features.some((f) => f.type === 'combine' || f.type === 'bodyBoolean')) return false;
    const { fonts: _fonts, meshes: _meshes, ...plain } = doc as PartDoc & { fonts?: unknown; meshes?: unknown };
    // a session of its own per build: the kernel reads `bodyRules` when it opens a document (a scratch regen request does not carry it over)
    const sig = async (part: PartDoc): Promise<string | null> => {
      const s = await this.kernel.open(part);
      try {
        const b = await s.bodyForView() as unknown as { faces?: Array<{ id?: string }>; faceBody?: unknown; bodyNames?: unknown } | null;
        if ((await s.regenReport()).errors.length) return null;
        return JSON.stringify([b?.faces?.map((f) => f.id).sort() ?? null, b?.faceBody ?? null, b?.bodyNames ?? null]);
      } finally { await s.close().catch(() => {}); }
    };
    try {
      const older = await sig({ ...plain } as PartDoc);
      const newer = await sig({ ...plain, bodyRules: BODY_RULES } as PartDoc);
      return older !== null && newer !== null && older !== newer;
    } catch { return false; }
  }

  /** Tell the user, once per load, that updating an older document to the current body rules would change its bodies; the notice offers the update. */
  private async noteBodyRules(doc: PartDoc, docId: string): Promise<void> {
    if (doc.features.length > 400) return;   // a big import is not built twice more just for a hint
    if (!(await this.bodyRulesWouldChange(doc))) return;
    if (this.documentId !== docId) return;   // another document was opened meanwhile
    this.store.notify(t('app.notice.oldBodyRules'), 'info', { label: t('app.oldBodyRules.updateButton'), run: async () => {
      const cur = this.document();
      if (cur) await this.load({ ...cur, bodyRules: BODY_RULES } as PartDoc, { quiet: true });
    } } as never);
  }

  /** Whether `scratchBuild` can run (a script run uses it for the batched path). */
  canScratchBuild(): boolean { return this.transport() !== null; }
  private scratchTag = `script-${Math.random().toString(36).slice(2, 8)}`;
  /**
   * Build `doc` on a scratch kernel state of its own: the open document, its history, the view and the store are untouched.
   * Without `view` the kernel skips tessellation, edge extraction and the mesh reply (`noView`), so only the errors come back;
   * with `view` the body comes too, for a script's selectors. The kernel's regen cache is keyed by the document, so a later
   * `load` of the same list finds it built. The document is completed with the defaults a loaded part has (the kernel's cache key
   * covers the material and the variables), or the later load would not find what was built here.
   */
  async scratchBuild(doc: PartDoc, view: boolean, tag: string = this.scratchTag): Promise<{ errors: Array<[string, { code?: string; message?: string }]>; warnings?: Array<[string, { code?: string; params?: Record<string, unknown> }]>; geometry?: { mesh: ReturnType<Controller['bodyFaces']>; edges: ViewEdge[]; openEdges?: ViewEdge[]; box: { min: number[]; max: number[] } | null; faceLumps?: Record<string, number> } }> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k) throw new Error('no kernel');
    await this.ensureFontsFor(doc.features);
    const { fonts: _fonts, ...plain } = doc as PartDoc & { fonts?: unknown };
    const r = await k.request({ type: 'regen', tag, part: withPartDefaults('script', plain), ...(view ? {} : { opts: { noView: true } }) });
    if (r.trap || !r.ok || !r.result) throw new Error(r.trap ?? (typeof r.error === 'string' ? r.error : 'regen failed'));
    const res = r.result as { errors?: Array<[string, { code?: string; message?: string }]>; warnings?: Array<[string, { code?: string; params?: Record<string, unknown> }]>; body?: Record<string, unknown> | null; surfaces?: unknown };
    const errors = res.errors ?? [];
    const warnings = res.warnings ?? [];
    if (!view) return { errors, warnings };
    const body = res.body ?? null;
    // the open edges of the sheets, apart (a script's fillNSided finds its loop there; the edge facts and selectors stay those of the solid)
    const sheet = openSheetEdges(res.surfaces) as unknown as ViewEdge[];
    if (!body) return { errors, warnings, geometry: { mesh: null, edges: [], box: null, openEdges: sheet } };
    const { meshFromBody } = await import('@ck/mesh');
    const mesh = meshFromBody(body as Parameters<typeof meshFromBody>[0]) as unknown as ReturnType<Controller['bodyFaces']>;
    return { errors, warnings, geometry: { mesh: mesh && mesh.positions.length > 0 ? mesh : null, edges: (body.edges as ViewEdge[] | undefined) ?? [], openEdges: sheet, box: (body.box as { min: number[]; max: number[] } | undefined) ?? null, ...lumpsOf(body) } };
  }
  /**
   * The geometry of a folder export: `doc` (the open document cut down to the folder's bodies, see folderExport.ts) built on a scratch
   * tag and read back as STEP text, volume, lump count and display mesh, or as the frozen part that holds that STEP. Nothing of the
   * open document, its history or the view changes. With `bake` the cosmetic knurls whose cylinder the folder holds are cut as real grooves
   * in that scratch copy first (`baked` says how many); a failed, cancelled or timed-out cut comes back as `bake` and writes nothing.
   */
  async folderBuild(doc: PartDoc, source: PartDoc, name: string, format: FolderFormat, bake?: { recs: CosmeticKnurl[]; seconds: number; /** asked once the folder is known to hold `count` of the knurls (the busy overlay is down meanwhile); without it they are cut */ confirm?(count: number): Promise<'include' | 'plain' | 'cancel'> }): Promise<{ ok: true; data: string | { positions: ArrayLike<number> }; volume: number; solids: number; baked: number; /** the folder holds knurls that were chosen not to be cut */ left: number } | { ok: false; message: string; bake?: { reason: BakeFailure } }> {
    const k = this.transport();
    if (!k) return { ok: false, message: 'no kernel' };
    let built;
    try { built = await this.scratchBuild(doc, true, FOLDER_TAG); } catch (e) { return { ok: false, message: (e as Error).message }; }
    if (built.errors.length) return { ok: false, message: `the folder's bodies could not be rebuilt (${built.errors[0][0]}: ${built.errors[0][1].message ?? built.errors[0][1].code ?? 'error'})` };
    let baked = 0, left = 0;
    if (bake?.recs.length) {
      // the knurls this folder holds (the cylinder is on one of its bodies); a knurl of a body left out is not part of this file
      const names = (built.geometry?.mesh as { faceIds?: string[] } | null | undefined)?.faceIds ?? [];
      const d = names.length ? await k.request({ type: 'describe', tag: FOLDER_TAG, names }) : null;
      const items = (d?.ok ? (d.result as { items?: FaceFact[] } | undefined)?.items : undefined) ?? [];
      const mine = recordsInFaces(bake.recs, items);
      let go: 'include' | 'plain' | 'cancel' = 'include';
      if (mine.length && bake.confirm) {
        const was = this.store.busy.value;
        this.store.busy.value = false;
        try { go = await bake.confirm(mine.length); } finally { this.store.busy.value = was; }
      }
      if (go === 'cancel') return { ok: false, message: 'cancelled', bake: { reason: 'cancelled' } };
      if (go === 'plain') left = mine.length;
      else if (mine.length) {
        const plain = await k.request({ type: 'massProps', tag: FOLDER_TAG });
        const pv = (plain.result as { volume?: unknown } | undefined)?.volume;
        const r = await this.bakeScratch(bakedDoc(doc, mine, null), mine.length, FOLDER_TAG, typeof pv === 'number' ? pv : null, true, bake.seconds);
        if (!r.ok) return { ok: false, message: r.message, bake: { reason: r.reason } };
        built = r.data;
        baked = mine.length;
      }
    }
    const r = await buildFolder(k, name, built.geometry?.mesh ?? null);
    if (!r.ok) return r;
    const { step, volume, solids, mesh } = r.build;
    if (format === 'step') return { ok: true, data: step, volume, solids, baked, left };
    if (format === 'stl') return mesh ? { ok: true, data: mesh, volume, solids, baked, left } : { ok: false, message: "the folder's bodies have no triangles" };
    const f = await frozenPart(k, source, name, r.build);
    return f.ok ? { ok: true, data: JSON.stringify(f.part, null, 1), volume, solids, baked, left } : f;
  }

  /**
   * Run `work` with the busy overlay, ended by the overlay's Cancel or by the time limit (`seconds`); a limit that runs out restarts the kernel as
   * Cancel does, since a cut in the worker cannot be stopped any other way.
   */
  private async limited<T>(seconds: number, work: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; reason: 'cancelled' | 'timeout' }> {
    const was = this.store.busy.value;
    this.store.busy.value = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const run = work();
      run.catch(() => { /* the race below reports it, or a cancelled run's late failure is of no interest */ });
      const value = await Promise.race([
        run,
        new Promise<never>((_, reject) => { this.pendingCancel = () => reject(new Error('cancelled')); }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), seconds * 1000); }),
      ]);
      return { ok: true, value };
    } catch (e) {
      const m = (e as Error).message;
      if (m === 'cancelled') return { ok: false, reason: 'cancelled' };
      if (m === 'timeout') { this.pendingCancel = null; await this.cancel(); return { ok: false, reason: 'timeout' }; }
      throw e;
    } finally {
      clearTimeout(timer);
      this.pendingCancel = null;
      this.store.busy.value = was;
    }
  }

  /** Build the baked copy `doc` (cosmetic knurls cut) on scratch tag `tag`: errors, an empty result or a solid no smaller than `plainVolume` (the cut found nothing to cut) are failures. */
  private async bakeScratch(doc: PartDoc, count: number, tag: string, plainVolume: number | null, view: boolean, seconds: number): Promise<{ ok: true; data: Awaited<ReturnType<Controller['scratchBuild']>> } | { ok: false; reason: BakeFailure; message: string }> {
    const k = this.transport();
    if (!k) return { ok: false, reason: 'failed', message: 'no kernel' };
    let r;
    try {
      r = await this.limited(seconds, async () => {
        const built = await this.scratchBuild(doc, view, tag);
        if (built.errors.length) throw new Error(`${built.errors[0][0]}: ${built.errors[0][1].message ?? built.errors[0][1].code ?? 'error'}`);
        const m = await k.request({ type: 'massProps', tag });
        const v = m.ok ? (m.result as { volume?: unknown } | undefined)?.volume : undefined;
        if (typeof v !== 'number' || !(v > 0)) throw new Error('the solid with the grooves has no volume');
        if (plainVolume !== null && !(v < plainVolume)) throw new Error(`the ${count} knurl cut(s) removed nothing from the solid`);
        // a solid the kernel calls invalid can still be written out as STEP, and then not read back: never offered as the export
        const ok = await k.request({ type: 'validate', tag });
        const check = ok.ok ? (ok.result as { ok?: boolean; issues?: Array<{ code: string }> } | undefined) : undefined;
        if (check && check.ok === false) throw new Error(`the solid with the grooves is not valid (${check.issues?.[0]?.code ?? 'invalid'})`);
        return built;
      });
    } catch (e) { return { ok: false, reason: 'failed', message: (e as Error).message.replace(/^knurl\(\): /, '') }; }
    if (!r.ok) return { ok: false, reason: r.reason, message: r.reason === 'timeout' ? `the cutting took more than ${seconds} s` : 'cancelled' };
    return { ok: true, data: r.value };
  }

  /**
   * The open document with its cosmetic knurls cut as real grooves, built on a scratch tag, read back as STEP text or as the display mesh. The open
   * document, its history, undo stack and the view are not touched. A cut that fails, is cancelled or runs past `seconds` comes back as `ok: false`
   * (the caller offers the plain export); nothing is ever written from a half-baked copy.
   */
  async bakeBuild(recs: CosmeticKnurl[], want: 'step' | 'mesh', seconds: number): Promise<{ ok: true; step?: string; mesh?: { positions: ArrayLike<number> }; baked: number; /** the result of an earlier identical bake: the kernel was not asked to cut again */ cached?: boolean } | { ok: false; reason: BakeFailure; message: string }> {
    if (this.realLoad) await this.whenReal();
    const d = this.document();
    if (!d || !this.transport()) return { ok: false, reason: 'failed', message: 'no kernel' };
    const k = this.transport()!;
    let doc: PartDoc;
    try { doc = bakedDoc(d, recs, this.rollbackCount()); } catch (e) { return { ok: false, reason: 'failed', message: (e as Error).message.replace(/^knurl\(\): /, '') }; }
    // the same scratch document, wanted the same way, on the same kernel build: the result of the earlier cut
    const key = await this.bakeCache?.key(doc, want).catch(() => null) ?? null;
    const hit = key ? await this.bakeCache!.get(key) : null;
    if (hit?.step && want === 'step') return { ok: true, step: hit.step, baked: recs.length, cached: true };
    if (hit?.mesh && want === 'mesh') return { ok: true, mesh: hit.mesh, baked: recs.length, cached: true };
    const plain = (await this.massProps().catch(() => null))?.volume;
    const r = await this.bakeScratch(doc, recs.length, BAKE_TAG, typeof plain === 'number' ? plain : null, want === 'mesh', seconds);
    try {
      if (!r.ok) return r;
      if (want === 'mesh') {
        const mesh = r.data.geometry?.mesh;
        if (!mesh) return { ok: false, reason: 'failed', message: 'the solid with the grooves has no triangles' };
        // only a bake that passed every check is kept (a failure or a time-out returned above)
        if (key) await this.bakeCache!.put(key, { mesh: { positions: Float32Array.from(mesh.positions as ArrayLike<number>) } });
        return { ok: true, mesh, baked: recs.length };
      }
      const out = await k.request({ type: 'step', tag: BAKE_TAG, name: d.name });
      if (!out.ok || typeof out.result !== 'string' || !out.result.includes('ISO-10303-21')) return { ok: false, reason: 'failed', message: 'the kernel could not write the solid with the grooves as STEP' };
      // the kernel can write a STEP of a cut it calls valid that it cannot read back (a round pyramid has done it): read it into a scratch tag first
      const back = await k.request({ type: 'importStep', tag: `${BAKE_TAG}-check`, name: d.name, data: out.result });
      const bad = !back.ok ? 'import failed' : ((back.result as { errors?: Array<[string, { code?: string }]> } | undefined)?.errors ?? [])[0]?.[1]?.code;
      void this.scratchRelease(`${BAKE_TAG}-check`);
      if (bad) return { ok: false, reason: 'failed', message: `the STEP of the solid with the grooves does not read back (${bad})` };
      if (key) await this.bakeCache!.put(key, { step: out.result });
      return { ok: true, step: out.result, baked: recs.length };
    } finally { void this.scratchRelease(BAKE_TAG); }
  }
  /** Whether `bakeBuild(recs, want)` would be answered from the cache now (so the export need not warn that it can take a minute). */
  async bakeCached(recs: CosmeticKnurl[], want: 'step' | 'mesh'): Promise<boolean> {
    const d = this.document();
    if (!d || !this.bakeCache) return false;
    try {
      const key = await this.bakeCache.key(bakedDoc(d, recs, this.rollbackCount()), want);
      return !!key && await this.bakeCache.has(key);
    } catch { return false; }
  }
  /** Whether an extracted folder builds as a part of its own, and its volume (null when it makes no solid). Scratch state only. */
  async extractCheck(part: PartDoc): Promise<{ ok: true; volume: number | null } | { ok: false; message: string }> {
    const k = this.transport();
    if (!k) return { ok: false, message: 'no kernel' };
    let built;
    try { built = await this.scratchBuild(part, false, `${FOLDER_TAG}-extract`); } catch (e) { return { ok: false, message: (e as Error).message }; }
    if (built.errors.length) return { ok: false, message: `${built.errors[0][0]}: ${built.errors[0][1].message ?? built.errors[0][1].code ?? 'error'}` };
    const m = await k.request({ type: 'massProps', tag: `${FOLDER_TAG}-extract` });
    const v = m.ok ? (m.result as { volume?: unknown } | undefined)?.volume : undefined;
    return { ok: true, volume: typeof v === 'number' && Number.isFinite(v) ? v : null };
  }
  /** Kernel answers about the document `scratchBuild` built last (a script's read-back: volume, area, centre of mass, validity). */
  async scratchFacts(need: { mass?: boolean; validate?: boolean; describe?: string[]; text?: { string: string; font?: string; height: number; spacing?: number }; intersection?: { faces: string[] } }): Promise<{ text?: never; intersection?: Record<string, unknown> | null; volume?: number | null; area?: number | null; com?: number[] | null; bodies?: Array<{ name?: string; volume: number; area: number }>; inertia?: InertiaFact | null; valid?: boolean | null; issues?: Array<{ code: string; entity: string; detail: string }>; faces?: Array<{ name: string; surface?: string; area?: number; radius?: number }> }> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k) throw new Error('no kernel');
    const out: Awaited<ReturnType<Controller['scratchFacts']>> = {};
    if (need.text) {
      if (need.text.font) await this.ensureFontsFor([{ entities: [{ type: 'text', font: need.text.font, string: '' }] }]);
      const r = await k.request({ type: 'textMetrics', ...need.text }) as { ok: boolean; result?: unknown; error?: { message?: string } | string };
      if (!r.ok) throw new Error(`text(): ${typeof r.error === 'string' ? r.error : r.error?.message ?? 'the kernel could not measure the text'}`);
      out.text = r.result as never;
    }
    if (need.mass) {
      const r = await k.request({ type: 'massProps', tag: this.scratchTag, bodies: true });
      const m = (r.ok ? r.result : null) as { bodies?: Array<{ name?: string; volume: number; area: number }>; volume?: number; area?: number; com?: number[]; principal?: number[]; axes?: number[][]; firstMoment?: number[]; inertia?: number[][]; inertiaOrigin?: number[][] } | null;
      out.volume = m?.volume ?? null; out.area = m?.area ?? null; out.com = m?.com ?? null; out.bodies = m?.bodies ?? [];
      out.inertia = m?.inertia && m.inertiaOrigin && m.firstMoment && m.principal && m.axes ? { firstMoment: m.firstMoment as never, tensor: m.inertia, tensorOrigin: m.inertiaOrigin, principal: m.principal as never, axes: m.axes as never } : null;
    }
    if (need.validate) {
      const r = await k.request({ type: 'validate', tag: this.scratchTag });
      const v = (r.ok ? r.result : null) as { ok?: boolean; issues?: Array<{ code: string; entity: string; detail: string }> } | null;
      out.valid = v ? v.ok === true : null; out.issues = v?.issues ?? [];
    }
    if (need.describe?.length) {
      const r = await k.request({ type: 'describe', tag: this.scratchTag, names: need.describe });
      const d = (r.ok ? r.result : null) as { items?: Array<{ name: string; surface?: string; area?: number; radius?: number }> } | null;
      out.faces = (d?.items ?? []).map((i) => ({ name: i.name, surface: i.surface, area: i.area, radius: i.radius }));
    }
    if (need.intersection) out.intersection = await scratchIntersection(k, this.scratchTag, need.intersection.faces);
    return out;
  }
  /** Drop the scratch state of `scratchBuild` (the kernel keeps a body per tag): the tag goes back to an empty part. */
  async scratchRelease(tag: string = this.scratchTag): Promise<void> {
    const k = this.transport();
    if (!k) return;
    await k.request({ type: 'regen', tag, part: { format: 'ck-part', version: 1, name: 'scratch', features: [], seq: 1, rollback: null }, opts: { noView: true } }).catch(() => null);
  }

  /** Changes to the document (edit, undo, redo, document patches) run one after the other: an undo pressed while an edit is
   *  still building waits for it instead of racing it in the session. `cancel` is deliberately not queued. */
  private chain: Promise<unknown> = Promise.resolve();
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const gated = async () => { if (this.realLoad) await this.whenReal(); return fn(); };
    const run = this.chain.then(gated, gated);
    this.chain = run.catch(() => undefined);
    return run;
  }

  /** The session's edit records, oldest first (empty with no document). */
  history(): EditRecord[] { return this.session?.history() ?? []; }

  // ---- the tip of a tapered extrude (the Cone) ----
  /** The kernel's `limits` of the committed model: feature id -> the depth at which its taper closes to a point. */
  private limits = new Map<string, number>();
  private tipNoteV: { feature: string; maxHeight: number; text: string } | null = null;
  /** The depth at which the tapered extrude closes to a tip, when it has one. */
  tipLimit(featureId: string): number | undefined { return this.limits.get(featureId); }
  /** The note of the last height that was limited to the tip (null after the next edit that was not). */
  tipNote(): { feature: string; maxHeight: number; text: string } | null { return this.tipNoteV; }
  private tipText(h: number): string { return t('tip.limited', { h: String(Math.round(h * 100) / 100) }); }
  private setTipNote(tip: Tip, text?: string): void {
    this.tipNoteV = { ...tip, text: text ?? this.tipText(tip.maxHeight) };
    this.store.notify(this.tipNoteV.text, 'warn');
  }
  /** The Session drops the `limits` of the regen reply, so a document with a drafted extrude is asked once more (no view: cheap). */
  private async askLimits(): Promise<Map<string, number>> {
    const k = this.transport();
    const feats = this.sdoc().features as unknown as Array<{ type?: string; draft?: unknown }>;
    if (!k || !mayHaveTip(feats)) return new Map();
    try {
      const r = await k.request({ type: 'regen', tag: `${this.previewTagOf(this.session!)}-limits`, part: this.sdoc(), opts: { noView: true } });
      return r.ok ? limitsOf((r.result as { limits?: unknown } | undefined)?.limits) : new Map();
    } catch { return new Map(); }
  }
  /** The tips of the tapered extrudes: a Press Pull that closes to a point has no depth to lower (its distance and angle are refused with the kernel's own limit instead). */
  private extrudeTips(errors: Parameters<typeof tipErrors>[0]): Tip[] {
    const types = new Map((this.sdoc().features as unknown as Array<{ id?: string; type?: string }>).map((f) => [f.id, f.type]));
    return tipErrors(errors).filter((x) => types.get(x.feature) !== 'pressPull');
  }
  /** The edit of a document that opens past the tip (or whose edit moved the tip under the height): the height goes to the tip. */
  private async repairTip(): Promise<void> {
    const tips = this.extrudeTips(this.lastErrors);
    if (!tips.length) return;
    const r = await this.edit(tips.map((x) => ({ op: 'set', id: x.feature, path: 'depth', value: x.maxHeight }) as EditOp), 'tip');
    if (r.ok) this.setTipNote(tips[0]);
  }
  private lastErrors: Array<[string, { code?: string; params?: Record<string, unknown> }]> = [];
  /** The errors of the last build, as [feature id, error] (empty when every feature built). */
  buildErrors(): ReadonlyArray<[string, { code?: string; params?: Record<string, unknown> }]> { return this.lastErrors; }

  edit(ops: EditOp[], reason?: string): Promise<EditResult> { return this.serial(() => this.editNow(undraft(this.document(), ops), reason)); }
  /** `edit`, but only if the document is still at `expected` (the revision the caller read): checked inside the same queue, so nothing can slip between the check and the edit. */
  editIfRevision(expected: number, ops: EditOp[], reason?: string): Promise<EditResult | { stale: true; revision: number }> {
    return this.serial(async () => (this.revision !== expected ? { stale: true as const, revision: this.revision } : this.editNow(ops, reason)));
  }

  private async editNow(ops: EditOp[], reason?: string, retried = false): Promise<EditResult> {
    const s = this.session;
    if (!s) throw new Error('no document loaded');
    const guarded = !this.unguarded;
    this.unguarded = false;
    const asked = ops;
    // a height typed past the tip of a tapered extrude goes in at the tip
    const lim = clampDepthOps(ops, (id) => this.limits.get(id));
    ops = lim.ops;
    if (!retried) this.tipNoteV = null;
    if (lim.tips.length) this.setTipNote(lim.tips[0]);
    const beforeIds = this.sdoc().features.map((f) => f.id);
    const sigsBefore = featureSigs(this.bodyFaces());   // the committed view, before this edit
    const policy = guarded ? this.policy?.() ?? null : null;
    const blocking = policy && policy.blocking.length > 0 ? policy : null;
    // while rolled back, new features go in right after the marker
    const at = this.rollbackCount();
    const adds = ops.filter((o) => o.op === 'add' && o.index === undefined).length;
    ops = withRollbackInsert(ops, at);
    ops = syncNameOps(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops, applyOpsLocal as never);
    const cosmetic = cosmeticOnly(this.sdoc().features as never, ops);
    const idle = this.busyFor(cosmetic);
    const own = this.beginJob('edit', this.sdoc().features.length);
    try {
      await this.ph('fonts', () => this.ensureFontsFor(featuresOf(ops)));
      let result: EditResult;
      // Block rules compare against the part as it is now: the last check of this state, or one made first.
      const before = blocking ? await this.baselineFor(blocking) : null;
      try {
        result = await Promise.race([
          this.ph('kernel', () => s.edit(ops, reason, { lean: true, repair: true })),
          new Promise<never>((_, reject) => {
            this.pendingCancel = () => reject(new Error('cancelled'));
          }),
        ]);
      } catch (e) {
        if ((e as Error).message === 'cancelled') {
          return { ok: false, record: null, hints: [{ feature: '', code: 'cancelled', hint: 'regen cancelled' }] };
        }
        throw e;
      } finally {
        this.pendingCancel = null;
        this.snap = null;
      }
      if (!result.ok && !retried) {
        const tips = this.extrudeTips(result.errors);
        const ang = tips.find((x) => editsDraft(asked, x.feature));
        if (ang) {
          // the angle was changed so far that the tip is below the height: the height stays and the limit is reported (the angle edit is refused)
          this.setTipNote(ang, t('tip.angle', { h: String(Math.round(ang.maxHeight * 100) / 100) }));
          this.rejected = null;
          return result;
        }
        if (tips.length) {
          // anything else that moved the tip under the height (a smaller radius, a stale limit): clamp the height and rebuild once
          const fixed = await this.editNow([...asked, ...tips.map((x) => ({ op: 'set', id: x.feature, path: 'depth', value: x.maxHeight }) as EditOp)], reason, true);
          if (fixed.ok) this.setTipNote(tips[0]);
          return fixed;
        }
      }
      if (!result.ok) {
        // the cause and its consequences, not every error joined into one wall of text
        let text = result.hints?.map((h) => h.hint).join('; ') || result.schemaError || 'edit failed';
        this.rejected = null;
        if (result.errors?.length) {
          const cand = applyOpsLocal(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops) ?? this.sdoc().features;
          const diagnosis = this.diagnoseErrors(result.errors, result.hints ?? [], cand);
          // a suppress or delete refused because other features stand on it: the advice to pick a new reference fits an edit of a reference, not this
          const dropping = ops.length > 0 && ops.every((o) => o.op === 'remove' || (o.op === 'set' && o.path === 'suppressed' && o.value === true));
          const m = dropping ? composeMessage(diagnosis, 'rejected') : null;
          const summary = m ? [m.lead, m.cause, t('diag.advice.dependents')].filter(Boolean).join(' ') : summaryLine(diagnosis);
          if (summary) { text = dropping ? summary : withDetail(summary, diagnosis.roots[0]); this.rejected = { diagnosis, summary, at: Date.now() }; }
          // the open editor already shows this very refusal (red title, card): a toast saying it again is a triple-up
          if (this.refusalToastQuiet) return result;   // only an open editor shows the refusal itself (a ball or drag move has no editor: its toast is the message)
        }
        if (!(await offerTies(this.transport(), this.sdoc(), ops, result.errors))) this.store.notify(text, 'error');
        return result;
      }
      this.rejected = tieOffer.value = null;
      this.redoStack = [];
      // the marker moves past what was just inserted
      if (at !== null && adds) this.rollbackAnchor = this.sdoc().features[at + adds - 1]?.id ?? this.rollbackAnchor;
      await this.refresh();
      if (blocking && before) {
        const blocked = await this.blockCheck(blocking, before);
        if (blocked) {
          // Same path as a failed edit: the part goes back, the history has no record, the shell logs a rejection.
          await s.undo();
          this.snap = null;
          await this.refresh();
          this.store.notify(blocked, 'error');
          return { ok: false, record: null, hints: [{ feature: '', code: 'designCheckBlocked', hint: blocked }] };
        }
      } else if (policy?.afterEdit) this.scheduleAfterEdit();
      // a mate follows the faces it names: when one only moved (a variable of the part inside the assembly changed the slot width) and the mate still solved, that is the point of the mate, not a warning
      const warn = refWarner(this.store, () => this.sdoc(), result.repairs, (w) => w.code === 'referenceChanged' && /^position /.test(w.reason ?? '') && quietMatePosition(this.sdoc().features as unknown as Array<{ id: string; type?: string }>, w.feature));
      warn(result.refWarnings ?? []);
      // what the edit did to the features after it (History panel): from the body diff now, the reference warnings as they arrive
      const recId = result.record?.id;
      const laterNow = recId && !cosmetic ? laterIds(beforeIds, this.sdoc().features.map((f) => f.id), ops) : [];
      const sigsAfter = featureSigs(this.bodyFaces());
      const note = (ws: RefWarn[]): void => {
        if (!recId || !laterNow.length) return;
        editSummaries.value = { ...editSummaries.value, [recId]: summarize(laterNow, ws.filter((w) => !(w.code === 'referenceChanged' && /^position /.test(w.reason ?? '') && quietMatePosition(this.sdoc().features as unknown as Array<{ id: string; type?: string }>, w.feature))), sigsBefore, sigsAfter, new Map(this.sdoc().features.map((f) => [f.id, String((f as { type?: string }).type ?? '')] as [string, string]))) };
      };
      note((result.refWarnings ?? []) as RefWarn[]);
      // the reference check regenerates both documents: it reports when it is done, the edit is already on screen
      void result.refWarningsLater?.then((ws) => { warn(ws); note([...((result.refWarnings ?? []) as RefWarn[]), ...(ws as RefWarn[])]); }).catch(() => {});
      return result;
    } finally {
      idle();
      this.endJob(own, this.rejected !== null);
    }
  }

  /** Raise the busy state for a piece of work and return what ends it. A label-only edit (folders, names) is answered from the
   *  kernel's cache, so its busy state is raised only if it turns out slow, and the quick case never shows "Rebuilding model". */
  private busyFor(labelOnly: boolean): () => void {
    if (!labelOnly) { this.store.busy.value = true; return () => { this.store.busy.value = false; }; }
    const timer = setTimeout(() => { this.store.busy.value = true; }, LABEL_BUSY_MS);
    return () => { clearTimeout(timer); this.store.busy.value = false; };
  }

  /** Speculative edit: shows the candidate body, leaves document and history untouched.
   *  Debounced ~150 ms; a newer preview supersedes an older one (stale:true, body dropped). */
  /** An editor is open: it shows a refusal itself (the alert icon beside its title), so a refused edit raises no toast on top of it. Set by the shell. */
  refusalToastQuiet = false;
  private previewPending = 0;
  /** The preview now running in the kernel worker, and how long the last one took (a slow one widens the wait before the next, so a run of picks does not post one each). */
  private previewInflight: Promise<void> | null = null;
  private lastPreviewMs = 0;
  /** The part shown at a fold fraction (0 the printed plate .. 1 the target angles): the session builds every regen at it (`Session.setFold`: previews and the committed
   *  part), so the open editor's preview is built again, or with no editor the main body. The document itself is unchanged. */
  private async viewFoldFraction(f: number): Promise<void> {
    const s = this.session;
    if (!s || !this.hasDoc()) return;
    s.setFold({ foldFraction: f });
    const seq = ++this.foldViewSeq;
    if (this.previewView && this.lastPreviewOps) { void this.preview(this.lastPreviewOps, 0); return; }
    const body = await this.bodyNow(s).catch(() => null);
    if (seq !== this.foldViewSeq || this.previewView) return;
    this.revision++;
    this.shown = body; bumpViewportContent();
    this.lastView = body ? withSmoothEdges(mergedView(body)) : null;
    this.show(body);
  }
  private foldViewSeq = 0;
  /** Whether the kernel session can show the part at a fold fraction (`Session.setFold`); the on-screen fold slider needs it. */
  canViewFold(): boolean { return !!this.session && typeof this.session.setFold === 'function'; }
  private lastPreviewOps: EditOp[] | null = null;   // of the latest preview that reached the kernel (the fold slider builds them again)
  tryOps = (ops: EditOp[]) => quietPreview(this as unknown as PreviewSlot, ops);   // would they build? nothing is shown
  /** A preview of the open editor's draft; `previewChecking` is on while any is in flight (the editor shows "checking", not the last answer). */
  async preview(ops: EditOp[], delayMs = 150): Promise<PreviewResult & { hint?: string; diagnosis?: Diagnosis | null; tip?: Tip }> {
    this.previewPending++; previewChecking.value = true;
    try { return await this.previewRun(ops, delayMs); } finally { if (--this.previewPending <= 0) { this.previewPending = 0; previewChecking.value = false; } }
  }
  private async previewRun(ops: EditOp[], delayMs = 150): Promise<PreviewResult & { hint?: string; diagnosis?: Diagnosis | null; tip?: Tip }> {
    if (this.realLoad) await this.whenReal();
    const seq = ++this.previewSeq;
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewWake?.();
    // after a slow preview (over a second) wait longer for the next pick before posting it
    const wait = this.lastPreviewMs > 1000 ? Math.max(delayMs, 400) : delayMs;
    let myWake: (() => void) | null = null;
    await new Promise<void>((resolve) => {
      myWake = resolve;
      this.previewWake = resolve;
      this.previewTimer = setTimeout(() => { this.previewTimer = null; resolve(); }, wait);
    });
    // only clear our own wake: a newer preview may have installed its own while this one resumed (clearing that one left the newer wait with nothing able to wake it, "Checking" for ever)
    if (this.previewWake === myWake) this.previewWake = null;
    if (seq !== this.previewSeq) {
      return { ok: true, errors: [], hints: [], body: null, stale: true };
    }
    this.previewTimer = null;
    const s = this.session;
    if (!s) return { ok: false, errors: [], hints: [], body: null, schemaError: 'no document loaded' };
    const upTo = this.rollbackCount();
    const lim = clampDepthOps(ops, (id) => this.limits.get(id));
    ops = lim.ops;
    const failKey = JSON.stringify([ops, upTo, this.sdoc().features]);
    if (this.failedPreview?.key === failKey) return this.failedPreview.reply;
    await this.ensureFontsFor(featuresOf(ops));
    // a Cell grid preview is one wasm call nobody can cancel: the kernel stops a boolean that runs past this budget and says so, instead of the panel waiting for minutes
    const gridPreview = ops.some((o) => o.op === 'add' ? (o.feature as { type?: string }).type === 'cellGrid' : (this.sdoc().features.find((f) => f.id === o.id) as { type?: string } | undefined)?.type === 'cellGrid');
    this.lastPreviewOps = ops;
    const popts = { ...(upTo === null ? {} : { upTo }), ...(gridPreview ? { featureTimeMs: CELL_GRID_PREVIEW_MS } : {}) };
    // a preview already posted to the kernel worker cannot be cancelled and the next one would queue behind it: wait for it, and if a newer one was asked for meanwhile, drop this one
    // (clicking eight edges in a row then costs the last preview, not eight)
    while (this.previewInflight) {
      await this.previewInflight;
      if (seq !== this.previewSeq) return { ok: true, errors: [], hints: [], body: null, stale: true };
    }
    const t0 = Date.now();
    const run = s.preview(ops, Object.keys(popts).length ? (popts as { upTo?: number }) : undefined);
    const mine = run.then(() => undefined, () => undefined);
    this.previewInflight = mine;
    let r: Awaited<typeof run>;
    try { r = await run; } finally { this.lastPreviewMs = Date.now() - t0; if (this.previewInflight === mine) this.previewInflight = null; }
    if (seq !== this.previewSeq) {
      return { ok: true, errors: [], hints: [], body: null, stale: true };
    }
    if (r.stale) return r;
    previewRefused.value = !(r.ok && r.body);
    setFoldIssues(r.ok && r.body ? (r.foldIssues ?? []) : null);   // the Check the fold editor lists these
    if (r.ok && r.body) previewRefusal.value = '';
    if (r.ok && r.body) {
      // the candidate's features, worked out here (an op it cannot apply, like a move, falls back to the committed ones)
      const cand = applyOpsLocal(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops) ?? this.sdoc().features;
      // the preview's own reply carries the surface bodies and thread markers: no second regen of the candidate
      const surfaces = r.surfaces !== undefined ? (hasSurfaceFeatures(cand as never) ? toViewSurfaces(r.surfaces) : []) : await this.surfacesFor(s, { ...this.sdoc(), features: cand } as unknown as PartDoc, upTo, '-psurf');
      if (seq !== this.previewSeq) return { ok: true, errors: [], hints: [], body: null, stale: true };
      const shown = withSurfaces(r.body, surfaces);
      this.show(shown);
      this.previewView = shown ? withSmoothEdges(mergedView(shown)) : null;
      await this.previewExtras(s, ops, seq, r.threads || r.warnings ? { threads: r.threads ?? [], warnings: r.warnings ?? [] } : undefined);
      return lim.tips.length ? { ...r, tip: lim.tips[0] } : r;
    }
    // a part with no solid yet (a helix, a plane, a sketch) builds fine and has nothing to mesh: show the candidate's curves, sketches and planes, so the editor's live preview follows each edit
    const noSolid = r.ok && !r.body ? previewLayers(r) : null;   // a part of sheets from points has no layers: they are made here
    if (noSolid) {
      previewRefused.value = false; previewRefusal.value = '';
      // a part of sheets only (two surfaces being matched) has no solid either: its sheets come with the reply and are shown over the curves and planes
      const cand = applyOpsLocal(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops) ?? this.sdoc().features;
      const sheets = r.surfaces !== undefined && hasSurfaceFeatures(cand as never) ? toViewSurfaces(r.surfaces) : [];
      const view = (withSurfaces(noSolid as never, sheets) ?? noSolid) as unknown as ShownBody;
      this.show(view);
      this.previewView = withSmoothEdges(mergedView(view));
      return r;
    }
    // refused: the view goes back to the committed model, not the last value that worked (the panel says the value is refused, the view must not show another)
    if (this.previewView) {
      this.previewView = null;
      this.applyExtras(this.committedExtras);
      const back = await this.bodyNow(s).catch(() => null);
      if (seq !== this.previewSeq) return { ok: true, errors: [], hints: [], body: null, stale: true };
      this.show(back);
    }
    const cand = applyOpsLocal(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops) ?? this.sdoc().features;
    const diagnosis = r.errors?.length ? this.diagnoseErrors(r.errors, r.hints ?? [], cand) : null;
    // one short sentence about the cause instead of every error joined (the full list is in `diagnosis`)
    let hint = (diagnosis ? summaryLine(diagnosis, 'preview') : '') || r.schemaError || 'preview failed';
    // a preview stopped by the time budget can come back not ok with no error text at all: for a grid that is what it means
    if (gridPreview && !diagnosis && !r.schemaError && !r.hints?.some((h) => h.code === 'trap')) hint = t('opt.cellGrid.stopped');
    // the kernel's own wording for a stopped boolean talks about joining bodies: for a grid say what happened to the grid
    else if (gridPreview && diagnosis?.all.some((e) => /BudgetExceeded$/.test(e.code ?? ''))) hint = t('opt.cellGrid.stopped');
    previewRefusal.value = hint;
    // the kernel's error code, so a slow failing build reads as a refusal and not as a hang
    const reply = { ...r, hint, diagnosis };
    if (!r.stale && !r.hints?.some((h) => h.code === 'trap')) this.failedPreview = { key: failKey, reply };
    return reply;
  }

  /**
   * Warnings and cosmetic threads of a regen. The Session reports only `errors` today (verify() and preview() drop the
   * rest of the regen reply), so when the document has a thread or a pattern feature this asks the kernel for the reply itself; with a
   * Session that passes `threads` / `warnings` through, `report.regen` already has them and no request is made.
   */
  private async regenExtras(s: Session, doc: PartDoc, tag: string, from?: { threads?: unknown[]; warnings?: unknown[] }): Promise<{ threads: unknown[]; warnings: unknown[] }> {
    if (from && (from.threads || from.warnings)) return { threads: from.threads ?? [], warnings: from.warnings ?? [] };
    if (!doc.features.some((f) => hasExtras((f as { type?: string }).type))) return { threads: [], warnings: [] };
    try {
      const k = (s as unknown as { kernel?: { request(m: unknown): Promise<{ ok?: boolean; result?: unknown }> } }).kernel;
      const modeled = doc.features.some((f) => (f as { type?: string; modeled?: unknown }).type === 'thread' && (f as { modeled?: unknown }).modeled === true);
      const t0 = Date.now();
      const r = await k?.request({ type: 'regen', tag, part: doc });
      if (modeled && r?.ok) saveThreadPrefs({ modeledMs: Date.now() - t0 });   // remembered: the editor's "about N s to rebuild" note
      const res = (r?.ok ? r.result : null) as { threads?: unknown[]; warnings?: unknown[] } | null;
      return { threads: res?.threads ?? [], warnings: res?.warnings ?? [] };
    } catch { return { threads: [], warnings: [] }; }
  }
  private rejected: { diagnosis: Diagnosis; summary: string; at: number } | null = null;
  /** The last edit the kernel refused because it broke the model (the model itself is unchanged); null after the next successful edit or load. */
  rejection(): { diagnosis: Diagnosis; summary: string; at: number } | null { return this.rejected; }
  private committedDiag: Diagnosis = diagnose([], []);
  /** The roots and consequences of the committed model's last regen (empty when it built cleanly). */
  diagnosis(): Diagnosis { return this.committedDiag; }
  private diagnoseErrors(errors: Array<[string, { code: string; params?: Record<string, unknown> }]>, hints: Array<{ feature: string; code: string; hint: string }>, features: unknown): Diagnosis {
    return diagnoseErrorList(errors, hints, features);
  }
  private committedExtras: { threads: unknown[]; warnings: unknown[] } = { threads: [], warnings: [] };
  private shownThreads: unknown[] = [];
  private applyExtras(x: { threads: unknown[]; warnings: unknown[] }): void {
    this.shownThreads = x.threads;
    this.view.setThreads?.(x.threads);
    this.store.featureWarnings.value = warningsById(x.warnings);
  }
  /** After a preview of an edit to a part with a thread or a pattern: the warnings and markers of the candidate (restored by cancelPreview / the next refresh). */
  private async previewExtras(s: Session, ops: EditOp[], seq: number, reply?: { threads: unknown[]; warnings: unknown[] }): Promise<void> {
    const feats = applyOpsLocal(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops);
    const hasThread = (feats ?? []).some((f) => f.type === 'thread');
    if (feats && !hasThread && this.committedExtras.threads.length) { this.applyExtras({ threads: [], warnings: [] }); return; }   // the candidate removes the last thread
    if (!feats || !feats.some((f) => hasExtras(f.type as string | undefined))) { if (this.store.featureWarnings.value && Object.keys(this.store.featureWarnings.value).length) this.applyExtras(this.committedExtras); return; }
    const x = reply ?? (await this.regenExtras(s, { ...this.sdoc(), features: feats } as unknown as PartDoc, `${this.previewTagOf(s)}-x`));
    if (seq !== this.previewSeq) return;
    this.applyExtras(x);
  }
  private previewTagOf(s: Session): string { return (s as unknown as { tag?: string }).tag ?? 'main'; }

  private threadCache: { standards?: ThreadStd[]; sizes: Map<string, ThreadRow[]> } = { sizes: new Map() };
  /** The thread standards (cached: the tables never change within a kernel). Empty when there is no document. */
  /** The fold check findings of the model as it is, for the Check the fold editor to list when it opens (it lists what a preview found, and opening it previews nothing: the draft equals the model). No result (null) when the model has errors. */
  async publishFoldIssues(): Promise<void> {
    const s = this.session;
    if (!s || typeof s.regenReport !== 'function') return;
    try { const r = await s.regenReport(); setFoldIssues(r.errors.length ? null : (r.foldIssues ?? [])); } catch { /* the editor keeps saying there is no result */ }
  }

  async threadStandards(): Promise<ThreadStd[]> {
    if (this.threadCache.standards) return this.threadCache.standards;
    const s = this.session;
    if (!s) return [];
    const r = await s.threadData();
    this.threadCache.standards = (r.standards ?? []) as ThreadStd[];
    return this.threadCache.standards;
  }
  /** The sizes of one standard with all numbers (cached per standard). */
  async threadSizes(standard: string): Promise<ThreadRow[]> {
    const hit = this.threadCache.sizes.get(standard);
    if (hit) return hit;
    const s = this.session;
    if (!s) return [];
    const r = await s.threadData(standard);
    const rows = (r.sizes ?? []) as ThreadRow[];
    this.threadCache.sizes.set(standard, rows);
    return rows;
  }
  /** One size row, or null when the standard / size is unknown. */
  async threadRow(standard: string, size: string): Promise<ThreadRow | null> {
    return (await this.threadSizes(standard).catch(() => [])).find((r) => r.size === size) ?? null;
  }
  /** The markers and warnings of the last committed state, as the last refresh saw them. */
  /** The cut-list report of the document's `frame` features (the regen reply's `frames`, frame/frameLib.ts reads it); empty without a frame. */
  async frameReports(): Promise<unknown[]> {
    const s = this.session;
    const doc = s ? this.sdoc() : null;
    if (!s || !doc?.features.some((f) => (f as { type?: string }).type === 'frame')) return [];
    try {
      const k = (s as unknown as { kernel?: { request(m: unknown): Promise<{ ok?: boolean; result?: unknown }> } }).kernel;
      const r = await k?.request({ type: 'regen', tag: `${this.previewTagOf(s)}-x`, part: doc });
      return ((r?.ok ? r.result : null) as { frames?: unknown[] } | null)?.frames ?? [];
    } catch { return []; }
  }
  /** The conversion report of the document's `subd` features (the regen reply's `subd`: faces, exact faces, measured deviation); empty without one. */
  async subdReports(): Promise<unknown[]> {
    const s = this.session;
    const doc = s ? this.sdoc() : null;
    if (!s || !doc?.features.some((f) => (f as { type?: string }).type === 'subd')) return [];
    try {
      const k = (s as unknown as { kernel?: { request(m: unknown): Promise<{ ok?: boolean; result?: unknown }> } }).kernel;
      const r = await k?.request({ type: 'regen', tag: `${this.previewTagOf(s)}-x`, part: doc, opts: { noView: true } });
      return ((r?.ok ? r.result : null) as { subd?: unknown[] } | null)?.subd ?? [];
    } catch { return []; }
  }
  /** The cut-list report of the frames as they would be after `ops` (what the Frame panel shows while it previews); empty on any failure. */
  async frameReportsOf(ops: EditOp[]): Promise<unknown[]> {
    const s = this.session;
    const feats = s ? applyOpsLocal(this.sdoc().features as unknown as Array<Record<string, unknown>>, ops) : null;
    if (!s || !feats) return [];
    try {
      const k = (s as unknown as { kernel?: { request(m: unknown): Promise<{ ok?: boolean; result?: unknown }> } }).kernel;
      const r = await k?.request({ type: 'regen', tag: `${this.previewTagOf(s)}-x`, part: { ...this.sdoc(), features: feats }, opts: { noView: true } });
      return ((r?.ok ? r.result : null) as { frames?: unknown[] } | null)?.frames ?? [];
    } catch { return []; }
  }
  threadsNow(): unknown[] { return this.committedExtras.threads; }
  /** The body handed to the viewer last (the committed one, or the candidate of a preview), kept so a form can read the marker of a feature. */
  private shownBody: unknown = null;
  private show(b: unknown | null): void { this.shownBody = b; this.view.setBody(b); }
  /** The marker the kernel returned for a feature in what is on screen now (a blend's resolved `sides`, a sweep's `pathLength`), or null. */
  markerOf(id: string): Record<string, unknown> | null {
    const list = (this.shownBody as { markers?: unknown[] } | null)?.markers;
    const hit = Array.isArray(list) ? list.find((m) => Array.isArray(m) && m[0] === id) as [string, Record<string, unknown>] | undefined : undefined;
    return hit && hit[1] && typeof hit[1] === 'object' ? hit[1] : null;
  }
  /** The markers of what is on screen now: the committed ones, or the candidate of a preview in progress. */
  threadsShown(): unknown[] { return this.shownThreads; }

  /** Drop a pending/committed preview: restore the last good body, no edit record. */
  async cancelPreview(): Promise<void> {
    previewRefused.value = false; previewRefusal.value = '';
    this.applyExtras(this.committedExtras);
    this.previewSeq++;
    if (this.previewTimer) { clearTimeout(this.previewTimer); this.previewTimer = null; }
    this.previewWake?.();
    this.previewWake = null;
    this.previewView = null; this.lastPreviewOps = null;
    const s = this.session;
    if (!s) return;
    // nothing previewed since the committed body went up: it is still on screen, and showing it again rebuilds the whole view
    // (every tab switch and every editor closed came through here: 0.5 s on a 7500-face part)
    if (this.shown && this.shownBody === this.shown && !this.importedOnScreen) return;
    const body = await this.bodyNow(s).catch(() => null);
    this.show(body);
  }

  /** Commit the editor draft as exactly one edit record (one batch). */
  async commit(ops: EditOp[], reason?: string): Promise<EditResult> {
    if (this.realLoad) await this.whenReal();
    previewRefused.value = false; previewRefusal.value = '';
    this.previewSeq++;
    if (this.previewTimer) { clearTimeout(this.previewTimer); this.previewTimer = null; }
    this.previewWake?.();
    this.previewWake = null;
    const r = await this.edit(ops, reason);
    // a wizard (its features carry a folder name) builds with sketches the user never drew: they are construction, so their outlines stay out of the view (the eye in the tree brings one back)
    if (r.ok && this.onWizardSketches) {
      const ids = ops.flatMap((o) => (o.op === 'add' && o.feature && (o.feature as { type?: string }).type === 'sketch' && typeof (o.feature as { group?: unknown }).group === 'string' && typeof (o.feature as { id?: unknown }).id === 'string' ? [(o.feature as { id: string }).id] : []));
      if (ids.length) this.onWizardSketches(ids);
    }
    return r;
  }

  /** Whether the newest step is the add of feature `id` alone (a feature just made and still open in its panel): its panel edits can then be folded into that step. */
  canFoldIntoAdd(id: string): boolean {
    const s = this.session;
    if (!s || this.sketchOpen) return false;
    const h = s.history(), top = h[h.length - 1];
    if (!top || top.ops.length !== 1) return false;
    const op = top.ops[0] as { op?: string; feature?: { id?: unknown } };
    // the app's add ops carry no id (the session gives the feature one): the newest step is the add of `id` when it is an add of one feature and `id` is the document's last feature
    if (op.op !== 'add' || (op.feature?.id !== undefined && op.feature.id !== id)) return false;
    const m = this.materialSteps[this.materialSteps.length - 1];
    if (m && m.at === h.length) return false;   // a material or document-field change came after: Undo would take that first
    return this.sdoc().features.at(-1)?.id === id;
  }

  /** Commit panel edits of a feature just made as part of its add step: ONE Undo takes back what was just made. The add is taken back and forgotten and re-made with the edits
   *  in one batch; if the edits are refused the plain add is put back as it was, and the refusal is returned. Falls back to a plain commit when the add is not the newest step. */
  async commitFoldedIntoAdd(id: string, ops: EditOp[], reason?: string): Promise<EditResult> {
    if (!this.canFoldIntoAdd(id) || !ops.length) return this.commit(ops, reason);
    const plain = structuredClone(this.sdoc().features.at(-1)) as unknown as Record<string, unknown>;
    // the edits are applied to the feature itself (a set on a feature added in the same batch is not known to the kernel yet); an edit this cannot apply (a nested path) is a plain commit
    const edited = applyOpsLocal([plain], ops)?.[0];
    if (!edited) return this.commit(ops, reason);
    const add = { op: 'add', feature: edited } as unknown as EditOp;
    const addPlain = { op: 'add', feature: plain } as unknown as EditOp;
    await this.cancelPreview();
    await this.undoAndForget();
    const r = await this.commit([add], reason);
    if (!r.ok) {
      const refusal = this.rejected;   // the refusal's diagnosis is what the open panel shows: keep it across the put-back
      const back = await this.commit([addPlain]);
      this.rejected = refusal;
      if (!back.ok) return back;
    }
    return r;
  }

  /** Like commitFoldedIntoAdd, and then `extra` ops (made from the feature, e.g. a wire along a helix) in the same batch: ONE Undo takes back the feature and everything made with it.
   *  A refusal puts the plain add back and returns it. Falls back to one plain commit when the add is not the newest step. */
  async commitFoldedWithExtra(id: string, ops: EditOp[], extra: EditOp[], reason?: string): Promise<EditResult> {
    if (!this.canFoldIntoAdd(id)) return this.commit([...ops, ...extra], reason);
    const plain = structuredClone(this.sdoc().features.at(-1)) as unknown as Record<string, unknown>;
    const edited = ops.length ? applyOpsLocal([plain], ops)?.[0] : plain;
    if (!edited) return this.commit([...ops, ...extra], reason);
    const addPlain = { op: 'add', feature: plain } as unknown as EditOp;
    await this.cancelPreview();
    await this.undoAndForget();
    const r = await this.commit([{ op: 'add', feature: edited } as unknown as EditOp, ...extra], reason);
    if (!r.ok) {
      const refusal = this.rejected;
      const back = await this.commit([addPlain]);
      this.rejected = refusal;
      if (!back.ok) return back;
    }
    return r;
  }

  /** Told the ids of the sketches a wizard commit added, so the app can hide them in the view (viewer-only). */
  onWizardSketches: ((ids: string[]) => void) | null = null;

  undo(): Promise<void> { return this.serial(() => this.undoNow()); }

  /** The session's undo stack (its private `before` documents), when it has one: the guard below and `cancel` read it. */
  private stackOf(s: Session | null): Array<{ record: EditRecord; before: PartDoc }> | null {
    const st = (s as unknown as { stack?: unknown } | null)?.stack;
    return Array.isArray(st) ? (st as Array<{ record: EditRecord; before: PartDoc }>) : null;
  }

  /** Diagnostics of the last refused undo (history lengths, feature counts), for the diagnostics card. */
  lastUndoProblem: string | null = null;
  /** Called with the document just before every undo takes effect (the app keeps a snapshot of it: the safety net). */
  beforeUndo: ((doc: PartDoc) => void) | null = null;

  /** Whether Undo would do anything now (the Undo button is greyed when not): an open sketch takes back its own steps, else a material change or an edit step. */
  canUndo(): boolean {
    const s = this.session;
    if (!s) return false;
    if (this.sketchOpen) return true;
    const last = this.materialSteps[this.materialSteps.length - 1];
    if (last && last.at === s.history().length) return true;
    return (this.stackOf(s)?.length ?? 0) > 0;
  }
  /** Undo the last step and forget it, so there is nothing to redo: the X on a new feature that was never accepted ("cancel removes it for good"). */
  async undoAndForget(): Promise<void> {
    const keep = this.redoStack.length;
    await this.undo();
    if (this.redoStack.length > keep) this.redoStack.length = keep;
  }
  /** Whether Redo would do anything now. */
  canRedo(): boolean { return !!this.session && (!!this.sketchOpen || this.redoStack.length > 0); }

  private async undoNow(): Promise<void> {
    const s = this.session;
    if (!s) return;
    // a sketch is open: Undo takes back its last tool step, it never changes the part under the open sketch
    if (this.sketchOpen) { await this.undoSketch(); return; }
    const last = this.materialSteps[this.materialSteps.length - 1];
    if (last && last.at === s.history().length) {   // the newest change is a material change: it is the one step undone
      this.materialSteps.pop(); this.redoStack.push(last);
      if (last.multi) for (const m of last.multi) { this.putExtra(m.key, m.before); this.onExtraChange?.(m.key); }
      else if (last.extra) { this.putExtra(last.extra, last.before); this.onExtraChange?.(last.extra); } else this.material = last.before as string | null;
      if (last.chain) await this.undoNow();   // the edit it belongs to goes with it: one Undo
      return;
    }
    // An undo takes back exactly one step. If the step it would restore has far fewer features than the part has now (more
    // than that step's own adds), the history and the part disagree: leave the part alone and say so.
    const st = this.stackOf(s);
    const top = st?.[st.length - 1];
    if (top) {
      const now = this.sdoc().features.length, then = top.before.features.length;
      if (then < now - Math.max(top.record.ops.length, 1)) {
        this.lastUndoProblem = `undo refused: part has ${now} features, the step before ${top.record.id} has ${then}; ${top.record.ops.length} ops; history ${st!.length}; redo ${this.redoStack.length}; material steps ${this.materialSteps.length}`;
        this.store.notify(t('app.notice.undoFailed'), 'error');
        return;
      }
    }
    try { this.beforeUndo?.(this.sdoc()); } catch { /* a failing snapshot never blocks the undo */ }
    const idle = this.busyFor(!!top && !this.docSteps.has(top.record.id) && cosmeticOnly(top.before.features as never, top.record.ops));
    try {
      const { records } = await s.undo();
      this.snap = null;
      // Session has no forward stack: replay these ops to redo.
      for (const rec of records) this.redoStack.push(this.docSteps.get(rec.id) ?? rec.ops);
      await this.refresh();
      // a toast with an Undo button ("Deleted F8 - Undo") is stale once anything was undone: its button would undo something else
      for (const n of this.store.notices.value) if (n.action?.label === t('app.notice.undo')) this.store.alerts.dismiss(n.id);
    } finally {
      idle();
    }
  }

  redo(): Promise<void> { return this.serial(() => this.redoNow()); }

  private async redoNow(): Promise<void> {
    if (this.sketchOpen) { await this.redoSketch(); return; }   // a sketch is open: Redo gives back its last undone step, like Undo
    const ops = this.redoStack.pop();
    if (!ops || !this.session) return;
    if (!Array.isArray(ops) && 'patch' in ops) { const rest = this.redoStack; try { await this.applyDocPatchNow(ops.patch, ops.reason); } finally { this.redoStack = rest; }
      const nx = this.redoStack[this.redoStack.length - 1];
      if (nx && !Array.isArray(nx) && 'multi' in nx && nx.chain) await this.redoNow();   // the fields that ride with this step (a library part's Motion) come back with it
      return;
    }
    if (!Array.isArray(ops)) {
      this.materialSteps.push({ ...ops, at: this.session.history().length });
      if (ops.multi) for (const m of ops.multi) { this.putExtra(m.key, m.after); this.onExtraChange?.(m.key); }
      else if (ops.extra) { this.putExtra(ops.extra, ops.after); this.onExtraChange?.(ops.extra); } else this.material = ops.after as string;
      return;
    }
    // edit() clears the redo stack on success; keep the remaining entries.
    const rest = this.redoStack;
    try {
      await this.editNow(ops, 'redo');
    } finally {
      this.redoStack = rest;
    }
    const next = this.redoStack[this.redoStack.length - 1];
    if (next && !Array.isArray(next) && 'multi' in next && next.chain) await this.redoNow();   // its fields come back with it
  }

  // ---- sketch session (S1): open a sketch, drag with the solver, confirm/cancel ----

  /** `undo`/`redo`: the drafts of the sketch's own steps (one per tool edit or dropped drag). `drag`: the point drag under way,
   *  with the draft and verdict from before it (what a refused drag goes back to) and the last pinned draft it was sent. */
  private sketchOpen: { featureId: string; upTo: number; draft: SketchDraft; baselineDof: number | null; isNew: boolean; undo: SketchDraft[]; redo?: SketchDraft[]; status: SketchSolverStatus | null; drag?: SketchDrag | null; /** the sketch as it was when opened, after the solver's coordinates were folded in: a close with nothing changed is no history step */ openedJson?: string } | null = null;
  /** The sketch view now on screen (what a refused drag shows again). */
  private sketchViewNow: SketchEditView | null = null;
  private sketchTimer: ReturnType<typeof setTimeout> | null = null;
  private sketchWake: (() => void) | null = null;
  private sketchSeq = 0;
  /** The preview now running in the kernel worker. The worker runs every request it is sent, so a newer
   *  drag must wait for this one instead of queueing behind it: only the latest waiting drag ever runs. */
  private sketchInflight: Promise<unknown> | null = null;

  /** Open a sketch feature for editing: solve it as of its place in the tree (the
   *  features after it are cut off with `upTo`) and hand the viewport the solved
   *  sketch and its plane frame. Returns null when the feature is missing or not a
   *  sketch. The document, the edit stack and the displayed body are untouched. */
  async beginSketch(featureId: string): Promise<SketchEditView | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s) return null;
    const features = this.sdoc().features;
    const index = features.findIndex((f) => f.id === featureId);
    if (index < 0) return null;
    const feature = features[index] as unknown as Record<string, unknown>;
    if (feature.type !== 'sketch') return null;
    const draft = fromFeature(feature);
    this.dropSketchSession();   // never start from a session left open
    this.sketchOpen = { featureId, upTo: index + 1, draft, baselineDof: null, isNew: false, undo: [], status: null };
    this.sketchSeq++;
    const res = await this.previewSketch(draft, index + 1, false);
    if (!res.ok || !res.view) { this.sketchOpen = null; return null; }
    this.sketchOpen.baselineDof = res.status?.dof ?? null;
    this.sketchOpen.status = res.status ?? null;
    // The sketch on screen is the solver's. A file whose stored coordinates are not yet what its constraints give (made by a script, an importer or an
    // older version) would otherwise leave the tools picking on the stored shape while the screen shows the solved one: a click on a line lands on nothing.
    // Not when the solver found conflicts or gave up: then it echoes or bends the stored shape, and merely opening the sketch must not rewrite it.
    if (res.status && res.status.solved !== false && !res.status.conflicts?.length) this.sketchOpen.draft = foldSolution({ ...draft, temp: [] }, res.view.sketch);
    this.sketchOpen.openedJson = stableJson(toFeature(this.sketchOpen.draft));
    this.showSketch(res.view);
    return res.view;
  }

  /** Start a new, empty sketch on a standard plane at the end of the tree. Nothing is written until
   *  commitSketch: cancelling leaves the document exactly as it was. */
  async beginNewSketch(plane: 'front' | 'top' | 'right' | 'xz' | 'yz' | { kind: 'face' | 'feature'; id: string } = 'front'): Promise<SketchEditView | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s) return null;
    const id = `F${this.sdoc().seq}`;
    const draft = fromFeature({
      type: 'sketch', id, name: typeof plane === 'string' || plane.kind === 'feature' ? t('app.sketch.defaultName', { plane: refLabel(this.sdoc(), typeof plane === 'string' ? { kind: 'std', id: plane } : plane) }) : 'Sketch', plane: typeof plane === 'string' ? { kind: 'std', id: plane } : plane,
      points: [{ id: 'O', x: 0, y: 0, fixed: true }], entities: [], constraints: [],
    });
    const upTo = (this.rollbackCount() ?? this.sdoc().features.length) + 1;
    this.dropSketchSession();   // never start from a session left open: a new sketch begins from its own empty draft
    this.sketchOpen = { featureId: id, upTo, draft, baselineDof: null, isNew: true, undo: [], status: null };
    this.sketchSeq++;
    const res = await this.previewSketch(draft, upTo, true);
    if (!res.ok || !res.view) { this.sketchOpen = null; return null; }
    this.sketchOpen.baselineDof = res.status?.dof ?? null;
    this.sketchOpen.status = res.status ?? null;
    this.showSketch(res.view);
    return res.view;
  }

  /** A sketch tool produced a new draft: it becomes the draft at once (so the next tool step builds on it),
   *  the previous one goes on the sketch's own undo stack, and the kernel solves and previews it. */
  async applySketchDraft(draft: SketchDraft): Promise<SketchPreview> {
    draft = pruneMarkOffsets(pruneDimPlacement(draft));   // a deleted dimension takes its hand-placed position with it
    if (this.realLoad) await this.whenReal();
    const open = this.sketchOpen;
    if (!open) return { ok: false, hint: 'no sketch open' };
    open.drag = null;   // a tool step ends any drag
    const prev = open.draft;
    open.undo.push(prev);
    open.draft = draft;
    const r = await this.updateSketch(draft, 0);
    // a solve the kernel refused (it would shrink a curve to a point) leaves the edit out: the previous draft stays
    if (r.refused && this.sketchOpen === open && open.draft === draft) { open.undo.pop(); open.draft = prev; }
    else open.redo = [];
    return r;
  }

  /** Undo the last tool edit in the open sketch. False when there is nothing to undo. */
  async undoSketch(): Promise<boolean> {
    const open = this.sketchOpen;
    const prev = open?.undo.pop();
    if (!open || !prev) return false;
    open.drag = null;
    (open.redo ??= []).push(open.draft);
    open.draft = prev;
    await this.updateSketch(prev, 0);   // the solver's verdict (the DOF badge) is the one of the draft taken back to
    return true;
  }

  /** Redo the last undone step of the open sketch. False when there is nothing to redo. */
  async redoSketch(): Promise<boolean> {
    const open = this.sketchOpen;
    const next = open?.redo?.pop();
    if (!open || !next) return false;
    open.drag = null;
    open.undo.push(open.draft);
    open.draft = next;
    await this.updateSketch(next, 0);
    return true;
  }

  /** One pointer move of a point drag (Select tool on a point handle). The first move of a drag remembers the draft and the
   *  solver's verdict from before it; each move pins the point where the pointer is and previews the solve (debounced like
   *  updateSketch). A move the solver cannot follow is refused: the last good sketch stays on screen. */
  async dragSketchPoint(pointId: string, u: number, v: number, delayMs = 100): Promise<SketchPreview> {
    if (this.realLoad) await this.whenReal();
    const open = this.sketchOpen;
    if (!open) return { ok: false, hint: 'no sketch open' };
    if (!open.draft.points.some((p) => p.id === pointId)) return { ok: false, hint: `no point ${pointId}` };
    open.drag ??= { start: open.draft, status: open.status, view: this.sketchViewNow, last: null, lastResult: null };
    const drag = open.drag;
    const next = movePoint(open.draft, pointId, u, v);
    drag.last = next; drag.lastResult = null;
    const r = await this.updateSketch(next, delayMs);
    if (!r.stale && drag.last === next) drag.lastResult = r;
    return r;
  }

  /** The point drag ended (pointer up). The drop is one undo step when the point moved: its pin is dropped and the sketch is
   *  solved again without it, so the badge shows the sketch's own degrees of freedom and no later edit is held by it. A drag
   *  the solver never followed is no step: the draft, the verdict and the view are the ones from before it, and `hint` says
   *  why. With no drag under way it does nothing (ok, no view). */
  async endSketchDrag(): Promise<SketchPreview> {
    if (this.realLoad) await this.whenReal();
    const open = this.sketchOpen;
    const drag = open?.drag;
    if (!open || !drag) return { ok: true };
    // the last move may still wait for its debounce: solve it now
    if (drag.last && !drag.lastResult) {
      const r = await this.updateSketch(drag.last, 0);
      if (!r.stale) drag.lastResult = r;
    }
    if (this.sketchOpen !== open || open.drag !== drag) return { ok: true, stale: true };
    open.drag = null;
    const refusedHint = drag.lastResult && !drag.lastResult.ok ? drag.lastResult.hint : undefined;
    const tans = (d: SketchDraft): string => JSON.stringify(d.entities.map((e) => [e.id, (e as { tangents?: unknown }).tangents ?? null]));
    const moved = open.draft !== drag.start && (open.draft.points.some((p) => {
      const q = drag.start.points.find((x) => x.id === p.id);
      return !q || q.x !== p.x || q.y !== p.y;
    }) || tans(open.draft) !== tans(drag.start));
    const back = (): SketchPreview => {
      open.draft = drag.start;
      open.status = drag.status;
      if (drag.view && this.sketchViewNow !== drag.view) this.showSketch(drag.view);
      return { ok: false, hint: refusedHint ?? 'app.sketch.conflict', ...(drag.status ? { status: drag.status } : {}) };
    };
    if (!moved) return back();
    // the drop: the solver's positions stay, the pin goes
    const settle = await this.updateSketch({ ...open.draft, temp: [] }, 0);
    if (settle.stale) return settle;
    if (!settle.ok || !settle.view) return back();
    open.undo.push(drag.start);
    open.redo = [];
    return { ...settle, ...(refusedHint ? { hint: refusedHint } : {}) };
  }

  /** Drag a point: preview the pinned draft on the sketch's own partial regen.
   *  Debounced ~100 ms; a newer drag supersedes an older one (stale:true, no view).
   *  On failure the previous good sketch stays on screen and `hint` says why. */
  async updateSketch(draft: SketchDraft, delayMs = 100): Promise<SketchPreview> {
    if (this.realLoad) await this.whenReal();
    const seq = ++this.sketchSeq;
    if (this.sketchTimer) clearTimeout(this.sketchTimer);
    this.sketchWake?.();
    let wake: () => void = () => {};
    await new Promise<void>((resolve) => {
      wake = resolve;
      this.sketchWake = resolve;
      this.sketchTimer = setTimeout(() => { this.sketchTimer = null; resolve(); }, delayMs);
    });
    if (this.sketchWake === wake) this.sketchWake = null;
    if (seq !== this.sketchSeq) return { ok: true, stale: true };
    this.sketchTimer = null;
    const open = this.sketchOpen;
    if (!open) return { ok: false, hint: 'no sketch open' };
    while (this.sketchInflight) {
      await this.sketchInflight.catch(() => {});
      if (seq !== this.sketchSeq) return { ok: true, stale: true };
    }
    const running = this.previewSketch(draft, open.upTo, open.isNew);
    this.sketchInflight = running;
    let res: Awaited<typeof running>;
    try { res = await running; } finally { if (this.sketchInflight === running) this.sketchInflight = null; }
    if (seq !== this.sketchSeq) return { ok: true, stale: true };
    // A solve the kernel refused because it would shrink a curve to a point (a drag onto a line's own
    // midpoint, a constraint that collapses a rectangle): keep the last good sketch and say why.
    if (refusedBy(res.status)) return { ok: false, hint: problemHint(res.status), status: res.status, refused: true };
    // A drag the solver could not absorb comes back as a successful regen that
    // echoes the sketch unsolved (status.solved false): refuse it, keep the
    // last good solved sketch on screen (the point snaps back).
    // The hint and the badge go by the sketch as it was before the drag (its own constraints, no pin), and the badge keeps
    // that verdict: the refused, pinned solve is not the sketch's state.
    if (draft.temp.length && res.status && res.status.solved === false) {
      const base = open.drag ? open.drag.status : open.status;
      const hint = (base?.dof ?? open.baselineDof) === 0 ? 'app.sketch.fullyDefined' : 'app.sketch.conflict';
      return { ok: false, hint, status: res.status };
    }
    if (res.ok && res.view) {
      open.status = res.status ?? null;
      // Fold the solver's result into the draft: regen only re-solves on expr
      // changes, so the committed sketch must carry the solved coordinates. The drag pin is not kept: the next
      // move pins the point again, and no later edit or solve is ever held by a point where a drag once was.
      open.draft = withExprValues(foldSolution({ ...draft, temp: [] }, res.view.sketch), scopeOf(this.document()).values);
      this.showSketch(res.view);
      return { ok: true, view: res.view, status: res.status };
    }
    // nothing is left to solve (an undo back to an empty sketch): the verdict of the sketch that was there no longer applies
    if (!draft.points.length && !draft.entities.length) open.status = res.status ?? null;
    return { ok: false, hint: res.hint, status: res.status };
  }

  /** Commit the open sketch as exactly one replace edit (the temporary drag fix is
   *  dropped) and close the sketch overlay. Null when no sketch is open. */
  async commitSketch(): Promise<EditResult | null> {
    if (this.realLoad) await this.whenReal();
    const open = this.sketchOpen;
    if (!open) return null;
    this.sketchOpen = null;
    this.closeSketchPreview();
    this.view.setSketchEdit(null);
    const feature = toFeature(open.draft);
    // a sketch opened and closed without a change is no history step (a round trip through the pencil must not leave an Undo that does nothing)
    if (!open.isNew) {
      const was = this.sdoc().features.find((f) => f.id === open.featureId);
      if (was && (stableJson(was) === stableJson(feature) || (open.openedJson !== undefined && open.openedJson === stableJson(feature)))) { await this.refresh(); return { ok: true, record: null } as unknown as EditResult; }
    }
    this.skipGuardOnce();
    return this.edit([open.isNew ? { op: 'add', feature } : { op: 'replace', id: open.featureId, feature }], open.isNew ? 'new sketch' : 'sketch');
  }

  private sketchFrameNow: ViewFrame | null = null;
  private showSketch(v: SketchEditView): void {
    this.sketchFrameNow = v.frame;
    this.sketchViewNow = v;
    this.view.setSketchEdit(this.withHandles(v));
    // lettering: the outlines come from the kernel; draw the sketch again when they have arrived
    void ensureTextOutlines(v.sketch as never, (spec) => this.fetchTextOutline(spec), () => { if (this.sketchOpen && this.sketchFrameNow === v.frame) this.view.setSketchEdit(this.withHandles(v)); this.onTextOutlines?.(); }).catch(() => {});
  }

  /** The view of the sketch with its spline tangent handles: a handle point and an arm for every fit point (on screen only, never in the document). */
  private withHandles(v: SketchEditView): SketchEditView {
    if (!v.sketch.entities.some((e) => e.type === 'spline')) return v;
    const shaped = withHandleShapes(v.sketch as never, v.fitTangents as never);
    return { ...v, sketch: { ...v.sketch, points: shaped.points, entities: shaped.entities } as never };
  }

  /** Drag the tangent handle of fit point `point` of spline `spline` to the plane spot (u, v): the tangent is set on the draft and the sketch solved again. */
  async dragSketchTangent(spline: string, point: string, u: number, v: number, delayMs = 100): Promise<SketchPreview> {
    if (this.realLoad) await this.whenReal();
    const open = this.sketchOpen;
    if (!open) return { ok: false, hint: 'no sketch open' };
    const at = open.draft.points.find((p) => p.id === point);
    if (!at || !open.draft.entities.some((e) => e.id === spline && e.type === 'spline')) return { ok: false, hint: `no spline point ${spline}:${point}` };
    open.drag ??= { start: open.draft, status: open.status, view: this.sketchViewNow, last: null, lastResult: null };
    const drag = open.drag;
    const d: Vec2 = tangentFromHandle(at, { x: u, y: v }, handleScale(open.draft, spline));
    const next = withTangent(open.draft, spline, point, d);
    drag.last = next; drag.lastResult = null;
    const r = await this.updateSketch(next, delayMs);
    if (!r.stale && drag.last === next) drag.lastResult = r;
    return r;
  }

  /** Called when new text outlines arrived (the app redraws its panel and highlight). */
  onTextOutlines: (() => void) | null = null;
  /** The kernel's polylines for a text entity (docs/text.md, textOutline). Throws the kernel's message. */
  async fetchTextOutline(spec: Record<string, unknown>): Promise<TextOutlineData> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k) throw new Error('no kernel');
    const r = await k.request({ type: 'textOutline', ...spec }) as { ok: boolean; result?: unknown; error?: { message?: string } | string };
    if (!r.ok) throw new Error(typeof r.error === 'string' ? r.error : r.error?.message ?? 'textOutline failed');
    return r.result as TextOutlineData;
  }
  /** The kernel's fit of an equation curve (docs/equation-curve.md, equationCurve) with the document's variables: the points, or
   *  `{error: "<code>: <message>"}` when the kernel refuses the formulas. Throws only when there is no kernel. */
  async fetchEquationCurve(spec: EquationSpec): Promise<EquationResult> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k) throw new Error('no kernel');
    const variables = ((this.document() as { variables?: unknown } | null)?.variables ?? []) as unknown[];
    const r = await k.request({ type: 'equationCurve', ...spec, variables }) as { ok: boolean; result?: unknown; error?: { message?: string } | string };
    if (!r.ok) return { error: typeof r.error === 'string' ? r.error : r.error?.message ?? 'equationCurve failed' };
    return r.result as EquationResult;
  }
  /** The plane frame of the open sketch (null when none is open). */
  sketchFrame(): ViewFrame | null {
    return this.sketchOpen ? this.sketchFrameNow : null;
  }

  /** The solver's verdict on the open sketch (degrees of freedom, conflicts), from the last preview. */
  sketchStatus(): SketchSolverStatus | null {
    return this.sketchOpen?.status ?? null;
  }

  /** Ask the solver about a draft without touching the session: nothing is shown, nothing goes on the undo stack. Used to
   *  suggest constraints (Fully Define) and to find out how defined each entity is. Null when no sketch is open or the
   *  regen gave no verdict. */
  async probeSketch(draft: SketchDraft): Promise<SketchSolverStatus | null> {
    if (this.realLoad) await this.whenReal();
    const open = this.sketchOpen;
    if (!open) return null;
    const r = await this.previewSketch(draft, open.upTo, open.isNew);
    return r.status ?? null;
  }

  /** The draft being edited in the open sketch session (null when none). The
   *  shell drags on top of this so folds from earlier drags are kept. */
  sketchDraft(): SketchDraft | null {
    return this.sketchOpen?.draft ?? null;
  }

  /** Close the sketch overlay without writing anything. */
  async cancelSketch(): Promise<void> {
    this.sketchOpen = null;
    this.dropSketchSession();
    this.closeSketchPreview();
    this.view.setSketchEdit(null);
  }

  /** End the open sketch session (if any) and clear its overlay in the viewport; nothing is written to the document. */
  private dropSketchSession(): void {
    if (!this.sketchOpen) return;
    this.sketchOpen = null;
    this.closeSketchPreview();
    this.view.setSketchEdit(null);
  }

  /** After the document changed under an open sketch (a delete, an undo, a redo): when the sketch's feature is gone the session
   *  closes (its draft is dropped, the overlay cleared); otherwise its place in the tree is read again. A new, unsaved sketch has
   *  no feature yet and stays. */
  private reconcileSketchSession(ids: string[]): void {
    const open = this.sketchOpen;
    if (!open || open.isNew) return;
    const at = ids.indexOf(open.featureId);
    if (at < 0) this.dropSketchSession(); else open.upTo = at + 1;
  }

  private closeSketchPreview(): void {
    this.sketchSeq++;
    if (this.sketchTimer) { clearTimeout(this.sketchTimer); this.sketchTimer = null; }
    this.sketchWake?.();
    this.sketchWake = null;
  }

  /** Speculative regen of the sketch on its partial upTo tag; no document write. */
  private async previewSketch(draft: SketchDraft, upTo: number, isNew = false): Promise<{ ok: boolean; view?: SketchEditView; hint?: string; status?: SketchSolverStatus }> {
    const s = this.session;
    if (!s) return { ok: false, hint: 'no document loaded' };
    const feature = toFeature(draft, { includeTemp: true });
    const r = await s.preview([isNew ? { op: 'add', feature, index: upTo - 1 } : { op: 'replace', id: draft.id, feature }], { upTo, solveSketches: true });
    // a prefix with no solid yet (a first sketch) has no body but still carries its sketches
    const sketches = r.body?.sketches ?? r.sketches;
    if (r.ok && sketches) {
      const entry = sketches.find((x) => x.id === draft.id);
      if (entry) return { ok: true, view: { featureId: draft.id, frame: entry.frame, sketch: entry.sketch, status: entry.status, ...((entry as { fitTangents?: SketchEditView['fitTangents'] }).fitTangents ? { fitTangents: (entry as { fitTangents?: SketchEditView['fitTangents'] }).fitTangents } : {}) }, status: entry.status };
      return { ok: false, hint: 'sketch missing from the regen reply' };
    }
    const hint = r.hints?.map((h) => h.hint).join('; ') || r.schemaError || 'sketch did not solve';
    return { ok: false, hint };
  }

  /** Change the variables, the configurations or both (with the features a rename rewrites) as one undo step. The kernel rebuilds the
   *  candidate first; on failure nothing changes and the features that failed are returned. */
  applyDocPatch(patch: DocPatch, reason: string): Promise<{ ok: true } | { ok: false; errors: Array<{ feature: string; code: string }> }> { return this.serial(() => this.applyDocPatchNow(patch, reason)); }
  private async applyDocPatchNow(patch: DocPatch, reason: string): Promise<{ ok: true } | { ok: false; errors: Array<{ feature: string; code: string }> }> {
    const s = this.session;
    if (!s) return { ok: false, errors: [] };
    this.store.busy.value = true;
    try {
      const r = await setDocFields(s, patch, reason);
      if (!r.ok) { this.store.notify(r.errors.map((e) => `${e.feature}: ${e.code}`).join('; ') || 'rebuild failed', 'error'); return r; }
      this.docSteps.set(r.record.id, { patch, reason });
      this.redoStack = [];
      await this.refresh();
      return { ok: true };
    } finally {
      this.store.busy.value = false;
    }
  }

  document(): PartDoc | null {
    const d = this.hasDoc() ? this.sdoc() : null;
    if (!d) return d;
    const m = this.merged;
    if (m && m.base === d && m.name === this.docName && m.material === this.material && m.extraRev === this.extraRev && m.fontRev === this.fontPool.rev) return m.out;
    const fonts = this.session ? this.fontPool.fieldsFor(d) : [];   // before the session exists the document's own fonts field stands
    const extra = Object.keys(this.docExtra).length || fonts.length ? { ...this.docExtra, ...(fonts.length ? { fonts } : {}) } : null;
    if (this.docName === null && this.material === null && !extra) return d;
    const out = { ...d, ...(this.docName !== null ? { name: this.docName } : {}), ...(this.material !== null ? { material: this.material } : {}), ...(extra ? structuredClone(extra) : {}) } as PartDoc;
    this.merged = { base: d, name: this.docName, material: this.material, extraRev: this.extraRev, fontRev: this.fontPool.rev, out };
    return out;
  }
  /** The document with the app-level name, material and viewer fields applied, kept while none of them (nor the session's document) changed. */
  private merged: { base: PartDoc; name: string | null; material: string | null; extraRev: number; fontRev: number; out: PartDoc } | null = null;
  private extraRev = 0;

  /** Keep a viewer-state field (the exploded view) in the document; `null` removes it. Not a history step and no rebuild. */
  setDocExtra(key: string, value: unknown | null): void { this.putExtra(key, value); }
  /** A document field as it is held (not a copy: read only). */
  docExtraValue(key: string): unknown { return this.docExtra[key]; }
  private putExtra(key: string, value: unknown | null): void {
    this.extraRev++;
    this.extraRev++;
    if (value === null || value === undefined) delete this.docExtra[key]; else this.docExtra[key] = structuredClone(value);
  }
  /** Called after an undo or redo changed a field set with `setUndoableExtra` (the app redraws what shows it). */
  onExtraChange: ((key: string) => void) | null = null;
  /** Like `setDocExtra`, but one undo step (and redo), in order with the session's edits and the material changes. No rebuild: the field is not geometry.
   *  Use `null` for none. The cosmetic knurls are kept this way. */
  setUndoableExtra(key: string, value: unknown | null): void {
    if (!this.hasDoc()) return;
    const before = this.docExtra[key] === undefined ? null : structuredClone(this.docExtra[key]);
    this.materialSteps.push({ at: this.session?.history().length ?? 0, before, after: value === undefined ? null : structuredClone(value), extra: key });
    this.putExtra(key, value);
    this.redoStack = [];
  }

  /** Several document fields in ONE undo step (a plugin run writes its colours and its record together). `null` removes a field. */
  setUndoableExtras(fields: Record<string, unknown | null>, opts: { withLastEdit?: boolean } = {}): void {
    if (!this.hasDoc()) return;
    const multi = Object.entries(fields).map(([key, value]) => ({ key, before: this.docExtra[key] === undefined ? null : structuredClone(this.docExtra[key]), after: value === undefined ? null : structuredClone(value) }));
    if (!multi.length) return;
    this.materialSteps.push({ at: this.session?.history().length ?? 0, before: null, after: null, multi, ...(opts.withLastEdit ? { chain: true } : {}) });
    for (const m of multi) this.putExtra(m.key, m.after);
    this.redoStack = [];
  }

  /** The kernel's `drawing` request for the current state, for the Drawings workspace (null with no document). */
  drawingQuery(): DrawingQuery | null { return this.session ? drawingQuery(this.session) : null; }

  /** Components of the assembly as the kernel reported them at the last rebuild: id, remaining degrees of freedom (0 = fixed or fully mated), placement. */
  components(): AsmComponent[] { return this.asmComponents; }

  /** The `assembly` report of the last regen (total and per-component freedom, redundant and conflicting mates) and the detail of rejected features. */
  assemblyExtra(): AsmExtra { return this.asmExtra; }

  /** Attach a `LinkedComponentRef` to an `insertPart` feature in the open assembly document. */
  async linkInsertedPart(featureId: string, ref: Omit<LinkedComponentRef, 'sourceHash'> & { sourceHash?: string }): Promise<EditResult> {
    const doc = this.document();
    if (!doc) return { ok: false, record: null, errors: [] };
    const ops = linkInsertedPartOps(doc as never, featureId, ref);
    return ops.length ? this.edit(ops, 'link component') : { ok: true, record: null, errors: [] };
  }

  /** Status of all linked external components in the open assembly document against `availableSources`. */
  getLinkedComponentStatus(availableSources: AvailableSourcesInput = []): LinkedComponentStatus[] {
    return getLinkedComponentStatus(this.document() as never, availableSources);
  }

  /** Sync all (or specified) linked `insertPart` components and their shared instances with `availableSources`. */
  async updateLinkedComponents(availableSources: AvailableSourcesInput, featureIds?: readonly string[]): Promise<{ ok: boolean; updatedIds: string[] }> {
    const doc = this.document();
    if (!doc) return { ok: false, updatedIds: [] };
    const { ops, updatedIds } = updateLinkedComponentsOps(doc as never, availableSources, featureIds);
    if (!ops.length) return { ok: true, updatedIds: [] };
    const res = await this.edit(ops, 'update linked components');
    return { ok: res.ok, updatedIds: res.ok ? updatedIds : [] };
  }

  /** Break the external link on an `insertPart` feature, converting it into a standalone embedded copy. */
  async breakComponentLink(featureId: string): Promise<EditResult> {
    const doc = this.document();
    if (!doc) return { ok: false, record: null, errors: [] };
    const ops = breakComponentLinkOps(doc as never, featureId);
    return ops.length ? this.edit(ops, 'break component link') : { ok: true, record: null, errors: [] };
  }

  /** Toggle flexible vs rigid subassembly articulation on an `insertPart` feature. */
  async setSubassemblyFlexible(featureId: string, flexible: boolean): Promise<EditResult> {
    const doc = this.document();
    if (!doc) return { ok: false, record: null, errors: [] };
    const ops = setSubassemblyFlexibleOps(doc as never, featureId, flexible);
    return ops.length ? this.edit(ops, 'toggle flexible subassembly') : { ok: true, record: null, errors: [] };
  }

  /** Whether an `insertPart` feature in the open assembly is marked as a flexible subassembly. */
  isSubassemblyFlexible(featureId: string): boolean {
    return isSubassemblyFlexible(this.document() as never, featureId);
  }

  /** All assembly mates including lifted internal mates of flexible subassemblies. */
  expandFlexibleSubassemblyMates(): ExpandedMatesResult {
    return expandFlexibleSubassemblyMates(this.document() as never);
  }

  /** Volume (mm3, unit density) and solid count of a part document, asked of the kernel under a tag of its own so the open document is untouched. */
  async partMass(part: unknown): Promise<{ volume: number | null; error?: string }> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    return s ? partMassProps(s, part) : { volume: null, error: 'no document loaded' };
  }

  /** Per-component B-rep mass properties and mate face geometry for URDF export. */
  async urdfData(): Promise<UrdfKernelData> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    const d = this.document();
    if (!s || !d) return { componentMass: new Map(), faceGeo: new Map() };
    return urdfKernelData(s, d as unknown as { features?: Array<Record<string, unknown>> });
  }

  /** Set the part's material (its name, e.g. "Mild steel"). One undo step, in order with the session's edits; the session has no
   *  document-level op, so the name lives here and is applied to `document()` (so Save, autosave and Inspect see it).
   *  Returns false when the name is empty or already the material. */
  setMaterial(name: string): boolean {
    const s = this.session;
    const n = name.trim();
    if (!this.hasDoc() || !n) return false;
    const before = this.document()?.material ?? null;
    if (before === n) return false;
    this.materialSteps.push({ at: s?.history().length ?? 0, before: this.material, after: n });
    this.material = n;
    this.redoStack = [];
    return true;
  }

  /** Rename the part. The session has no document-level op, so the name lives here and is applied to `document()`
   *  (so Save and the top bar see it); it is not an undo step. */
  setPartName(name: string): void {
    const n = name.trim();
    if (this.hasDoc() && n) this.docName = n;
  }

  /** How many features the rollback marker lets through (null = the whole model). */
  rollbackCount(): number | null {
    return countOf(this.rollbackAnchor, (this.hasDoc() ? this.sdoc().features : []).map((f) => f.id));
  }

  /** Move the rollback marker: show the model as it was after the first `count` features (null = roll forward to the end).
   *  The document and history are untouched; features after the marker are not built. */
  async setRollback(count: number | null): Promise<void> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s) return;
    const ids = this.sdoc().features.map((f) => f.id);
    this.rollbackAnchor = count === null || count >= ids.length ? null : count <= 0 ? '' : ids[count - 1];
    this.store.busy.value = true;
    try { await this.refresh(); } finally { this.store.busy.value = false; }
  }

  private lastFrames = new Map<string, ViewFrame>();

  /** Remember the last live placement frames of sketches and reference planes so they can survive if an upstream
   *  reference is deleted or suppressed. */
  private recordFrames(body: ShownBody | null): void {
    if (!body) return;
    for (const s of body.sketches ?? []) {
      if (isValidFrame(s.frame)) this.lastFrames.set(s.id, s.frame);
    }
    for (const p of body.planes ?? []) {
      if (isValidFrame(p.frame)) this.lastFrames.set(p.id, p.frame);
    }
  }

  /** Last known placement frame of a sketch or reference plane, or null. */
  lastFrameOf(id: string): ViewFrame | null {
    return this.lastFrames.get(id) ?? null;
  }

  /** Delete these features (those that depend on one of them go too only when they are selected as well; otherwise the
   *  session refuses and says what still uses it). */
  async deleteFeatures(ids: string[]): Promise<EditResult | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s || !ids.length) return null;
    const ops = deleteOps(this.sdoc().features as unknown as Array<{ id: string }>, ids);
    return ops.length ? this.edit(ops, `delete ${ids.join(', ')}`) : null;
  }

  /** Delete these features while keeping directly dependent sketches/planes alive at their last known frozen pose. */
  async deleteAndDetach(ids: string[]): Promise<EditResult | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s || !ids.length) return null;
    const ops = detachDeleteOps(this.sdoc().features as unknown as Array<{ id: string }>, ids, (id) => this.lastFrameOf(id));
    return ops.length ? this.edit(ops, `detach and delete ${ids.join(', ')}`) : null;
  }

  /** Build everything again from the document. (The kernel keeps no regen cache, so every build is already a full one.) */
  async rebuild(): Promise<void> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return;
    this.store.busy.value = true;
    const own = this.beginJob('rebuild', this.sdoc().features.length, this.sdoc());
    try { await this.refresh(); } finally { this.endJob(own); this.store.busy.value = false; }
  }

  /** Names of every face, edge or corner on screen, for Select all. */
  pickableNames(mode: 'face' | 'edge' | 'vertex' | 'body'): string[] {
    const v = this.lastView;
    if (!v) return [];
    if (mode === 'body') return this.selModel()?.bodies().map((x) => x.name) ?? [];
    if (mode === 'face') return [...new Set<string>((v as unknown as { mesh?: { faceIds?: string[] } }).mesh?.faceIds ?? [])];
    const edges = v.edges ?? [];
    if (mode === 'edge') return edges.flatMap((e) => (e.key ? [e.key] : []));
    const out = new Set<string>();
    for (const e of edges) for (const p of [e.pts?.[0], e.pts?.[e.pts.length - 1]]) if (p) out.add(vertexName(p));
    return [...out];
  }

  /** Show the solid of a STEP file in the viewport (view only: it is not a feature of the part and the next edit replaces it). */
  async importStep(text: string, name: string): Promise<StepImportResult> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return { ok: false, code: 'noSession', message: 'no document loaded' };
    this.store.busy.value = true;
    try {
      const r = await importStepView(this.session, text, name);
      if (r.ok) { this.importedLookNow = r.look ?? null; this.view.setBody(r.view); this.importedView = r.view; this.lastView = withSmoothEdges(mergedView(r.view as never)); this.importedOnScreen = true; this.previewNodes = null; bumpViewportContent(); }
      return r;
    } finally { this.store.busy.value = false; }
  }

  private previewAbort: AbortController | null = null;
  private previewNodes: PreviewNode[] | null = null;
  /** The assembly tree of the mesh-only preview on screen, or null. */
  previewTree(): PreviewNode[] | null { return this.importedOnScreen ? this.previewNodes : null; }
  /** Show a large STEP file as a mesh-only preview (see files/stepPreview.ts); Cancel in the busy overlay stops it. */
  async importStepPreview(text: string): Promise<StepPreviewResult> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return { ok: false, code: 'failed', message: 'no document loaded' };
    this.store.busy.value = true;
    const ac = this.previewAbort = new AbortController();
    try {
      const r = await previewStep(text, { signal: ac.signal });
      if (r.ok) { this.importedLookNow = null; this.view.setBody(r.view); this.importedView = r.view; this.lastView = withSmoothEdges(mergedView(r.view as never)); this.importedOnScreen = true; this.previewNodes = r.nodes; bumpViewportContent(); }
      return r;
    } finally { if (this.previewAbort === ac) this.previewAbort = null; this.store.busy.value = false; }
  }

  /** Show the solid of a SolidWorks .SLDPRT file in the viewport (view only, like STEP). */
  async importSldprt(bytes: Uint8Array, name: string): Promise<StepImportResult> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return { ok: false, code: 'noSession', message: 'no document loaded' };
    this.store.busy.value = true;
    try {
      const r = await importSldprtView(this.session, bytes, name);
      if (r.ok) { this.importedLookNow = null; this.view.setBody(r.view); this.importedView = r.view; this.lastView = withSmoothEdges(mergedView(r.view as never)); this.importedOnScreen = true; this.previewNodes = null; bumpViewportContent(); }
      return r;
    } finally { this.store.busy.value = false; }
  }

  /** Show the bodies of a Fusion 360 .f3d / .f3z file in the viewport (view only, like STEP). */
  async importF3d(bytes: Uint8Array, name: string): Promise<StepImportResult> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return { ok: false, code: 'noSession', message: 'no document loaded' };
    this.store.busy.value = true;
    try {
      const r = await importF3dView(this.session, bytes, name);
      if (r.ok) { this.importedLookNow = null; this.view.setBody(r.view); this.importedView = r.view; this.lastView = withSmoothEdges(mergedView(r.view as never)); this.importedOnScreen = true; this.previewNodes = null; bumpViewportContent(); }
      return r;
    } finally { this.store.busy.value = false; }
  }

  /**
   * A SolidWorks .SLDPRT as an editable part: the kernel reads the solid of the file, writes it out as STEP and the part holds it as an
   * imported body (see files/sldprtImport.ts). Nothing is shown or changed here; the caller loads `part`. When the part cannot be built
   * the result says why, and `importSldprt` shows the body view-only instead.
   */
  async sldprtPart(bytes: Uint8Array, name: string, onStage?: Parameters<typeof sldprtAsPart>[3]): Promise<SldprtPartResult> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k) return { ok: false, code: 'noSession', message: 'no document loaded' };
    this.store.busy.value = true;
    try { return await sldprtAsPart(k, bytes, name, onStage); } finally { this.store.busy.value = false; }
  }

  /** The bodies of the last view-only import (STEP, SolidWorks, SketchUp) as STEP text, its surface bodies included (null when there is
   *  none or the kernel cannot write it): what Repair turns into an editable part. Imports live on the kernel's `imp` tag. */
  async importedStep(name: string): Promise<string | null> {
    const k = this.transport();
    if (!k) return null;
    try {
      const r = await k.request({ type: 'step', tag: 'imp', name });
      return r.ok && typeof r.result === 'string' && r.result.includes('ISO-10303-21') ? r.result : null;
    } catch { return null; }
  }

  /** Show a SketchUp .skp file in the viewport (view only, like STEP): faces coloured by their SketchUp materials. `opts.hidden` also brings in hidden geometry. */
  async importSkp(bytes: Uint8Array, name: string, opts: { hidden?: boolean; maxFaces?: number; up?: SkpOrient } = {}): Promise<SkpImportResult> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return { ok: false, code: 'noSession', message: 'no document loaded' };
    this.store.busy.value = true;
    try {
      const r = await importSkpView(this.session, bytes, name, opts);
      if (r.ok) { this.importedLookNow = r.look; this.importedOnScreen = true; this.previewNodes = null; this.view.setBody(r.view); this.importedView = r.view; this.lastView = withSmoothEdges(mergedView(r.view as never)); bumpViewportContent(); }
      return r;
    } finally { this.store.busy.value = false; }
  }

  /** Read a SketchUp file for the reference-mesh path: the same kernel answer as `importSkp`, but nothing is shown and the part is untouched
   *  (the caller turns the answer into a record of the document's `meshes`, see files/skpMesh.ts). The face limit is the mesh path's own. */
  async readSkp(bytes: Uint8Array, name: string, opts: { hidden?: boolean; maxFaces?: number } = {}): Promise<SkpImportResult> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return { ok: false, code: 'noSession', message: 'no document loaded' };
    this.store.busy.value = true;
    try { return await importSkpView(this.session, bytes, name, { ...opts, up: 'z' }); } finally { this.store.busy.value = false; }
  }

  features(): Array<{ id: string; type: string; name?: string }> {
    return this.hasDoc()
      ? this.sdoc().features.map((f) => ({ id: f.id, type: f.type, name: f.name }))
      : [];
  }

  /** The design-check policy now in force (rule modes, limits), or null for none. The app sets it. */
  policy: (() => CheckPolicy | null) | null = null;
  /** Called with every finished policy check (after an edit), for the panel and the status chip. */
  onCheck: ((r: { report: ProfileReport; revision: number; policy: CheckPolicy }) => void) | null = null;
  private unguarded = false;
  private baseline: { revision: number; key: string; issues: Issue[] } | null = null;
  private afterTimer: ReturnType<typeof setTimeout> | null = null;
  private afterRunning = false;
  private afterAgain = false;

  /** The next edit is not subject to Block rules (sketch confirmations). */
  private skipGuardOnce(): void { this.unguarded = true; }

  private async rawCheck(profile: string | Record<string, unknown>, opts?: { samples?: number; maxIssues?: number }): Promise<ProfileReport | null> {
    const s = this.session;
    if (!s) return null;
    try { return await runProfile(s, profile, opts); } catch (e) { this.store.notify((e as Error).message, 'error'); return null; }
  }

  private async baselineFor(p: CheckPolicy): Promise<Issue[] | null> {
    const key = JSON.stringify(p.profile);
    if (this.baseline && this.baseline.revision === this.revision && this.baseline.key === key) return this.baseline.issues;
    const report = await this.rawCheck(p.profile);
    if (!report) return null;
    this.baseline = { revision: this.revision, key, issues: report.issues };
    return report.issues;
  }

  /** After an edit: the message to reject it with when a Block rule has new violations, else null (and the result is the new baseline). */
  private async blockCheck(p: CheckPolicy, before: Issue[]): Promise<string | null> {
    const report = await this.rawCheck(p.profile);
    if (!report) return null;
    const fresh = blockedIssues(before, report.issues, p.blocking);
    if (fresh.length) return blockMessage(fresh, p.titles);
    this.baseline = { revision: this.revision, key: JSON.stringify(p.profile), issues: report.issues };
    this.onCheck?.({ report, revision: this.revision, policy: p });
    return null;
  }

  /** Run the active profile shortly after the last edit; never two at once (a second request waits and reruns once). */
  private scheduleAfterEdit(delayMs = 400): void {
    if (this.afterTimer) clearTimeout(this.afterTimer);
    this.afterTimer = setTimeout(() => { this.afterTimer = null; void this.runAfterEdit(); }, delayMs);
  }
  private async runAfterEdit(): Promise<void> {
    if (this.afterRunning) { this.afterAgain = true; return; }
    const p = this.policy?.();
    if (!p || !p.afterEdit) return;
    this.afterRunning = true;
    try {
      const r = await this.checkProfile(p.profile);
      if (r) {
        this.baseline = { revision: r.revision, key: JSON.stringify(p.profile), issues: r.report.issues };
        this.onCheck?.({ report: r.report, revision: r.revision, policy: p });
      }
    } finally {
      this.afterRunning = false;
      if (this.afterAgain) { this.afterAgain = false; this.scheduleAfterEdit(0); }
    }
  }

  /** Counts the documents shown so far (every successful edit, patch, undo, redo and load: `refresh()` adds one); a design-check result carries the
   *  number it was made for and is stale once it moves. The agent link reports it as the document revision (docs/specs/mcp-token-efficiency-2026-11-16.md). */
  revision = 0;
  /** Names the document that is open: a new one is made at every `load`, so an agent can tell that the document was replaced (same revision numbers, other part). */
  documentId = '';
  private profileList: ProfileList | null = null;

  /** The built-in design-rule profiles and their rule parameters (asked once, then kept). Null without a document or on a kernel error. */
  async profiles(): Promise<ProfileList | null> {
    if (this.realLoad) await this.whenReal();
    if (this.profileList) return this.profileList;
    const s = this.session;
    if (!s) return null;
    try { this.profileList = withMould(await s.profiles()); } catch (e) { this.store.notify((e as Error).message, 'error'); return null; }
    return this.profileList;
  }

  /** Run a design-rule profile (built-in id or inline rules) on the part. Only when asked: never part of a rebuild.
   *  Shows the busy state and can be cancelled like a rebuild. `null` when cancelled, without a document or on a kernel error. */
  async checkProfile(profile: string | Record<string, unknown>, opts?: { samples?: number; maxIssues?: number }): Promise<{ report: ProfileReport; revision: number } | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s) return null;
    const revision = this.revision;
    this.store.busy.value = true;
    try {
      const report = await Promise.race([
        runProfile(s, profile, opts),
        new Promise<never>((_, reject) => { this.pendingCancel = () => reject(new Error('cancelled')); }),
      ]);
      return { report, revision };
    } catch (e) {
      if ((e as Error).message !== 'cancelled') this.store.notify((e as Error).message, 'error');
      return null;
    } finally {
      this.pendingCancel = null;
      this.store.busy.value = false;
    }
  }

  /** Set when the user pressed Cancel: a part still opening then fails with the kernel closed, which is what was asked, not a fault. */
  private cancelledAt = 0;
  /** What to say about a part that failed to open: a cancel is said as one, a kernel that stopped on its own is said plainly (the file is untouched). */
  openFailure(e: unknown): { text: string; level: 'info' | 'error' } {
    const m = (e as Error)?.message ?? String(e);
    const cancelled = Date.now() - this.cancelledAt < 15_000;
    this.cancelledAt = 0;
    if (cancelled) return { text: t('app.notice.openCancelled'), level: 'info' };
    if (/kernel closed/i.test(m)) return { text: t('app.notice.openKernelStopped'), level: 'error' };
    return { text: t('app.notice.openFailed', { message: userReason(e) }), level: 'error' };   // never the raw parser or kernel text
  }
  async cancel(): Promise<void> {
    this.cancelledAt = Date.now();
    if (this.previewAbort) { this.previewAbort.abort(); return; }
    this.pendingCancel?.();
    this.pendingCancel = null;
    this.kernel.cancel?.();
    if (!this.session) return;
    this.store.busy.value = true;
    try {
      // The new session starts with no history: carry the old one's undo stack over, cut back to the state that is shown
      // (a cancelled undo has already taken its step off the old stack, so then the old session's own document is the one).
      const old = this.session;
      const oldStack = this.stackOf(old);
      const keep = this.lastGoodHistory;
      const stale = oldStack !== null && oldStack.length < keep;
      const doc = stale ? old.document : this.lastGood ?? this.sdoc();
      const fresh = await this.kernel.open(doc);
      this.session = fresh;   // the font reload below asks the new kernel
      this.noteKernel();
      this.reportFontProblems(await this.fontPool.reload());
      fresh.forgetReplies?.();
      const freshStack = this.stackOf(fresh);
      if (oldStack && freshStack) {
        freshStack.push(...oldStack.slice(0, stale ? oldStack.length : keep));
        const seq = (old as unknown as { editSeq?: number }).editSeq;
        if (typeof seq === 'number') (fresh as unknown as { editSeq: number }).editSeq = seq;
      }
      this.session = fresh;
      this.snap = null;
      await this.refresh();
    } finally {
      this.store.busy.value = false;
    }
  }

  /** The last body handed to the viewer, with its surface bodies kept apart (`lastView` has them merged in). */
  private shown: ShownBody | null = null;
  /** The view of the preview on screen (null when the committed body is shown). */
  private previewView: { edges?: ViewEdge[]; mesh?: { positions: ArrayLike<number>; normals?: ArrayLike<number>; triFace?: ArrayLike<number>; faceIds?: string[] } } | null = null;
  /** The last body handed to the viewer (its box and sketch frames), for choosing sensible defaults. */
  private lastView: { box: { min: number[]; max: number[] }; sketches: Array<{ id: string; frame: { o: number[]; x?: number[]; y?: number[]; z: number[] } }>; edges?: ViewEdge[]; mesh?: { positions: ArrayLike<number>; normals?: ArrayLike<number>; triFace?: ArrayLike<number>; faceIds?: string[] } } | null = null;

  /** The plane frame (origin and three unit axes) of a sketch of the body on screen: where the size box puts a shape's profile. */
  sketchFrameOf(sketchId: string): { o: [number, number, number]; x: [number, number, number]; y: [number, number, number]; z: [number, number, number] } | null {
    const f = this.lastView?.sketches.find((x) => x.id === sketchId)?.frame;
    if (!f || !f.x || !f.y) return null;
    const v3 = (a: number[]): [number, number, number] => [a[0], a[1], a[2]];
    return { o: v3(f.o), x: v3(f.x), y: v3(f.y), z: v3(f.z) };
  }

  /** The selection model of what is on screen (faces, edges, bodies and the questions the Select commands ask); null when nothing is shown. */
  selModel(): SelModel | null {
    const view = this.lastView;
    if (!view) return null;
    if (this.selCache?.view === view) return this.selCache.model;
    const m = this.bodyFaces();
    if (!m && !view.edges?.length) return null;
    const model = new SelModel({ mesh: m, edges: view.edges ?? [], surfaceOf: (n) => this.surfaceOf(n), ...kernelBodies(this.importedOnScreen && this.importedView ? this.importedView : this.shown) });
    this.selCache = { view, model };
    return model;
  }
  private selCache: { view: object; model: SelModel } | null = null;
  /** The bodies of the preview on screen (the whole scene as it would be after the edit), or null when no preview is showing: what a preview's colours attach to. */
  previewModel(): SelModel | null {
    const v = this.previewView, m = v?.mesh;
    if (!v || !m || !m.normals || !m.triFace || !m.faceIds || m.positions.length === 0) return null;
    return new SelModel({ mesh: { positions: m.positions, normals: m.normals, triFace: m.triFace, faceIds: m.faceIds }, edges: v.edges ?? [], surfaceOf: (n) => this.surfaceOf(n) });
  }

  /** The bounding box of the body on screen (null when there is none). */
  bodyBox(): { min: number[]; max: number[] } | null {
    return this.lastView?.box ?? null;
  }

  /** The triangles of the body on screen (three vertices per triangle, xyz, millimetres); null when there is none. */
  bodyMesh(): { positions: ArrayLike<number> } | null {
    const m = this.lastView?.mesh;
    return m && m.positions.length > 0 ? m : null;
  }

  /** The mesh arrays of the body on screen with normals and face ids (what the handles measure faces from), or null. */
  bodyFaces(): { positions: ArrayLike<number>; normals: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] } | null {
    const m = this.lastView?.mesh;
    return m && m.normals && m.triFace && m.faceIds && m.positions.length > 0 ? { positions: m.positions, normals: m.normals, triFace: m.triFace, faceIds: m.faceIds } : null;
  }


  // ---- Inspect tools: read-only kernel queries on the current state. They never edit the document; null on a kernel error or no document. ----
  private async inspect<T>(go: (s: Session) => Promise<T | null>): Promise<T | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    if (!s) return null;
    try { return await go(s); } catch (e) { this.store.notify((e as Error).message, 'error'); return null; }
  }
  /** The outward normal of the shown face `face` at the mesh vertex nearest `at` (a plane touching a freeform face there), or null. */
  faceNormalAt(face: string, at: [number, number, number]): [number, number, number] | null {
    const m = this.lastView?.mesh;
    if (!m || !m.normals || !m.triFace || !m.faceIds) return null;
    const fi = m.faceIds.indexOf(face);
    if (fi < 0) return null;
    let best = -1, bd = Infinity;
    for (let t = 0; t < m.triFace.length; t++) {
      if (m.triFace[t] !== fi) continue;
      for (let k = 0; k < 3; k++) {
        const i = (t * 3 + k) * 3;
        const d = (m.positions[i] - at[0]) ** 2 + (m.positions[i + 1] - at[1]) ** 2 + (m.positions[i + 2] - at[2]) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    if (best < 0) return null;
    const n: [number, number, number] = [m.normals[best], m.normals[best + 1], m.normals[best + 2]];
    const l = Math.hypot(n[0], n[1], n[2]);
    return l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : null;
  }
  /** The limit surface of a SubD cage as plain triangles (the kernel's stateless `subdMesh`, no B-rep): the live preview while a cage point is dragged. Null on any failure (a half-way cage is not worth a message). */
  async subdMesh(data: { cage: unknown; creases?: unknown; corners?: unknown; symmetry?: unknown }, steps: number): Promise<{ positions: number[]; normals: number[]; indices: number[] } | null> {
    const s = this.session;
    if (!s) return null;
    try { return await sessionQuery<{ positions: number[]; normals: number[]; indices: number[] }>(s, { type: 'subdMesh', ...data, steps }); } catch { return null; }
  }
  /** What the kernel says about each lump of the shown result (its document name, volume and centre), asked for only when the document names bodies. */
  lumps: LumpInfo[] = [];
  /** Called when `lumps` changed (the app redraws its Bodies list). */
  onLumps: (() => void) | null = null;
  private lumpSeq = 0;
  private refreshLumps(): void {
    const seq = ++this.lumpSeq;
    const named = namesBodies(this.sdoc().features as unknown as Array<Record<string, unknown>>);
    const s = this.session;
    if (!named || !s) { if (this.lumps.length) { this.lumps = []; this.onLumps?.(); } return; }
    void queryMass(s).then((m) => { if (seq === this.lumpSeq) { this.lumps = (m?.bodies ?? []) as LumpInfo[]; this.onLumps?.(); } }).catch(() => { /* the names are a convenience: the list falls back to feature names */ });
  }
  /** The sheet metal state after each sheet feature of `doc` (default: the open document): flat pattern, bends and roles, from a regen on a scratch tag
   *  (no view, and the kernel's cache is keyed by the document, so a document it has just built costs no second build). Empty when the document has no sheet feature. */
  async sheetMetal(doc?: PartDoc): Promise<SheetEntry[]> {
    if (this.realLoad) await this.whenReal();
    const d = doc ?? (this.hasDoc() ? this.sdoc() : null);
    const k = this.transport();
    if (!d || !k || !d.features.some((f) => isSheetFeature(f.type))) return [];
    const { fonts: _fonts, ...plain } = d as PartDoc & { fonts?: unknown };
    const r = await k.request({ type: 'regen', tag: `${this.scratchTag}-sheet`, part: withPartDefaults('sheet', plain), opts: { noView: true } });
    if (r.trap || !r.ok || !r.result) return [];
    // the kernel lists the entries by feature id (E1 before F3, F10 before F9): put them in feature order, so the last one is the sheet as it is now
    const at = new Map(d.features.map((f, i) => [f.id, i]));
    const rank = (e: SheetEntry): number => at.get(e.id) ?? Number.MAX_SAFE_INTEGER;
    return ((r.result as { sheetMetal?: SheetEntry[] }).sheetMetal ?? []).filter((e) => e && e.flatPattern).sort((a, b) => rank(a) - rank(b));
  }
  /** A stateless sheet metal request (`sheetDxf`, `sheetBendTable`): the kernel's reply, or an Error with its message (the refusal names the field). */
  async sheetRequest<T>(msg: { type: string; [k: string]: unknown }): Promise<T> {
    const k = this.transport();
    if (!k) throw new Error('no kernel');
    const r = await k.request({ tag: this.scratchTag, ...msg });
    if (r.trap) throw new Error(`trap: ${String(r.trap)}`);
    if (!r.ok) { const e = r.error as { message?: string } | string | undefined; throw new Error(typeof e === 'string' ? e : e?.message ?? 'request failed'); }
    return r.result as T;
  }

  /** The kernel session of the shown document with its interference query, for the agent link's read-only measurement tools; null without one. */
  async measureSession(): Promise<{ kernel: Session; interference(): Promise<Interference | null> } | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    return s ? { kernel: s, interference: async () => queryInterference(s) } : null;
  }

  /** Volume, area, centre of mass and principal moments (unit density) of the body. */
  massProps(): Promise<MassRaw | null> { return this.inspect((s) => queryMass(s)); }
  /** The kernel's continuity check (G0 gap, G1 angle, G2 curvature difference) along the edges of `faces`, or of the whole body. Null without a kernel session or when the request fails. */
  continuity(faces: string[], q: { required: Level; whole: boolean }): Promise<ContReport | null> { return this.inspect((s) => queryContinuity(s, faces, q)); }
  mbdFromMates(densities?: Record<string, number>): Promise<unknown> { return this.inspect(async (s) => sessionQuery<unknown>(s, { type: 'mbdFromMates', ...(densities ? { densities } : {}) } as { type: 'mbdFromMates' }).catch(() => null)); }  mbdRun(q: { type: 'mbdRun' }): Promise<unknown> { return this.inspect(async (s) => sessionQuery<unknown>(s, q).catch(() => null)); }   // a mechanism run (kernel docs/mbd.md); null from a kernel without it The mates as joints: docs/mbd-mates.md
  curvatureMap(): Promise<ExactCurvatureBody[] | null> { return this.inspect(async (s) => readCurvatureBodies(await sessionQuery<unknown>(s, { type: 'curvatureMap' }))); }
  /** The control net of face `face` (the Freeform net, else the face's own: see netSource.ts), or the kernel's refusal. Null without a kernel session or when the request fails. */
  /** "Keep as Freeform" of the Control net: the dragged moves as one Freeform feature (one undo step); true when it was added. */
  keepAsFreeform(ops: Array<{ op: 'add'; feature: Record<string, unknown> }>): Promise<boolean> { return this.edit(ops as unknown as EditOp[], 'Keep as Freeform').then((r) => r.ok); }
  faceNet(face: string, settings?: FreeformSettings): Promise<NetData | NetRefusal | null> { return this.inspect((s) => faceNetOf((m) => sessionQuery<unknown>(s, m), face, settings)); }
  /** The exact curvature of a bare net on a `grid` (the kernel's `netCurvature`: stateless, cheap enough for every frame of a drag), or the kernel's refusal. Quiet on failure: a drag must not raise a notice per frame. */
  async netCurvature(net: NetData, grid: [number, number]): Promise<NetGridData | NetRefusal | null> {
    const s = this.session;
    if (!s) return null;
    try {
      const r = await sessionQuery<unknown>(s, { type: 'netCurvature', degree: net.degree, knots: net.knots, size: net.size, points: net.points, ...(net.weights ? { weights: net.weights } : {}), grid });
      return isRefusal(r) ? r : isNetGrid(r) ? r : null;
    } catch { return null; }
  }
  /** The kernel's measurement of one or two faces / edges. */
  measure(refs: Array<Record<string, unknown>>): Promise<KernelMeasure | null> { return this.inspect((s) => queryMeasure(s, refs)); }
  /**
   * The kernel's faceRun of flat faces (flat, centre, normal, reach, area, and the extrude / revolve / sweep each is the end of): as the faces are before the
   * feature `beforeId` when it is in the document (built on a scratch tag, so an already tapered Press Pull does not change its own reach), else on the shown
   * body. Null without a document or when the kernel has no faceRun.
   */
  async faceRun(faces: string[], beforeId?: string): Promise<FaceRunItem[] | null> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k || !this.hasDoc() || !faces.length) return null;
    const d = this.sdoc();
    const at = beforeId ? d.features.findIndex((f) => f.id === beforeId) : -1;
    let tag = this.session ? this.previewTagOf(this.session) : this.scratchTag;
    try {
      if (at >= 0) { tag = `${this.scratchTag}-run`; await this.scratchBuild({ ...d, features: d.features.slice(0, at), rollback: null } as PartDoc, false, tag); }
      const r = await k.request({ tag, type: 'faceRun', faces });
      if (r.trap || !r.ok) return null;
      return ((r.result as { items?: FaceRunItem[] } | undefined)?.items) ?? null;
    } catch { return null; }
  }
  /** What the kernel says about one face of the shown body: its surface kind (plane, cylinder, cone, sphere ...) and a point on it (the centre of its area). Null when it cannot say. */
  async faceFacts(face: string): Promise<{ surface: string; at: number[] | null } | null> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k || !this.hasDoc()) return null;
    const tag = this.session ? this.previewTagOf(this.session) : this.scratchTag;
    try {
      const r = await k.request({ tag, type: 'describe', names: [face] });
      if (r.trap || !r.ok) return null;
      const it = ((r.result as { items?: Array<{ found?: boolean; surface?: string; centroid?: number[] }> } | undefined)?.items ?? [])[0];
      if (!it || it.found === false || typeof it.surface !== 'string') return null;
      return { surface: it.surface, at: Array.isArray(it.centroid) && it.centroid.length === 3 ? it.centroid : null };
    } catch { return null; }
  }
  /**
   * The kernel's blendOptions for the picked edges as they are before the feature `beforeId` (built on a scratch tag, like faceRun): which round and chamfer
   * options the builders take, each with a plain reason when refused. Null without a document, without picks, or when the kernel has no blendOptions.
   */
  async blendOptions(kind: 'fillet' | 'chamfer', picks: unknown[], beforeId?: string): Promise<BlendOptionsReply | null> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k || !this.hasDoc() || !picks.length) return null;
    // not while a preview runs in the worker: both would queue there and each build the document
    while (this.previewInflight) await this.previewInflight;
    const d = this.sdoc();
    const at = beforeId ? d.features.findIndex((f) => f.id === beforeId) : -1;
    let tag = this.session ? this.previewTagOf(this.session) : this.scratchTag;
    try {
      if (at >= 0) { tag = `${this.scratchTag}-blend`; await this.scratchBuild({ ...d, features: d.features.slice(0, at), rollback: null } as PartDoc, false, tag); }
      const r = await k.request({ tag, type: 'blendOptions', kind, picks });
      if (r.trap || !r.ok || !r.result) return null;
      return r.result as BlendOptionsReply;
    } catch { return null; }
  }
  /**
   * Motion (docs/spec-motion-studies.md): the kernel's solvePoses on the shown assembly: each pose is `{mateId: value}` (degrees or mm), the reply has the
   * drivable mates and one solved pose per request. Read only (nothing is rebuilt or written). Null without a document or a kernel that has no solvePoses.
   */
  async solvePoses(poses: Array<Record<string, number>>, opts: { clearance?: number; contact?: boolean } = {}): Promise<SolveReply | { error: string; mate?: string } | null> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k || !this.hasDoc()) return null;
    const tag = this.session ? this.previewTagOf(this.session) : this.scratchTag;
    try {
      const r = await k.request({ tag, type: 'solvePoses', poses, ...opts });
      if (r.trap || !r.ok) return null;
      return r.result as SolveReply | { error: string; mate?: string };
    } catch { return null; }
  }
  /** Motion: the kernel's sweepDriver on the shown assembly: walk `driver` from `from` to `to` and say where and why it stops (limit, contact, solver, branch jump, range). */
  async sweepDriver(req: { driver: string; from?: number; to: number; clearance?: number; contact?: boolean; hold?: Record<string, number> }): Promise<SweepReply | { error: string; mate?: string } | null> {
    if (this.realLoad) await this.whenReal();
    const k = this.transport();
    if (!k || !this.hasDoc()) return null;
    const tag = this.session ? this.previewTagOf(this.session) : this.scratchTag;
    try {
      const r = await k.request({ tag, type: 'sweepDriver', ...req });
      if (r.trap || !r.ok) return null;
      return r.result as SweepReply | { error: string; mate?: string };
    } catch { return null; }
  }
  /** Pairs of solid bodies that share volume. */
  interference(): Promise<Interference | null> { return this.inspect((s) => queryInterference(s)); }
  /** The certified check of the intersection curves: the faces given against every face of the part, or (none given) the part against itself. A refusal of the kernel throws, so the Inspect card can say what to change. */
  async intersection(faces: string[]): Promise<IntersectionCheck | null> {
    if (this.realLoad) await this.whenReal();
    const s = this.session;
    return s ? queryIntersection(s, faces.length ? faces : 'body', 'body') : null;
  }

  /** Map each solid body key (`@body:<lowestFace>`) to its kernel lump index (0, 1, ...) when the kernel reported `faceBody`. */
  bodyLumpIndices(): Map<string, number> {
    const out = new Map<string, number>();
    const { faceBody } = kernelBodies(this.shown);
    const ids = this.bodyFaces()?.faceIds;
    if (!faceBody || !ids) return out;
    const groups = new Map<number, string[]>();
    for (let i = 0; i < faceBody.length && i < ids.length; i++) {
      const g = groups.get(faceBody[i]);
      if (g) g.push(ids[i]); else groups.set(faceBody[i], [ids[i]]);
    }
    for (const [idx, faces] of groups) if (faces.length) out.set(keyOf(faces), idx);
    return out;
  }

  /** STEP text of the current document, from the kernel (null when nothing is loaded). Optionally carries per-body RGB colors (0..1). */
  async exportStep(colors?: Record<string, [number, number, number]>): Promise<string | null> {
    if (this.realLoad) await this.whenReal();
    if (!this.session) return null;
    if (colors && Object.keys(colors).length) {
      const k = this.transport();
      if (k) {
        const tag = (this.session as unknown as { tag?: string }).tag ?? 'main';
        const r = await k.request({ type: 'step', tag, name: this.session.document.name, colors });
        if (r.trap) throw new Error(`trap: ${r.trap}`);
        if (!r.ok) throw new Error(typeof r.error === 'string' ? r.error : 'request failed');
        if (typeof r.result !== 'string') throw new Error('step did not return text');
        return r.result;
      }
    }
    return this.session.step();
  }

  /** The body meshed at an export quality / absolute chord height (the mesh on screen is not touched); null when nothing is loaded. */
  async exportMesh(o: { quality?: 'coarse' | 'normal' | 'fine'; chord_mm?: number }): Promise<ExportMeshReport | null> {
    if (this.realLoad) await this.whenReal();
    return this.session ? this.session.exportMesh(o) : null;
  }

  /** The edges of the body on screen: persistent key, the two faces they separate, and a point on each. */
  bodyEdges(): ViewEdge[] {
    return this.lastView?.edges ?? [];
  }

  /** The edges of the body drawn now: an editor's preview while one is on screen, else the body on screen (`bodyEdges`). What a click
   *  in the viewport names. */
  shownEdges(): ViewEdge[] {
    return this.previewView?.edges ?? this.bodyEdges();
  }

  /** `edgesBefore`, kept per feature and document state: an edges field reads every pick on it. */
  edgesBeforeCached(featureId: string): Promise<ViewEdge[]> {
    const k = `${featureId}@${this.revision}`;
    if (this.beforeCache?.k !== k) {
      const p = this.edgesBefore(featureId);
      this.beforeCache = { k, p };
      p.catch(() => { if (this.beforeCache?.p === p) this.beforeCache = null; });
    }
    return this.beforeCache.p;
  }
  private beforeCache: { k: string; p: Promise<ViewEdge[]> } | null = null;

  /** One click or box pick into a list field (`edges`, `faces`) of the editor of `featureId` (see listPick.ts). `names` are what was hit
   *  on `shown` (the body drawn when the pick was made); the edges field of a Fillet or Chamfer in the document is read on the body that
   *  feature is applied to. `current` and `selection` are read once that body is ready. Null when the pick changes nothing. */
  async pickIntoList(featureId: string | null, path: string, current: () => unknown, selection: () => string[], names: string[], chain: boolean, addOnly: boolean, shown: ViewEdge[] = this.shownEdges()): Promise<{ value: unknown[]; selection: string[] } | null> {
    const f = featureId && this.hasDoc() ? this.sdoc().features.find((x) => x.id === featureId) : undefined;
    const round = f?.type === 'fillet' || f?.type === 'chamfer';   // the edge fields that round edges between two faces of the body
    const before = path === 'edges' && round ? await this.edgesBeforeCached(featureId!).catch(() => null) : null;
    return listPick(path, current(), selection(), names, shown, chain, addOnly, before);
  }

  /** The edges of the body feature `featureId` is applied to (the features before it, built on a scratch tag; `smooth` marked as on
   *  screen). A feature that is not in the document yet is applied to the body on screen. */
  async edgesBefore(featureId: string): Promise<ViewEdge[]> {
    const d = this.hasDoc() ? this.sdoc() : null;
    const at = d ? d.features.findIndex((f) => f.id === featureId) : -1;
    if (!d || at < 0) return this.bodyEdges();
    if (!this.canScratchBuild()) return [];
    const built = await this.scratchBuild({ ...d, features: d.features.slice(0, at), rollback: null } as PartDoc, true, `${this.scratchTag}-chain`);
    const g = built.geometry;
    return g?.mesh && g.edges.length ? markSmoothEdges(g.mesh as unknown as BodyMesh, g.edges) : g?.edges ?? [];
  }

  /** Whether a new extrude of this sketch should be flipped so a cut goes into the material. */
  extrudeFlip(sketchId: string, op: 'add' | 'cut'): boolean {
    const v = this.lastView;
    const frame = v?.sketches.find((x) => x.id === sketchId)?.frame ?? null;
    // a sketch on a face of the body: the face's outward normal is the plane normal, so no bounding-box guess (see defaultFlip)
    const onFace = (this.sdoc().features as unknown as Array<{ id?: string; plane?: { kind?: string } }>).find((f) => f.id === sketchId)?.plane?.kind === 'face';
    return defaultFlip(op, frame, v?.box ?? null, onFace);
  }

  /** Where the body on screen lies from a cut of this sketch going the way `flip` says (see cutBodySide); null for a sketch on a face
   *  (its normal is the face's, the bounding box says nothing there) or when the sketch or the body is not known. */
  cutSide(sketchId: string, flip: boolean): 'toward' | 'away' | 'both' | null {
    const v = this.lastView;
    const onFace = (this.sdoc().features as unknown as Array<{ id?: string; plane?: { kind?: string } }>).find((f) => f.id === sketchId)?.plane?.kind === 'face';
    if (onFace) return null;
    return cutBodySide(v?.sketches.find((x) => x.id === sketchId)?.frame ?? null, v?.box ?? null, flip);
  }

  /** Whether this sketch's plane meets the body on screen (a new extrude of it should then add to the body). */
  sketchTouchesBody(sketchId: string): boolean {
    const v = this.lastView;
    return planeTouchesBox(v?.sketches.find((x) => x.id === sketchId)?.frame ?? null, v?.box ?? null);
  }

  /** The body to show: the whole model, or the first `rollbackCount()` features while rolled back. */
  private async bodyNow(s: Session): Promise<ShownBody | null> {
    const n = this.rollbackCount();
    let body: Awaited<ReturnType<Session['bodyForView']>>;
    let surfaces: ViewSurface[] | null = null;
    if (n === null) {
      body = await s.bodyForView();
      // the surface bodies come from the same regen (the session keeps its reply): no second request
      if (typeof s.regenReport === 'function') surfaces = hasSurfaceFeatures(this.sdoc().features as never) ? toViewSurfaces((await s.regenReport()).surfaces) : [];
    } else {
      const r = await s.preview([], { upTo: n });
      if (!r.ok) this.store.notify(r.hints?.map((h) => h.hint).join('; ') || r.schemaError || 'rolled-back model did not build', 'error');
      body = r.body ?? r.layers ?? null;   // no solid yet: the sketches, curves and planes are still shown
      if (r.surfaces !== undefined) surfaces = hasSurfaceFeatures(this.sdoc().features as never) ? toViewSurfaces(r.surfaces) : [];
    }
    const sheets = surfaces ?? (await this.surfacesFor(s, this.sdoc(), n));
    // a part that is only surfaces (an imported file with no valid solid) has no solid, sketch, curve or plane: the session reports null,
    // but the sheets are still to be drawn, so give them an empty body to hang on (withSurfaces sizes the box from the sheets)
    const base = body ?? (sheets.length ? ({ mesh: { positions: new Float32Array(0), normals: new Float32Array(0), triFace: new Int32Array(0), faceIds: [] }, edges: [], box: { min: [0, 0, 0], max: [0, 0, 0] }, sketches: [], curves: [], planes: [], markers: [] } as unknown as NonNullable<typeof body>) : null);
    return withSurfaces(base, sheets);
  }

  /**
   * The surface bodies (sheets) of a document. `Session.bodyForView` returns only the solid, so with a feature that makes a
   * sheet this asks the kernel for the regen reply itself (a second regen on its own tag); documents without one pay nothing.
   */
  private async surfacesFor(s: Session, doc: PartDoc, upTo: number | null, suffix = '-surf'): Promise<ViewSurface[]> {
    if (!hasSurfaceFeatures(doc.features as never)) return [];
    const k = (s as unknown as { kernel?: { request(m: unknown): Promise<{ ok?: boolean; result?: unknown }> } }).kernel;
    return fetchSurfaces(k, doc, `${this.previewTagOf(s)}${suffix}`, upTo);
  }

  /** The meshes of the surface bodies on screen (face names in `faceIds`), for measuring their faces as bodyFaces() does the solid's. */
  surfaceMeshes(): Array<{ positions: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] }> {
    return (this.shown?.surfaces ?? []).map((x) => x.mesh as unknown as { positions: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] });
  }
  /** The surface bodies on screen: feature id and the face names it owns. */
  surfaceBodies(): Array<{ id: string; faces: string[] }> {
    return (this.shown?.surfaces ?? []).map((x) => ({ id: x.id, faces: x.mesh.faceIds }));
  }
  /** The id of the surface body that owns this face or edge name (null for the solid, or a corner). */
  surfaceOf(name: string): string | null {
    return surfaceNames(this.shown).get(name) ?? null;
  }
  /** True while the viewport shows an imported STEP body (view only) that no edit has replaced yet. */
  private importedOnScreen = false;
  /** The body of the view-only import on screen: the kernel's body indices and names come from it (see selModel). */
  private importedView: unknown = null;
  hasImportedBody(): boolean { return this.importedOnScreen; }
  /** Colours of the imported body on screen (SketchUp materials), or null. Cleared with the body by the next edit. */
  private importedLookNow: SkpLook | null = null;
  importedLook(): SkpLook | null { return this.importedOnScreen ? this.importedLookNow : null; }
  /** Whether the part has a solid on screen (a part of surfaces only has none: no volume, no mass). */
  hasSolid(): boolean {
    return (this.shown?.mesh.triFace.length ?? 0) > 0;
  }

  /** Show this document again (its tab was brought back): wait for a background build, then publish its view, status and facts. */
  async reshow(): Promise<void> {
    await this.settled();
    // a view-only import (STEP, SketchUp, mesh preview) is not in the document: coming back to the tab shows it again instead of the empty part
    if (this.importedOnScreen && this.importedView) { this.view.setBody(this.importedView as never); bumpViewportContent(); return; }
    // nothing changed since this document last showed itself (an edit, undo, load or rollback always goes through refresh): put the same
    // body, markers and statuses back without asking the kernel again (the worker is shared, so that waited behind the other tabs' work)
    // and without rebuilding what was read from that body (smooth edges, selection model)
    if (this.session && this.published && this.published.revision === this.revision) {
      this.previewView = null; this.lastPreviewOps = null;
      this.show(this.shown);
      this.applyExtras(this.committedExtras);
      this.store.featureStatus.value = this.published.status;
      bumpViewportContent();
      return;
    }
    await this.refresh();
  }
  /** What the last refresh put out, for showing the document again unchanged (see reshow). */
  private published: { revision: number; status: Store['featureStatus']['value'] } | null = null;
  private async refresh(): Promise<void> {
    const s = this.session;
    if (!s) return;
    this.snap = null;
    this.importedOnScreen = false; bumpViewportContent();
    const ids = this.sdoc().features.map((f) => f.id);
    this.rollbackAnchor = repairAnchor(this.rollbackAnchor, this.lastIds, ids);
    this.lastIds = ids;
    this.reconcileSketchSession(ids);
    const body = await this.ph('view', () => this.bodyNow(s));
    this.revision++;
    this.shown = body; bumpViewportContent();
    this.recordFrames(body);
    this.previewView = null; this.lastPreviewOps = null;
    this.lastView = body ? withSmoothEdges(mergedView(body)) : null;   // solid and sheets as one mesh: what picking lists, measure and section read
    this.show(body);
    this.refreshLumps();
    // everything that can be selected now: faces, edges and the corners at the ends of edges
    const existing = new Set<string>(this.lastView?.mesh?.faceIds ?? []);
    if (body) existing.add(BODY);
    for (const e of (this.lastView?.edges ?? []) as Array<{ key?: string; pts: number[][] }>) {
      if (e.key) existing.add(e.key);
      for (const p of [e.pts[0], e.pts[e.pts.length - 1]]) if (p) existing.add(vertexName(p));
    }
    this.store.dropMissing(existing);
    // errors, repair hints, markers and warnings of the regen the session already holds (no validate / check: the design
    // check runs on its own schedule)
    const rr = typeof s.regenReport === 'function' ? await this.ph('report', () => s.regenReport()) : null;
    const report = rr ? { regen: { errors: rr.errors, threads: rr.threads, warnings: rr.warnings }, hints: rr.hints } : await this.ph('report', () => s.verify());
    this.committedExtras = await this.ph('report', () => this.regenExtras(s, this.sdoc(), this.previewTagOf(s), report.regen as unknown as { threads?: unknown[]; warnings?: unknown[] }));
    this.applyExtras(this.committedExtras);
    this.lastErrors = report.regen.errors as never;
    this.limits = await this.ph('report', () => this.askLimits());
    this.committedDiag = this.diagnoseErrors(report.regen.errors, report.hints, this.sdoc().features);
    // an error code with no repair text gets the plain advice instead of the raw "error code {params}" line (see featureStatuses)
    this.store.featureStatus.value = featureStatuses(this.sdoc().features, report.regen.errors, report.hints, this.committedDiag);
    this.lastGood = this.sdoc();
    this.lastGoodHistory = typeof s.history === 'function' ? s.history().length : 0;
    this.published = { revision: this.revision, status: this.store.featureStatus.value };
    // a font too big to embed whole travels as the glyphs of the document's text: ask for those after every change of the text
    await this.ph('fonts', () => this.fontPool.syncEmbeds(this.sdoc()).catch(() => {}));
  }
  private lastGoodHistory = 0;
}

/** The features an edit adds or replaces (what a font check reads). */
function featuresOf(ops: EditOp[]): unknown[] {
  return ops.flatMap((o) => ((o.op === 'add' || o.op === 'replace') && 'feature' in o ? [(o as { feature: unknown }).feature] : []));
}

/** A dimension linked to a variable shows the expression's value now, so a variable changed while the sketch is open updates the label too. */
function withExprValues(d: SketchDraft, values: Record<string, number>): SketchDraft {
  let changed = false;
  const constraints = d.constraints.map((c) => {
    if (typeof c.expr !== 'string' || !c.expr || typeof c.value !== 'number') return c;
    const r = evalExpr(c.expr, values);
    if (!r.ok || !Number.isFinite(r.value) || Math.abs(r.value - c.value) < 1e-9) return c;
    changed = true;
    return { ...c, value: r.value };
  });
  return changed ? { ...d, constraints } : d;
}

/** A script's checkIntersection on the scratch state: the faces given against every face (none: the part against itself). A refusal throws with the kernel's words. */
async function scratchIntersection(k: { request(m: Record<string, unknown>): Promise<unknown> }, tag: string, faces: string[]): Promise<Record<string, unknown> | null> {
  const r = await k.request({ type: 'checkIntersection', tag, a: faces.length ? faces : 'body', b: 'body' }) as { ok: boolean; result?: Record<string, unknown>; error?: { message?: string } | string };
  if (!r.ok) throw new Error(`checkIntersection(): ${typeof r.error === 'string' ? r.error : r.error?.message ?? 'the kernel refused the check'}`);
  return r.result ?? null;
}
