import { showBody } from './keepClear';
import { withSmoothEdges } from './smoothEdges';
import { createBrowserKernel } from '@ck/kernel-client/browser';
import { Session, type EditOp } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { signal, effect } from '@preact/signals-core';
import { appBuild, appVersion, buildText, loadAppVersion, versionLink } from './appVersion';
import { availableLocales, locale as localeSignal, PSEUDO, setLocale } from '@kit/i18n';
import { BODY, createStore, meshPointName, MODE_FILTER, type DisplayLayer, type PickFilterKind, type SelectionMode, type Workspace } from '@kit/store';
import { mergeBodies, Viewport, markerStyleFor, withoutOwned } from '@kit/viewport';
import type { BodyMesh, SketchPreviewShape, UpAxis, ViewBody } from '@kit/viewport';
import { setIconSet, SignKey, OverlayHost, ProblemsContext, type Problem, type IconSet } from '@kit/ui';
import { createWebPlatform, fileText } from '@kit/platform';
import { Controller, type ViewEdge, type ViewSink } from './controller';
import { TabSet } from './tabs/tabSet';
import { toEntries, type Rejection } from './history';
import { HubRegistryStore } from './hub/registry';
import { BakeCache, idbBakeBackend } from './bakeCache';
import { FileManager } from './files/fileManager';
import { makeDocThumbnail } from './files/docThumb';
import { whenIdle } from './library/thumbs';
import { browserKV } from './files/storage';
import { withCacheCap } from './kernelCaps';
import { createKernelRouter, chipOf, readEmbeddedKernel } from './kernelService';
import { packText, unpackDoc, warmPackCache, problemKey, packDocCached, assetSize, lightDoc } from './files/assets';
import { createAutosaver, clearAutosave, AUTOSAVE_ASSET_BUDGET, readAutosave, pickRestorable, pruneSlots, touchBeat, dropBeat, newTabId, slotKey, BEAT_EVERY, isTabs, sessionParts, type Autosave, type AutosaveTabs } from './files/autosave';
import { createSnapshots, idbBackend, featureCount } from './files/snapshots';
import { createViewCache, createBuildId, findView, keepSnapshot, idbViewBackend, embedSnapshot, checkEmbedded, takeEmbedded, shouldEmbed, readEmbedMode, toggledEmbedMode, embedModeAfterSaveAs, capEmbedded, sayTooBigOnce, type EmbedMode, type ViewData, type ViewRejection } from './files/viewCache';
import { createAgentLink } from './agentLink/link';
import { createChatSession } from './chat/chatSession';
import { turnCard } from './chat/turnCard';
import { claudeCodeProvider } from './chat/claudeCode';
import { previewViewData, pyPreview, storedPyPreview, wantPyPreview } from './files/pycadPreview';
import { createAnalysisStore } from './analysisState';
import { createContinuityStore } from './continuityState';
import { createNetStore } from './netState';
import { createFeaStore } from './fea/feaStore';
import { workerRunner } from './fea/feaRunner';
import { surfaceOf } from './fea/feaSurface';
import { createFaceHistoryStore } from './faceHistoryState';
import { createShaderStore } from './shaderPresets';
import { createLookStore, effectiveAppearance, componentAppearances, componentKey, anyHidden, LOOK_KEY } from './look';
import { bodyShapes, faceMoments, faceVolumes, hideOthers, soloAll, matchLumps, listBodies, readBodyFields, resolveFaceLooks, rowOfName, setHidden, showAll, splitBodies, viewSpec, withViewportDefaults, withLook, withLooks, withName, seeThrough, withoutOpacity, type BodyLookSpec, type BodyRow, visibleMesh } from './bodies';
import { findMaterial, loadUseColour, appearanceOfMaterial, boardLook } from './materials';
import { builtinRegistry, checkParams, contextOf, defaultsOf, PluginManager, type ReadResult, type Values } from '@kit/plugin';
import { wasmGenerators, wasmReaders, runSandboxed, isRelease, convertRelease } from '@kit/plugin-wasm';
import { idbPluginStore, thirdPartyEnabled } from './pluginStore';
import { PLUGIN_API_VERSION } from './pluginRun';
import { bodyNames, fastenerIssue, fastenerOps, openFastener as newFastener, type FastenerWizardState } from './fasteners';
import { adoptFrameLibraries, loadStoredLibrary } from './frame/frameUserLib';
import { Sketch3dPanel, type Sketch3dHost, type Sketch3dResult } from './sketch3d/Sketch3dPanel';
import { draftOf as sk3dDraftOf, emptyDraft as sk3dEmpty, normalPlane as sk3dNormalPlane, sketch3dCurves, sketch3dOps, type Draft3, type P3 as P3d, type SnapCandidate } from './sketch3d/model';
import { meshesOf, base64ToBytes, bytesToBase64Async, matRuns, nextMeshId, matrixOf, decode as decodeMesh, pickMeshes, nearestOnMeshes, projectAlong, allWorldBox, worldBox, MESH_KEY, type MeshRec } from './meshes/meshDoc';
import { meshSolidBody, meshSolidMeshes, useMeshSolid } from './meshes/useMeshSolid';
import { DEFAULT_KNURL, cosmeticToCutOps, knurlCosmetic, knurlIssue, knurlOps, knurlTarget, readCosmeticKnurls, startParams, type KnurlParams } from './knurl';
import { pluginPoseMaps, readPluginJoints } from './pluginMotion';
import { makeFontsApi } from './textFonts';
import { webFontSource } from './fonts';
import { parseHandlePoint, isPathCurve, isText, patchText, textFields, textNotes, textOutlineOf, type TextPatch } from '@kit/sketch';
import { DEFAULT_SKETCH_PREFS, constrainsFromGuides, escapeCancelsSketch, lookChipNeeded, reopenNeedsFit, reopenNeedsOrient, loadSketchPrefs, saveSketchPrefs, toToolSettings, type SketchPrefs } from './sketchPrefs';
import { applyTheme, asTheme, type Theme } from './theme';
import { startAccent } from './accentColour';
import { loadIconSet, chooseIconSet } from './iconSetPref';
import { t } from './i18n';
import { importLine, type FcstdStage, type SldprtStage, progress, progressFraction, progressText, startProgress } from './regenProfile';
import { withKernelProgress } from './kernelProgress';
import { makeThumbRenderer } from './library/renderThumb';
import { cacheSize, clearOnlineCache, library as onlineLibrary, online, setOnlineEnabled, startOnlineTextures } from './onlineRuntime';
import { createMechStore } from './mech/store';
import { createPressStore } from './mech/press/store';
import { createStressStore } from './mech/stress/store';
import { createMotionStore } from './motion/store';
import { createAssemblyState } from './assembly/state';
import { resetPageZoom, watchPageZoom } from './pageZoom';
import { asLayoutPref, effectiveWorkspace, LAYOUT_KEY, migrateEditorCard, layout, layoutPref, narrowTablet, phoneViewport, watchViewport } from './layoutMode';
import { displayBody, poseKeyOfName } from './assembly/display';
import { instanceOfName, componentOfName, insertIds, isExploded } from './assembly/model';
import { faceOwner, viewOwner, componentNames } from './treeActions';

/**
 * Mutable app-wide state shared by the shell and the feature hooks. It lives in one object so other modules can read and write it.
 */
export const app = {
  viewFlyUntil: 0,
  scriptRunning: false,
  importTab: 0,
  loadsRunning: 0,
  snapThumb: (async () => null) as (doc: unknown) => Promise<{ width: number; height: number; data: string } | null>,
  wasmBuild: (null) as (() => Promise<string | null>) | null,
  motionKernelBuild: '',
  motionKernelAsked: false,
  session: (null) as Session | null,
  viewport: (null) as Viewport | null,
  lastBody: (null) as ViewBody | null,
  curvSeq: 0,
  curvTimer: (null) as ReturnType<typeof setTimeout> | null,
  pluginDocBase: (null) as { rows: BodyRow[]; mesh: ReturnType<typeof controller.bodyFaces> } | null,
  pluginLook: (null) as { appearance?: Record<string, unknown>; bodyNames?: Record<string, unknown>; ops?: string; /** preview bodies that land on the document's */ overlap?: string[] } | null,
  knurlDraft: (null) as ReturnType<typeof knurlCosmetic> | null,
  knurlHidden: (null) as number | null,
  isolateKeep: (null) as string[] | null,
  sk3dEditing: (null) as string | null,
  meshPreview: (null) as MeshRec | null,
  meshOpen: (null) as string | null,
  compSel: (null) as string | null,
  quietRejection: false,
  lastPickHint: 0,
};

export const base = import.meta.env.BASE_URL;

export const platform = createWebPlatform({ base });

export const files = new FileManager(platform, browserKV());

/** A SolidCraft import in progress (the file, how far it has read, and how to stop it); null when none runs. */
/** The line the busy overlay shows instead of "Rebuilding model" while an export cuts knurl grooves. */
export const busyNote = signal<string | null>(null);

export const importing = signal<{ name: string; /** epoch ms the import began: one clock for reading and rebuilding */ startedAt: number; done: number; total: number; abort: () => void; /** 'reading' while the importer works, 'building' while the finished part is loaded into the kernel (it cannot be stopped) */ phase?: 'reading' | 'building'; /** a SolidWorks import: the kernel's step (no Cancel, no count) */ sldprt?: SldprtStage | true; /** a FreeCAD import: its step (no Cancel, no count) */ freecad?: FcstdStage | true } | null>(null);

/** This tab's own autosave slot: tabs on one origin no longer overwrite each other's backup. */
export const tabId = newTabId();

export const autosaver = createAutosaver(browserKV(), { key: slotKey(tabId), busy: () => store.busy.value || app.scriptRunning || !!importing.value, onProblem: (r) => store.notify(t(`files.autosave.${r}`), 'warn') });

/** Rolling snapshots of the open part (IndexedDB): whatever happens to the live document, an earlier state can be restored. */
export const snapshots = createSnapshots(idbBackend(), { thumb: (doc) => app.snapThumb(doc) });

/** Stored views of parts (IndexedDB): a part opens on its stored view while the kernel rebuilds it. Keyed by the recipe and the kernel's wasm hash. */
export const viewCache = createViewCache(idbViewBackend());

/** The build id of the kernel the next session talks to; null (no cache) for a local service, whose build the app does not hash. */
export const kernelBuild = (): Promise<string | null> => {
  if (kernelRouter.prefs.value.mode !== 'builtin') return Promise.resolve(null);
  return (app.wasmBuild ??= createBuildId(() => fetch(platform.wasmUrl()).then((r) => { if (!r.ok) throw new Error('wasm'); return r.arrayBuffer(); }))) ();
};

export const askMotionKernel = (): string => { if (!app.motionKernelAsked) { app.motionKernelAsked = true; void kernelBuild().then((b) => { app.motionKernelBuild = b ?? ''; }).catch(() => { /* no id: stored solves are then compared by their key alone */ }); } return app.motionKernelBuild; };

/** Results of the export bake (cosmetic knurls cut for a file): exporting the same part again does not cut again. Kept in IndexedDB where there is any. */
const bakeCache = new BakeCache({ build: kernelBuild, backend: (() => { try { return idbBakeBackend(); } catch { return null; } })() });

// the newest backup that no open tab owns; the heartbeat says this tab is open, old slots are pruned
export const startupAutosave: Autosave | null = (() => { const kv = browserKV(); touchBeat(kv, tabId); pruneSlots(kv, { ownKey: slotKey(tabId) }); return pickRestorable(kv, tabId); })();

export const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };

export const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } };

loadStoredLibrary();   // the user's own frame stock and fittings, from this browser

/** The compact vertical rail at the left edge: history, then the feature tools. Views are not here (they are on the cube and the
 *  View tab); a button only appears if its command exists. */
/** Sketch tools whose clicks pick a curve of the sketch. */
export const OBJECT_SNAPS_OFF: SketchPrefs['snaps'] = Object.fromEntries(Object.keys(DEFAULT_SKETCH_PREFS.snaps).map((k) => [k, k === 'grid'])) as SketchPrefs['snaps'];

/** The model snaps that attach the new point to the body (a fixed reference point there) on a plain click: the centre of an edge's circle or arc, the middle of an edge. */
export const ATTACH_MODEL_TAGS: ReadonlySet<string> = new Set(['modelCenter', 'modelMidpoint']);

/** Commands that run from their key while a sketch is open and no sketch tool or field has taken the press. */
export const SKETCH_LIVE_IDS = (id: string): boolean => id === 'palette' || id === 'drawer' || id === 'toggle-left-panel' || id.startsWith('view-') || id === 'sel-face' || id === 'sel-edge' || id === 'fit';

const savedLocale = read('cad.locale');

export const savedTheme = asTheme(read('cad.theme'));

applyTheme(savedTheme);
startAccent();

export const savedIconSet = loadIconSet();

setIconSet(savedIconSet);

if (typeof savedLocale === 'string') setLocale(savedLocale);

layoutPref.value = asLayoutPref(read(LAYOUT_KEY));

watchViewport();   // the layout (phone, tablet, desktop) follows the window, the pointer and Settings

export const lookStore = createLookStore(read(LOOK_KEY));

/** The published site's Licences and Documentation links (the build adds them to the page; a local or desktop build has none): the status bar shows them. */
export function siteLinks(): { label: string; href: string; title?: string }[] {
  const at = (id: string, label: string): { label: string; href: string }[] => { const a = document.getElementById(id) as HTMLAnchorElement | null; return a ? [{ label, href: a.href }] : []; };
  return [...at('docs-link', t('app.more.docs')), ...at('licences-link', t('app.more.licences')), ...versionLink(appVersion.value, document.baseURI, buildText(appBuild.value))];
}

void loadAppVersion();   // the published build's version.json: the status bar shows it as a link to What's new

const EDITOR_CARD_KEY = 'cad.editorCard';   // set once the saved layout has been through migrateEditorCard

export const store = createStore((read('cad.display') as object | null) ?? {}, migrateEditorCard(read('cad.workspace'), read(EDITOR_CARD_KEY) === 1));

try { localStorage.setItem(EDITOR_CARD_KEY, '1'); } catch { /* no storage */ }

watchPageZoom({ onStuck: () => store.notify(t('zoom.stuck'), 'warn', { label: t('zoom.reset'), run: () => { resetPageZoom(); } }) });   // iOS zooms the page by itself now and then and has no way back: pinch is cancelled, a blur resets, and a zoom that stays offers a button

// One kernel for the app (the built-in wasm worker, or a local native service chosen in Settings); cancel() restarts it.
/** Curated fonts are fetched from /fonts when picked (or when a document names one). */
const fontSource = webFontSource(base);

export const kernelRouter = createKernelRouter({
  kv: browserKV(),
  makeBuiltin: async () => withKernelProgress(await createBrowserKernel(platform.wasmUrl())),
  embedded: readEmbeddedKernel(globalThis),
  wrap: withCacheCap,
  notify: (text, level) => store.notify(text, level),
  // the kernel under the open document changed (a new choice in Settings, or the service failed): reopen it there, keeping the undo history
  reopen: () => { void controller.cancel(); },
});

void kernelRouter.transport();   // start connecting at launch, as the built-in worker always did

window.addEventListener('pagehide', () => kernelRouter.dispose());

export const asmState = createAssemblyState();

export const motionState = createMotionStore();
export const stressState = createStressStore();
export const mechState = createMechStore();
export const pressState = createPressStore();

export const pluginJointValues = signal<Record<string, number>>({});

export const analysisStore = createAnalysisStore();

/** Stress analysis: the solver wasm the app ships (public/fea/), run in a worker of its own. */
export const feaStore = createFeaStore({
  runner: workerRunner(() => new URL(`${base}fea/tetra_fem.wasm`, location.href).href),
  surface: (quality) => surfaceOf(controller, quality),
});

export const continuityStore = createContinuityStore();
export const netStore = createNetStore();

export const faceHistoryStore = createFaceHistoryStore();

export const shaderStore = createShaderStore();

export const refreshExactCurvature = (): void => {
  if (app.curvTimer) clearTimeout(app.curvTimer);
  app.curvTimer = setTimeout(() => {
    app.curvTimer = null;
    const m = analysisStore.opts.value.mode, my = ++app.curvSeq;
    if (m === 'deviation') {
      app.viewport?.setExactCurvature(null);
      const vis = meshesShown().filter((x) => x.visible);
      if (!app.viewport || !vis.length) { app.viewport?.setDeviationFn(null); return; }
      void Promise.all(vis.map((x) => decodeMesh(x).prepare())).then(() => {
        if (my === app.curvSeq) app.viewport?.setDeviationFn((pt) => {
          const h = nearestOnMeshes(vis, pt);
          return h ? Math.hypot(h.pos[0] - pt[0], h.pos[1] - pt[1], h.pos[2] - pt[2]) : 0;
        });
      });
      return;
    }
    app.viewport?.setDeviationFn(null);
    if (!app.viewport || (m !== 'gaussian' && m !== 'mean')) { app.viewport?.setExactCurvature(null); return; }
    void controller.curvatureMap().then((r) => { if (my === app.curvSeq) app.viewport?.setExactCurvature(r); }, () => { if (my === app.curvSeq) app.viewport?.setExactCurvature(null); });
  }, 250);
};

/** How much of a ghosted body shows. */
const GHOST_ALPHA = 0.12;

export function bodyViewNow(): ReturnType<typeof viewSpec> {
  const rows = bodyRowsFor(false);
  const imp = controller.importedLook();   // an imported SketchUp body: its colours come from the file, not from the document
  const spec = viewSpec(rows, { ...resolveFaceLooks(readBodyFields(controller.document()).faceAppearance, rows.flatMap((r) => r.faces)), ...imp?.faces });
  if (imp) { spec.bodies.push(...imp.bodies); Object.assign(spec.looks, imp.looks); }
  const knurls = [...readCosmeticKnurls((controller.document() as unknown as Record<string, unknown> | null)?.cosmeticKnurls).filter((_, i) => i !== app.knurlHidden), ...(app.knurlDraft ? [app.knurlDraft] : [])];
  if (knurls.length) spec.knurls = knurls;
  for (const k of app.pluginLook?.overlap ?? []) spec.looks[k] = { ...spec.looks[k], color: '#e0a030', opacity: 0.55 };
  if (app.isolateKeep) for (const r of rows) if (!app.isolateKeep.includes(r.key) && !r.hidden) spec.looks[r.key] = { ...(spec.looks[r.key] ?? {}), opacity: GHOST_ALPHA };
  return spec;
}

/** The Bodies of what is on screen with their names, looks and visibility from the document (`volumes`: also the volume of each, for the list). */
/** What an intended overlap is kept under for the body holding `face`: the component instance in an assembly, else the body's key. */
export const overlapKey = (face: string): string =>
  instanceOfName(face, insertIds(controller.document() as never))?.key ?? bodyRowsFor(false, { committed: true }).find((r) => r.faces.includes(face))?.key ?? face;
export function bodyRowsFor(volumes: boolean, opts: { committed?: boolean } = {}): BodyRow[] {
  // while a plugin's preview is on screen the bodies are the preview's, so its colours have something to attach to; the Bodies list is the model's own bodies (opts.committed): a preview's extra bodies are not listed or named
  const previewing = app.pluginLook && !opts.committed ? controller.previewModel() : null;
  const m = previewing ?? controller.selModel();
  if (!m) return [];
  const d = controller.document();
  // asked several times for each change (the view's colours, the list, the panel's render): the same inputs give the same rows (read only)
  const key = [controller, m, d, controller.lumps, app.pluginLook, controller.bodyFaces()?.positions, localeSignal.value];
  const slot = `${volumes}|${!!opts.committed}`, hit = rowsMemo.get(slot);
  if (hit && hit.key.length === key.length && hit.key.every((x, i) => x === key[i])) return hit.rows;
  const rows = bodyRowsNow(m, d, !!previewing, volumes);
  rowsMemo.set(slot, { key, rows });
  return rows;
}

const rowsMemo = new Map<string, { key: unknown[]; rows: BodyRow[] }>();

function bodyRowsNow(m: NonNullable<ReturnType<typeof controller.selModel>>, d: ReturnType<typeof controller.document>, previewing: boolean, volumes: boolean): BodyRow[] {
  const feats = new Map((d?.features ?? []).map((f) => [f.id, (f as { name?: string }).name ?? null] as const));
  // the names the document gives its bodies: asked of the kernel (controller.lumps) and matched to the list by volume and centre
  const docNames = !previewing && controller.lumps.length ? matchLumps(bodyShapes(m.bodies(), faceMoments(controller.bodyFaces())), controller.lumps) : undefined;
  const shown = app.pluginLook && (app.pluginLook.appearance || app.pluginLook.bodyNames) ? { ...(d ?? {}), appearance: { ...((d as { appearance?: object } | null)?.appearance ?? {}), ...(app.pluginLook.appearance ?? {}) }, bodyNames: { ...((d as { bodyNames?: object } | null)?.bodyNames ?? {}), ...(app.pluginLook.bodyNames ?? {}) } } : d;
  return listBodies(m.bodies(), readBodyFields(shown), {
    featureName: (id) => feats.get(id) ?? null, ...(docNames ? { docNames } : {}), defaultName: (n) => t('bodies.default', { n }),
    ...(volumes ? { volumes: faceVolumes(controller.bodyFaces()) } : {}),
  });
}

/** The curves of the document's 3D sketches added to the body (the kernel draws sketch3d features nowhere): a part that is only 3D sketches gets an empty solid to hang them on. */
const withSketch3d = (b: unknown, d: { features: unknown[] } | null | undefined): unknown => {
  const feats = (d?.features ?? []) as Array<Record<string, unknown>>;
  const curves = feats.some((f) => f.type === 'sketch3d') ? sketch3dCurves(feats, app.sk3dEditing) : [];
  // reference meshes (an imported STL) count for the framing and the ground grid, as the curves do
  const mb = allWorldBox(meshesOf(d));
  if (!curves.length && !mb) return b;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const c of curves) for (const q of c.pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); }
  if (mb) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], mb.min[i]); hi[i] = Math.max(hi[i], mb.max[i]); }
  const body = (b ?? { mesh: { positions: new Float32Array(0), normals: new Float32Array(0), triFace: new Int32Array(0), faceIds: [] as string[] }, edges: [], box: { min: lo, max: hi }, sketches: [], curves: [], planes: [], markers: [] }) as { mesh: { triFace: ArrayLike<number> }; box: { min: number[]; max: number[] }; curves?: unknown[] };
  const empty = body.mesh.triFace.length === 0;
  const box = empty || mb ? { min: body.box.min.map((v, i) => Math.min(v, lo[i])), max: body.box.max.map((v, i) => Math.max(v, hi[i])) } : body.box;
  return { ...body, box, curves: [...(body.curves ?? []), ...curves] };
};

/** The body as it is drawn: components hidden or moved apart in the exploded view (the kernel's body is not touched), with the 3D sketches' curves. */
export const shownBody = (b: ViewBody | null, rest = false): ViewBody | null => {   // rest: the components at their assembled places, whatever the motion pose is   // TYPE: the helpers below pass the body through as unknown
  const d = controller.document();
  // a Convert mesh to solid preview is drawn beside the part as a tinted body (meshes/useMeshSolid.ts); it is never part of the document
  if (!b || !d) return meshSolidBody(withSketch3d(b, d) as never) as ViewBody | null;
  const pjEntries = readPluginJoints((d as unknown as { pluginRuns?: Record<string, { meta?: Record<string, unknown> }> }).pluginRuns);
  const pjVals = pluginJointValues.value;
  const pjMaps = pjEntries.length && Object.values(pjVals).some((v) => Math.abs(v) > 1e-12)
    ? pluginPoseMaps(pjEntries, pjVals, bodyRowsFor(false))
    : null;
  return meshSolidBody(withSketch3d(displayBody(b as never, { inserts: insertIds(d as never), hidden: new Set(asmState.hidden.value), explode: asmState.explode.value, pose: rest ? undefined : motionState.pose.value, ...(pjMaps ? { facePose: pjMaps.facePose, edgePose: pjMaps.edgePose } : {}), doc: d as never }), d) as never) as ViewBody | null;
};

/** The mesh the viewport draws, for the renderers (RT preview, Render dialog): hidden components / exploded / posed parts as the view shows them,
 *  minus the features hidden view-only (the eye in the tree, viewport.setHidden). Null when the whole body is hidden that way. */
export const renderMeshNow = (d: ReturnType<typeof controller.document>): BodyMesh | null => {
  const h = lookStore.hidden.value;
  if (h.body) return null;
  const shown = shownBody(app.lastBody);
  // the solid with its surface bodies (sheets), as the viewport draws them (mergedView); hidden view-only ids drop their faces below
  const kernel = shown ? (shown.surfaces?.length ? mergeBodies({ mesh: shown.mesh, edges: shown.edges ?? [] }, shown.surfaces).mesh : shown.mesh) : (controller.bodyFaces() ?? controller.bodyMesh());
  let mesh = kernel as BodyMesh | null;
  if (!mesh) return null;
  if (h.ids.length) mesh = withoutOwned(mesh, [] as Array<{ key?: string }>, new Set(h.ids), (n) => viewOwner(n, d ? insertIds(d as never) : new Set())).mesh;
  return mesh;
};

/** The reference meshes as shown: the document's, with the preview in place of its saved record. */
export const meshesShown = (): MeshRec[] => meshSolidMeshes(meshesOf(controller.document()).map((m) => (app.meshPreview && app.meshPreview.id === m.id ? app.meshPreview : m)));

/** Push the meshes to the viewport (shaded, placed by their matrix; the vertex arrays are shared, not copied). */
export const applyMeshes = (): void => {
  app.viewport?.setMeshes(meshesShown().filter((m) => m.visible).map((m) => {
    const d = decodeMesh(m);
    void d.prepare();   // the picking tree is built now, in slices of a few ms, not on the first click
    const groups = matRuns(m);
    // per-corner UVs (base64 Float32) when the file had a texture: one pair per index corner
    let uvs: Float32Array | undefined;
    if (m.uv) {
      try {
        const bytes = base64ToBytes(m.uv);
        if (bytes.byteLength === d.mesh.indices.length * 8) {
          const copy = new Uint8Array(bytes.byteLength); copy.set(bytes);
          const f = new Float32Array(copy.buffer);
          if (f.every(Number.isFinite)) uvs = f;
        }
      } catch { /* no UVs */ }
    }
    return { id: m.id, key: m.id + '|' + m.sig + '|' + (m.mats ?? []).map((x) => x.tex?.image.length ?? 0).join(',') + '|' + (m.uv?.length ?? 0), vertices: d.mesh.vertices, indices: d.mesh.indices, matrix: matrixOf(m), color: m.color, opacity: m.opacity, wire: m.wire, selected: m.id === app.meshOpen, box: worldBox(m), ...(groups ? { groups } : {}), ...(uvs ? { uvs } : {}) };
  }));
};

export const hlNames = (): string[] => {
  const d = app.compSel ? controller.document() : null;
  if (!app.compSel || !d) return [...store.selection.value];
  const inserts = insertIds(d as never);
  if (!inserts.has(app.compSel)) return [...store.selection.value];
  return [...new Set([...store.selection.value, ...componentNames([...controller.pickableNames('face'), ...controller.pickableNames('edge')], app.compSel, inserts)])];
};

/** After the meshes of the document changed (import, delete, undo, move): the viewport gets them and the body is told the new framing for the grid and Fit. */
export const refreshMeshes = (fit = false): void => {
  if (!app.viewport) return;
  app.viewport.setHoldView(!fit);
  try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); }
  applyMeshes();
  if (fit) app.viewport.fit();
};

/** What the 3D Sketch panel reaches in the viewport and the document. */
export const sketch3dHost: Sketch3dHost = {
  rayAt: (x, y) => (app.viewport?.rayAt(x, y) as { o: P3d; d: P3d } | null) ?? null,
  worldPerPixel: (p) => app.viewport?.worldPerPixel(p) ?? 1,
  setPlacement: (h) => app.viewport?.setPlacementHook(h ? { move: (x, y) => h.move(x, y), tap: (x, y) => h.tap(x, y), ...(h.leave ? { leave: h.leave } : {}) } : null),
  setHandles: (specs, sink) => app.viewport?.setHandles(specs, sink),
  dragging: () => !!app.viewport?.handleDragging(),
  upAxis: () => app.viewport?.getUpAxis() ?? 'y',
  mesh: () => {
    const ms = meshesShown().filter((m) => m.visible);
    if (!ms.length) return null;
    return {
      hit: (ray) => { const h = pickMeshes(ms, ray); return h ? { pos: h.pos, normal: h.normal } : null; },
      project: (p, dir) => (dir ? projectAlong(ms, p, dir) : nearestOnMeshes(ms, p))?.pos ?? null,
    };
  },
  planes: () => (app.lastBody?.planes ?? []),
  candidates: () => {
    const out: SnapCandidate[] = [];
    for (const e of controller.bodyEdges()) {
      const pts = e.pts;
      if (!pts || pts.length < 2) continue;
      out.push({ p: pts[0] as P3d, kind: 'endpoint' }, { p: pts[pts.length - 1] as P3d, kind: 'endpoint' }, { p: (e.mid ?? pts[pts.length >> 1]) as P3d, kind: 'midpoint' });
    }
    for (const f of (controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>) {
      if (f.type === 'sketch3d') {
        if (f.id === app.sk3dEditing) continue;
        for (const q of (f.points as Array<{ x: number; y: number; z: number }> | undefined) ?? []) out.push({ p: [q.x, q.y, q.z], kind: 'sketch' });
      } else if (f.type === 'sketch') {
        const fr = controller.sketchFrameOf(String(f.id));
        if (!fr) continue;
        for (const q of (f.points as Array<{ x: number; y: number }> | undefined) ?? []) out.push({ p: [fr.o[0] + fr.x[0] * q.x + fr.y[0] * q.y, fr.o[1] + fr.x[1] * q.x + fr.y[1] * q.y, fr.o[2] + fr.x[2] * q.x + fr.y[2] * q.y], kind: 'sketch' });
      }
    }
    return out;
  },
};

/** What belongs to one open document: its own controller (session, undo history, selection), its file, its camera and its look. */
export interface TabRec {
  id: number;
  controller: Controller;
  file: { fileName: string | null; handle: unknown | null; partName: string | null };
  cleanSig: string | null;
  hidden: { body: boolean; ids: string[] } | null;
  camera: ReturnType<Viewport['cameraState']> | null;
  /** The up axis the view had when the tab was left (each open document keeps its own, whatever the others use), or null before it has been left. */
  upAxis: UpAxis | null;
  /** A component opened from an assembly tab: where Done writes it back (the assembly's tab and the component's feature id). */
  parent?: { tabId: number; featureId: string; part: string; asm: string };
}

export const tabSet = new TabSet<TabRec>();

/** What the viewport is told by the active document's controller (the others stay silent: their work finishes in the background). */
const realView: ViewSink = {
    setBody: (b) => {
      // sketches that a feature references are drawn quietly; compute them from the document
      const used = new Set<string>();
      const d = controller.document();
      const sketchIds = new Set((d?.features ?? []).filter((f) => f.type === 'sketch' || f.type === 'sketch3d').map((f) => f.id));
      for (const f of d?.features ?? []) {
        if (f.type === 'sketch' || f.type === 'sketch3d') continue;
        for (const v of Object.values(f as unknown as Record<string, unknown>)) {
          for (const x of Array.isArray(v) ? v : [v]) if (typeof x === 'string' && sketchIds.has(x)) used.add(x);
        }
      }
      app.viewport?.setConsumedSketches([...used]);
      app.lastBody = (b && (b as { mesh?: unknown }).mesh ? withSmoothEdges(b as Parameters<typeof withSmoothEdges>[0]) : b) as ViewBody | null;   // the edges carry smooth / gentle for the Tangent edges layer. TYPE: ViewSink.setBody (controller.ts) is typed unknown
      app.viewport?.setBodyView(bodyViewNow(), false);
      applyMeshes();
      showBody(app.viewport, shownBody(app.lastBody), hlNames());
      refreshExactCurvature();
      app.viewport?.setBodies(controller.selModel()?.bodies() ?? []);
      const body = b as { mesh?: { faceIds: string[]; triFace: ArrayLike<number> }; surfaces?: Array<{ mesh: { faceIds: string[]; triFace: ArrayLike<number> } }> } | null;
      const sheets = body?.surfaces ?? [];   // surface bodies count with the solid's faces and triangles
      store.facts.value = {
        ...store.facts.value,
        faces: (body?.mesh?.faceIds.length ?? 0) + sheets.reduce((n, x) => n + x.mesh.faceIds.length, 0),
        triangles: (body?.mesh?.triFace.length ?? 0) + sheets.reduce((n, x) => n + x.mesh.triFace.length, 0),
      };
    },
    setHighlight: (n) => app.viewport?.setHighlight(n),
    setThreads: (items) => app.viewport?.setThreads(items as never),
    setThreadFocus: (id) => app.viewport?.setThreadFocus(id),
    setSketchEdit: (v) => app.viewport?.setSketchEdit(v as never),
  };

const makeController = (tabId: number): Controller => {
  const live = () => tabSet.activeId === tabId;
  const view = Object.fromEntries(Object.entries(realView).map(([k, fn]) => [k, (...a: unknown[]) => { if (live()) (fn as (...x: unknown[]) => void)(...a); }])) as unknown as ViewSink;
  const c = new Controller({
    store,
    view,
    kernel: {
      async open(doc: PartDoc) { app.session = new Session(doc, await kernelRouter.transport(), 'user'); return app.session; },
      cancel() { kernelRouter.cancel(); },
    },
    fonts: fontSource,
    bakeCache,
  });
  c.onWizardSketches = (ids) => { const h = lookStore.hidden.value; lookStore.hidden.value = { ...h, ids: [...new Set([...h.ids, ...ids])] }; };
  c.beforeUndo = (d) => { void snapshots.note(packDocCached(d).doc, d.name, 'undo'); };   // every undo first keeps the state it leaves
  // Rejected edits are not in the session history, so record them here whatever the source (UI, console, agent).
  const rawEdit = c.edit.bind(c);
  c.edit = async (ops, reason) => {
    await c.settled();   // after a cached open the edit waits for the rebuild, and the history is the real session's
    const at = c.history().length;
    const r = await rawEdit(ops, reason);
    if (!r.ok && !app.quietRejection) {
      const hint = c.rejection()?.summary || r.hints?.map((h) => h.hint).join('; ') || r.schemaError || 'edit failed';
      rejections.value = [...rejections.value, { at, time: Date.now(), reason: reason ?? '', hint, ops }];
    }
    return r;
  };
  return c;
};

export const newTabRec = (): TabRec => { const id = tabSet.nextId(); return { id, controller: makeController(id), file: { fileName: null, handle: null, partName: null }, cleanSig: null, hidden: null, camera: null, upAxis: null }; };

/** The app talks to `controller` as ever; it is the active tab's controller. */
export const controller: Controller = new Proxy({} as Controller, {
  get: (_t, k) => { const c = tabSet.active!.controller; const v = Reflect.get(c, k, c); return typeof v === 'function' ? v.bind(c) : v; },
  set: (_t, k, v) => { const c = tabSet.active!.controller as unknown as Record<PropertyKey, unknown>; c[k] = v; return true; },
});

app.snapThumb = async (doc) => {
  await whenIdle();   // never while a part is being dragged
  const t = await makeDocThumbnail(doc as PartDoc, makeThumbRenderer(controller), [[120, 90], [96, 72]], 12_000);
  return t ? { width: t.width, height: t.height, data: t.data } : null;
};

export const rejections = signal<Rejection[]>([]);

tabSet.add(newTabRec());

/** The Text panel's font picker; `apply` goes to the text edit of the current render. */
export const textEditRef: { current: (patch: TextPatch) => void } = { current: () => {} };

/** The agent link: off at every start; the user turns it on in Settings, Agent link (docs/agent-bridge.md). */
startOnlineTextures();   // the viewport's textures come through the online library (the cache first; the network only when the setting is on)

/** Built-in plugins plus the ones the user installed (IndexedDB). Installed ones load at start (see the App's effect). */
export const pluginManager = new PluginManager({ registry: builtinRegistry(), store: idbPluginStore(), appVersion: PLUGIN_API_VERSION, convert: async (f) => (isRelease(f) ? convertRelease(f) : null), wasm: (rec) => wasmGenerators(rec, { runner: (p, e, params, h, o) => runSandboxed(p, e, params, h, o), look: boardLook }), wasmRead: (rec) => wasmReaders(rec, { runner: (p, e, params, h, o) => runSandboxed(p, e, params, h, o) }), denied: () => (thirdPartyEnabled() ? null : 'switch on "Allow plugins from other people" in the Plugins panel') });

export const hubStore = new HubRegistryStore({ fetch: (u, init) => fetch(u, init), kv: typeof localStorage !== 'undefined' ? localStorage : null });

export const agentLink = createAgentLink({ controller, store: store as never, plugins: pluginManager.registry, bodies: () => bodyRowsFor(true).map((r) => ({ name: r.name, key: r.key, faces: r.faces, volume: r.volume })) });

export const chatSession = createChatSession({
  provider: claudeCodeProvider({ endpoint: () => agentLink.endpoint() }),
  context: () => ({ selection: store.selection.value, script: String((controller.document() as unknown as { script?: string } | null)?.script ?? '') }),
  turn: {
    begin: () => ({ features: structuredClone((controller.document()?.features ?? []) as Array<Record<string, unknown>>), historyLength: controller.history().length, docId: controller.documentId }),
    end: (mark) => turnCard(mark.features, (controller.document()?.features ?? []) as Array<Record<string, unknown>>, controller.history().length, `${controller.documentId}:${controller.history().at(-1)?.id ?? ''}`),
    undo: async (mark, card) => {
      // the part moved on since the turn (another document, or an Undo and a new edit that brought the length back): undoing now would take the user's own steps
      if (controller.history().length !== card.endLength || (mark.docId !== undefined && controller.documentId !== mark.docId) || (card.endToken !== undefined && card.endToken !== `${controller.documentId}:${controller.history().at(-1)?.id ?? ''}`)) return false;
      for (let n = 0; n < 200 && controller.history().length > mark.historyLength && controller.canUndo(); n++) await controller.undo();
      return true;
    },
  },
});

export const fontsApi = makeFontsApi({ controller, source: fontSource, apply: (p) => textEditRef.current(p) });

if (import.meta.env.DEV) {
  const hook = { controller, store };                                          // for the browser console
  Object.defineProperty(hook, 'viewport', { get: () => app.viewport });            // created later by an effect
  Object.assign(window, { __cad: hook });
}

export const pickBlocked = (): boolean => {
  if (pyPreview.value?.failed) return true;   // a preview with no model behind it: a picture only
  if (!store.cached.value) return false;
  if (Date.now() - app.lastPickHint > 4000) { app.lastPickHint = Date.now(); store.notify(t('files.cache.pickWait'), 'info'); }
  return true;
};

export const timed = async <T,>(f: () => Promise<T>): Promise<T> => {
  const t0 = performance.now();
  try { return await f(); } finally { store.facts.value = { ...store.facts.value, rebuildMs: Math.round(performance.now() - t0) }; }
};
