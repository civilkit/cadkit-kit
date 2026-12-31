// Side-panel content: the catalog, library actions, Variables, Bodies, Script and Chat panels, and the Inspector.
// Extracted from main.tsx.
import { useEffect, useRef, useMemo } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { CodeMode } from './ScriptPanel';
import type { PartDoc } from '@ck/part-model';
import type { ViewData } from './files/viewCache';
import type { NavPrefs } from './navPrefs';
import type { FastenerWizardState } from './fasteners';
import type { InertiaFact } from '@kit/script';
import type { ViewEdge } from './controller';
import { EditOp } from '@ck/session';
import { emptyPart } from '@ck/part-model';
import { PanelBoundary, Inspector } from '@kit/ui';
import { ChatPanel } from './chat/ChatPanel';
import { partNameOf } from './files/names';
import { runPyCadLive, Feat } from '@kit/pycad';
import { detectScriptLang } from './scriptLang';
import { mergeViewField } from './savedViews';
import { VariablesPanel } from './VariablesPanel';
import { BodiesPanel } from './BodiesPanel';
import { combineBodyOps, copyBodyOps, freeBodyName, removeBodyOps, renameBodyOps, usedBodyNames, BodyTarget, CombineOp } from './bodyOps';
import { hideOthers, soloAll, readBodyFields, rowOfName, setHidden, showAll, withLooks, withName, BodyLookSpec, BodyRow } from './bodies';
import { ScriptPanel } from './ScriptPanel';
import { RenderPanel } from './render/RenderPanel';
import { faceAreas } from './render/partLook';
import { photoPreviewOn } from './render/photoSettings';
import { runsInPlace } from './scriptTarget';
import { evaluate as evaluateScript, runScript } from '@kit/script';
import { readCosmeticKnurls } from './knurl';
import { t } from './i18n';
import { selectShapeFeature } from './shapeSelect';
import { CatalogPanel } from './catalog/CatalogPanel';
import type { LibraryActions } from './library/LibraryBrowser';
import { useCatalog } from './catalog/useCatalog';
import { libraryRegistry } from './library';
import { makeThumbRenderer } from './library/renderThumb';
import { liveSources } from './library/insert';
import { insertPart, openText, downloadName } from './library/actions';
import { setShapeSelector } from './catalog/state';
import { library as onlineLibrary, online, setOnlineEnabled } from './onlineRuntime';
import { appOwnTextures } from './ownTexturesApp';
import { componentOfName, insertIds } from './assembly/model';
import { agentLink, app, asmState, bodyRowsFor, bodyViewNow, chatSession, controller, files, hlNames, lookStore, motionState, platform, refreshMeshes, store, tabSet, timed } from './appContext';

export interface PanelsDeps {
  codeMode: CodeMode;
  doc: PartDoc | null;
  edit: (ops: EditOp[]) => Promise<void>;
  feature: Record<string, unknown> | null;
  guarded: (go: () => void | Promise<void>) => Promise<void>;
  leftTab: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render";
  load: (text: string, o?: Parameters<(text: string, o?: { file?: string | null; keep?: boolean; restored?: boolean; keepView?: boolean; quiet?: boolean; preview?: ViewData; }) => Promise<boolean>>[1]) => Promise<boolean>;
  navPrefs: NavPrefs;
  openBearing: () => void;
  openCase: () => void;
  openFastener: (kind: FastenerWizardState["kind"]) => void;
  openKnurl: () => void;
  openPropeller: () => void;
  openScrew: () => void;
  openSpring: () => void;
  openTray: () => void;
  openWasher: () => void;
  redraw: Dispatch<StateUpdater<number>>;
  revealLeft: () => void;
  scriptHostFor: (loadDoc: (d: Record<string, unknown>) => Promise<unknown>) => { build?: ((d: unknown, view?: unknown) => never) | undefined; release?: (() => Promise<void>) | undefined; facts?: ((need: never) => Promise<{ text?: never; intersection?: Record<string, unknown> | null; volume?: number | null; area?: number | null; com?: number[] | null; bodies?: Array<{ name?: string; volume: number; area: number; }>; inertia?: InertiaFact | null; valid?: boolean | null; issues?: Array<{ code: string; entity: string; detail: string; }>; faces?: Array<{ name: string; surface?: string; area?: number; radius?: number; }>; }>) | undefined; load: never; edit: (ops: never, why?: string) => Promise<never>; geometry: () => { mesh: { positions: ArrayLike<number>; normals: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[]; } | null; edges: ViewEdge[]; box: { min: number[]; max: number[]; } | null; }; };
  selectedId: string | null;
  setCodeMode: Dispatch<StateUpdater<CodeMode>>;
  setLeftTab: (v: "Outliner" | "Features" | "Editor" | "Catalog" | "Variables" | "Script" | "Bodies" | "Chat" | "Render") => void;
  settleSketch: () => Promise<boolean>;
}

export function usePanels(deps: PanelsDeps) {
  const { codeMode, doc, edit, feature, guarded, leftTab, load, navPrefs, openBearing, openCase, openFastener, openKnurl, openPropeller, openScrew, openSpring, openTray, openWasher, redraw, revealLeft, scriptHostFor, selectedId, setCodeMode, setLeftTab, settleSketch } = deps;
  let pending: ReturnType<typeof setTimeout> | undefined;

  const catalog = useCatalog({
    controller, viewport: () => app.viewport, notify: (text, level) => store.notify(text, level),
    placed: () => redraw((n) => n + 1),
    upAxis: () => navPrefs.upAxis,
    library: libraryRegistry(),
    hide: (ids) => { const h = lookStore.hidden.value; lookStore.hidden.value = { ...h, ids: [...new Set([...h.ids, ...ids])] }; },
  });
  // External parts libraries: Insert is one document patch (one undo step); the provenance goes in the document's `sources` field
  const thumbRenderer = useMemo(() => makeThumbRenderer(controller), []);
  const libraryActions: LibraryActions = {
    insert: async (data, lib) => {
      catalog.disarm();   // Insert puts the part in now: the click-to-place mode armed by clicking its card is over
      const r = await insertPart(controller, lib, data);
      if (!r.ok) { store.notify(t('library.insert.failed', { title: data.part.title, reason: r.errors.map((e) => `${e.feature}: ${e.code}`).join('; ') }), 'error'); return false; }
      if (r.meshes) refreshMeshes();   // the part's reference meshes came along
      redraw((n) => n + 1);
      store.notify(t('library.inserted', { title: data.part.title, licence: data.licence ?? t('library.licence.unknown') }), 'success');
      return true;
    },
    openNew: (data, lib) => guarded(async () => { await load(openText(lib, data), { file: null }); }),
    download: (data) => { void platform.saveFile(downloadName(data), new TextDecoder().decode(data.bytes), 'application/json'); },
    sources: () => liveSources(doc),
  };
  const catalogPanel = <CatalogPanel hasDoc={!!doc} hasSolid={controller.hasSolid()} onItemDown={catalog.onItemDown} onItemKey={catalog.onItemKey} upAxis={navPrefs.upAxis} onPropeller={openPropeller} onKnurl={openKnurl} onScrew={openScrew} onWasher={openWasher} onNut={() => openFastener('nut')} onStandoff={() => openFastener('standoff')} onInsert={() => openFastener('insert')} onCase={openCase} onTray={openTray} onSpring={openSpring} onBearing={openBearing} library={{ registry: libraryRegistry(), actions: libraryActions, notify: (text, level) => store.notify(text, level), renderThumb: thumbRenderer }} />;
  /** A short fingerprint of the feature list, kept with the script so a later variable edit can tell the model is still exactly what the script built. */
  const featureSig = (features: unknown): string => { const j = JSON.stringify(features ?? []); let h = 5381; for (let i = 0; i < j.length; i++) h = ((h * 33) ^ j.charCodeAt(i)) >>> 0; return h.toString(36) + ':' + j.length; };
  /** After a Variables-tab edit: a document made by a script is rebuilt from that script with the edited values, if nothing was changed by hand since. */
  const rerunScriptForVariables = async (): Promise<void> => {
    const d = controller.document() as unknown as { script?: string; scriptSig?: string; name?: string; features?: unknown[]; variables?: Array<{ name: string; expr: string }> } | null;
    const code = d?.script;
    if (!d || typeof code !== 'string' || !code) return;
    const declared = new Set(evaluateScript(code).state.varDefs.map((v) => v.name));
    if (!declared.size) return;   // this script has no variables to follow
    if (d.scriptSig !== featureSig(d.features)) { store.notify(t('script.varsStale'), 'warn'); return; }
    if (readCosmeticKnurls((d as unknown as Record<string, unknown>).cosmeticKnurls).length) { store.notify(t('script.varsKnurl'), 'warn'); return; }   // a display record is not a feature: the signature does not see it, and the rebuilt document has none
    const all = d.variables ?? [];
    const vars = Object.fromEntries(all.filter((v) => declared.has(v.name)).map((v) => [v.name, v.expr]));
    const extras = all.filter((v) => !declared.has(v.name));   // variables added by hand are kept
    store.busy.value = true; app.scriptRunning = true;
    try {
      // The runner opens the empty part and then adds the whole list in one edit; here the finished part is opened in ONE load instead,
      // so the screen never shows the empty part while the big rebuild runs.
      let shell: Record<string, unknown> | null = null;
      let opened = false;
      const openWhole = async (features: unknown[]): Promise<void> => {
        opened = true;
        const top = features.reduce<number>((m, f) => Math.max(m, Number(/^F(\d+)$/.exec(String((f as { id?: string }).id))?.[1] ?? 0)), 0);
        await load(JSON.stringify({ ...emptyPart(d.name ?? 'Part'), ...shell, name: d.name, features, seq: top + 1 }));
      };
      const host = { ...scriptHostFor(async (dd) => { shell = dd; }), edit: async (ops: Array<{ feature: unknown }>) => { await openWhole(ops.map((o) => o.feature)); return { ok: true } as never; } };
      const r = await runScript(code, host as never, extras.length ? { variables: extras } : {}, { vars });
      if (r.errors.length) { store.notify(r.errors[0].message, 'error'); return; }
      if (!opened && shell) await openWhole([]);
      controller.setDocExtra('script', code);
      controller.setDocExtra('scriptSig', featureSig(controller.document()?.features));
      store.notify(t('script.rebuilt'), 'success');
      setLeftTab('Variables');   // the load put the panel back on the feature tree: stay where the edit was made
    } finally { store.busy.value = false; app.scriptRunning = false; }
  };
  const variablesPanel = <VariablesPanel doc={doc} onApply={async (patch, reason) => { const r = await controller.applyDocPatch(patch, reason); if (r.ok && patch.variables) await rerunScriptForVariables(); const open = r.ok && patch.variables ? controller.sketchDraft() : null; if (open) await controller.applySketchDraft({ ...open }); /* an open sketch re-solves its linked dimensions now, not only after it is finished */ redraw((n) => n + 1); return r; }} />;
  // Bodies: view state kept in the document (no feature, no undo step); the viewport is told at once
  const setBodyField = (key: 'appearance' | 'bodyNames' | 'view', value: unknown | null): void => {
    controller.setDocExtra(key, value && typeof value === 'object' && Object.keys(value).length ? value : null);
    app.viewport?.setBodyView(bodyViewNow());
    redraw((n) => n + 1);
  };
  /** A body as an edit names it: by the name the document gives it, or by one of its faces. */
  const targetOf = (r: BodyRow): BodyTarget => ({ ...(r.docName ? { docName: r.docName } : {}), face: [...r.faces].sort()[0] });
  const editBodies = (ops: EditOp[]): void => {
    void timed(() => controller.commit(ops, 'bodies')).then((r) => {
      if (!r.ok) { const e = (r.errors?.[0] ?? null) as unknown; const code = Array.isArray(e) ? (e[1] as { code?: string } | undefined)?.code : (e as { code?: string } | null)?.code; const reason = code ? t('diag.reason.' + code) : ''; store.notify(t('bodies.failed', { why: reason && reason !== 'diag.reason.' + code ? reason : code ?? '' }), 'error'); }
      store.select([]);
      redraw((n) => n + 1);
    });
  };
  const setHiddenBodies = (keys: string[]): void => setBodyField('view', mergeViewField((controller.document() as unknown as { view?: unknown } | null)?.view, { hiddenBodies: keys }));
  // a view-only import has no features: the tree lists its bodies instead (name, solid or surface, faces), with the same eye, select and isolate as the Bodies tab
  const viewOnlyImp = !!doc && doc.features.length === 0 && controller.hasImportedBody() && !controller.previewTree();
  const bodyRows = leftTab === 'Bodies' || (leftTab === 'Features' && viewOnlyImp) ? bodyRowsFor(true, { committed: true }) : [];
  const bodyFields = readBodyFields(doc);
  const bodiesPanel = <BodiesPanel rows={bodyRows} kindLine={viewOnlyImp} library={{ enabled: online.value.enabled, onEnable: () => setOnlineEnabled(true), own: appOwnTextures, list: () => onlineLibrary.list('wood') }}
    madeBy={(o) => { const f = (controller.document()?.features ?? []).find((x) => x.id === o.split('@')[0]) as { name?: string; type?: string } | undefined; return f ? f.name || f.type || o : null; }}
    selected={[...new Set(store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k))]}
    onSelect={(key, add) => store.select([key], add)}
    onToggleHidden={(key) => setHiddenBodies(setHidden(bodyFields, key, !bodyRows.find((r) => r.key === key)?.hidden, bodyRows))}
    onSolo={(key) => {   // isolate also hides the other components, in the same click; Show All brings both back
      const d = controller.document();
      const ins = d ? insertIds(d as never) : new Set<string>();
      const r = soloAll(bodyRows, key, [...ins], (row) => componentOfName(row.faces[0] ?? '', ins), asmState.hidden.value);
      asmState.hidden.value = r.components;
      setHiddenBodies(r.bodies);
    }}
    onShowAll={() => { asmState.hidden.value = []; setHiddenBodies(showAll()); }}
    isolated={app.isolateKeep ? app.isolateKeep.filter((k) => bodyRows.some((r) => r.key === k)).length : 0}
    onIsolate={() => {
      const keys = store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k);
      if (!keys.length) { store.notify(t('bodies.isolate.none'), 'info'); return; }
      app.isolateKeep = [...new Set(keys)]; app.viewport?.setBodyView(bodyViewNow()); app.viewport?.setHighlight(hlNames()); redraw((n) => n + 1);
    }}
    onExitIsolate={() => { app.isolateKeep = null; app.viewport?.setBodyView(bodyViewNow()); app.viewport?.setHighlight(hlNames()); redraw((n) => n + 1); }}
    onHideOthers={() => setHiddenBodies(hideOthers(bodyRows, store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k)))}
    onRename={(key, name) => {
      const row = bodyRows.find((r) => r.key === key);
      if (!row?.docName) { setBodyField('bodyNames', withName(bodyFields, key, name)); return; }
      // a body the document names is renamed in the document, in every feature that refers to it
      const ops = renameBodyOps((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, row.docName, name);
      if (!ops) { if (name.trim() && name.trim() !== row.docName) store.notify(t('bodies.nameTaken', { name: name.trim() }), 'error'); return; }
      if (bodyFields.bodyNames?.[key]) setBodyField('bodyNames', withName(bodyFields, key, ''));
      editBodies(ops);
    }}
    onCopy={(key) => { const r = bodyRows.find((x) => x.key === key); if (!r) return; const used = usedBodyNames((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, controller.lumps.flatMap((l) => (l.name ? [l.name] : []))); editBodies(copyBodyOps(targetOf(r), freeBodyName(used, r.named ? r.name : r.name))); }}
    onRemove={(keys) => { const ts = keys.flatMap((k) => { const r = bodyRows.find((x) => x.key === k); return r ? [targetOf(r)] : []; }); if (ts.length) editBodies(removeBodyOps(ts)); }}
    onCombine={(op, keys) => { const ts = keys.flatMap((k) => { const r = bodyRows.find((x) => x.key === k); return r ? [targetOf(r)] : []; }); if (ts.length >= 2) editBodies(combineBodyOps(op as CombineOp, ts[0], ts.slice(1), false, op === 'divide' ? freeBodyName(usedBodyNames((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, controller.lumps.flatMap((l) => (l.name ? [l.name] : []))), 'Divided') : undefined)); }}
    onLook={(key, patch) => {
      // a change to a selected body goes to every selected body; to an unselected one, to it alone
      const sel = new Set(store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k));
      const rows = bodyRows.filter((r) => (sel.has(key) ? sel.has(r.key) : r.key === key));
      if (rows.length) setBodyField('appearance', withLooks(bodyFields, rows, patch as Partial<Record<keyof BodyLookSpec, never>>));
    }} />;
  // the same look editor as the Bodies tab, for the part clicked in Photo preview
  const renderRows = leftTab === 'Render' && photoPreviewOn.value ? bodyRowsFor(true, { committed: true }) : [];
  const renderPanel = <RenderPanel hasStudy={renderRows.length > 0 && motionState.hasStudy()} parts={{ rows: renderRows, areas: () => faceAreas(controller.bodyFaces()),
    library: { enabled: online.value.enabled, onEnable: () => setOnlineEnabled(true), own: appOwnTextures, list: () => onlineLibrary.list('wood') },
    onLook: (keys, patch) => setBodyField('appearance', withLooks(readBodyFields(controller.document()), renderRows.filter((r) => keys.includes(r.key)), patch as Partial<Record<keyof BodyLookSpec, never>>)) }} />;
  const showVariables = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Variables'); };
  const showChat = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Chat'); };
  const showScript = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Script'); };
  /** The tab the last Run of the Script panel built into: Run again updates that part instead of opening another tab. */
  const scriptTab = useRef<number | null>(null);
  const scriptReport = useRef<{ errors: import('@kit/script').ScriptError[]; checks: import('@kit/script').ScriptCheck[]; ran: number | null } | undefined>(undefined);
  /** A Python CAD program (Sand3D) run from the editor: the first run builds the part; a run after that applies only what changed against the last run (the kernel rebuilds from the first changed feature on). */
  const runPython = async (code: string): Promise<{ errors: import('@kit/script').ScriptError[]; features?: number }> => {
    const d = controller.document() as unknown as ({ features?: Feat[]; name?: string } & Record<string, unknown>) | null;
    const own = !!d && d.scriptLang === 'sand3d' && typeof d.script === 'string';   // this part came from a program: edit it in place
    const run = runPyCadLive(code, partNameOf(String(d?.name ?? 'program')), own ? (d!.features as Feat[]) : null);
    if (!run.ok) return { errors: run.errors };
    const part = run.part as Record<string, unknown>;
    const nFeat = (part.features as unknown[]).length;
    const extras = () => { for (const [k, v] of Object.entries(run.extras)) controller.setDocExtra(k, v as never); controller.setDocExtra('script', code); controller.setDocExtra('scriptLang', 'sand3d'); };
    (window as unknown as { __pycadLines?: Record<string, number> }).__pycadLines = run.result?.lines;
    if (!own || !run.diff) {
      store.busy.value = true;
      try { await load(JSON.stringify({ ...emptyPart(files.names.next()), ...part, name: part.name ?? files.names.next() }), {}); extras(); }
      finally { store.busy.value = false; }
      redraw((n) => n + 1);
      return { errors: [], features: nFeat };
    }
    if (run.diff.changed) {
      store.busy.value = true;
      let res;
      try { res = await controller.edit(run.diff.ops as unknown as EditOp[], 'script'); } finally { store.busy.value = false; }
      if (!res.ok) {
        const lines = run.result?.lines ?? {};
        const errs = (res.errors ?? []).map(([id, e]) => ({ line: lines[id] ?? 0, message: `${id}: ${e.code}`, feature: id }));
        return { errors: errs.length ? errs : [{ line: 0, message: res.schemaError ?? 'the kernel could not build the changed program' }] };
      }
    }
    extras();
    redraw((n) => n + 1);
    return { errors: [], features: nFeat };
  };
  const scriptPanel = <ScriptPanel initial={scriptReport.current} onReport={(r) => { scriptReport.current = r; }} saved={String((doc as unknown as { script?: string } | null)?.script ?? '')} name={doc?.name} mode={codeMode} onMode={setCodeMode} onRun={(code, run) => detectScriptLang(code) === 'sand3d' ? runPython(code) : detectScriptLang(code) === 'build123d' ? Promise.resolve({ errors: [{ line: 1, message: t('script.build123d') }] }) : new Promise((resolve) => {
    const build = async (inPlace: boolean) => {
      // while it runs: busy (the autosave waits), and the part that is open stays as it is until the finished list is opened in one step
      store.busy.value = true; app.scriptRunning = true;
      try {
        const loadOpts = inPlace ? { keep: true, keepView: true } : {};
        const r = await runScript(code, scriptHostFor((d) => load(JSON.stringify({ ...emptyPart(files.names.next()), ...d }), loadOpts)), {}, { ...run, ...(new URLSearchParams(location.search).has('legacyScript') ? { batched: false } : {}) });
        if (r.cancelled) { store.notify(t('script.cancelled')); resolve({ errors: [] }); return; }
        scriptTab.current = tabSet.activeId;
        scriptReport.current = { errors: r.errors, checks: r.checks ?? [], ran: r.errors.length ? null : r.ops.length };
        controller.setDocExtra('script', code);
        controller.setDocExtra('scriptSig', featureSig(controller.document()?.features));
        redraw((n) => n + 1);
        setLeftTab('Script');
        if (!r.errors.length) store.notify(t('script.done', { count: r.ops.length }), 'success');
        for (const w of r.warnings ?? []) store.notify(`${w.line ? `Line ${w.line}: ` : ''}${w.message}`, 'warn');
        resolve({ errors: r.errors, checks: r.checks ?? [], features: r.ops.length });
      } finally { store.busy.value = false; app.scriptRunning = false; }
    };
    void (async () => {
      const d = controller.document() as unknown as { script?: string; name?: string } | null;
      const last = scriptTab.current !== null && tabSet.get(scriptTab.current) ? scriptTab.current : null;
      let scriptPartName: string | null = null;
      if (d?.script && last !== tabSet.activeId) { try { scriptPartName = evaluateScript(code).state.parts.at(-1)?.name ?? null; } catch { /* the run reports the error */ } }
      if (d && runsInPlace({ activeTabId: tabSet.activeId, lastRunTabId: last, docScript: d.script, docName: d.name, scriptPartName })) {
        if (!(await settleSketch())) { resolve({ errors: [] }); return; }
        await build(true);
      } else guarded(() => build(false));   // another part: a NEW untitled part; the current one stays open in its tab
    })();
  })} />;
  const showCatalog = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Catalog'); };
  // after a catalog drop the new shape is the selection: its tree row and its size box
  useEffect(() => setShapeSelector((id) => { selectShapeFeature(id); }), []);
  const chatPanel = <ChatPanel session={chatSession} link={agentLink} />;
  const inspector = (
    <PanelBoundary name="inspector" resetKey={selectedId}>
      <Inspector feature={feature} warnings={selectedId ? (store.featureWarnings.value[selectedId]?.all ?? (store.featureWarnings.value[selectedId] ? [store.featureWarnings.value[selectedId]] : [])) : []} onSet={(path, value) => {
        clearTimeout(pending);
        pending = setTimeout(() => edit([{ op: 'set', id: selectedId!, path, value }]), 150);
      }} />
    </PanelBoundary>
  );

  return {
    bodiesPanel,
    bodyRows,
    catalog,
    catalogPanel,
    chatPanel,
    inspector,
    libraryActions,
    scriptPanel, renderPanel,
    setBodyField,
    setHiddenBodies,
    showCatalog,
    showChat,
    showScript,
    showVariables,
    variablesPanel,
    viewOnlyImp,
  };
}
