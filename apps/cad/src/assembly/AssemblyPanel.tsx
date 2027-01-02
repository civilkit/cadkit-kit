// The Assembly panel (left tab "Outliner"): parts, mates, interference, bill of materials and exploded view in one place. All kernel and
// viewer access comes in through `AsmHost`, so the panel is tested with a fake host.
import { isPartFormat } from '../partVersion';
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { mateEditorOpen } from './state';
import type { EditOp } from '@ck/session';
import { Button, ButtonRow, CheckField, EditorSection, ExprInput, Icon, InlineName, Note, PanelCard, SegField, SelectField, Warn, textAttrs } from '@kit/ui';
import { t } from '../i18n';
import { densityOf } from '../inspect/mass';
import {
  availableConnectors, bomCsv, bomItems, bomText, bomTotal, componentOfName, componentRows, deleteComponentOps, insertFeature, insertIds, mateComponents, NO_PLACEMENT, partialNames, placementOps, refreshOps,
  type ComponentRow, type DocLike, type ExplodeDir, type ExplodeState, type Placement, type V3,
} from './model';
import {
  breakComponentLinkOps, expandFlexibleSubassemblyMates, getComponentLinkStatus, isSubassemblyComponent, isSubassemblyFlexible, linkInsertedPartOps, normalizeAvailableSources, setSubassemblyFlexibleOps, updateLinkedComponentsOps,
  type AvailableSourcesInput,
} from './linkedComponents';
import { isConnectorMateKind, KIND_GROUPS, MATE_KINDS, draftOf, draftProblem, hasValue, limitsAreAngles, mateChanges, mateDropsField, mateFeature, mateKind, newDraft, type MateDraft, type MateParam, type RefKey } from './mateKinds';
import { isComplete, mateRefOf, nextEmptySlot } from './mateRef';
import type { AsmComponent, AsmFeatureError, AsmReport } from './kernel';
import { massText } from '../inspect/mass';
import { MotionSections } from '../mech/MechanismSection';
import type { MechStore } from '../mech/store';
import type { PressStore } from '../mech/press/store';
import type { StressStore } from '../mech/stress/store';
import { MotionPanel } from '../motion/MotionPanel';
import type { MotionStore } from '../motion/store';
import type { PluginJointEntry } from '../pluginMotion';

export type Section = 'parts' | 'mates' | 'interference' | 'bom' | 'explode' | 'motion';
export const SECTIONS: Section[] = ['parts', 'mates', 'interference', 'bom', 'explode', 'motion'];

export interface AsmInterference { data: { bodies: number; pairs: Array<{ a: string; b: string; volume?: number; error?: string; intended?: boolean }> } | null; stale: boolean; busy: boolean; run(): void; setIntended?(a: string, b: string, volume: number | null): void }

export interface AsmHost {
  doc: (DocLike & { name?: string }) | null;
  /** remaining degrees of freedom by component id, from the last rebuild */
  dof: ReadonlyMap<string, number>;
  /** evaluated components from the last rebuild (including their connectors) */
  components?: readonly AsmComponent[];
  /** failed features by id (the kernel's code) */
  errors: ReadonlyMap<string, string>;
  /** the kernel's degrees-of-freedom report of the last rebuild (`assembly` of the regen reply), when it sent one */
  report?: AsmReport | null;
  /** detail of rejected features (mateGeometry `detail`, mateConflict neighbours) by feature id */
  featureErrors?: ReadonlyMap<string, AsmFeatureError>;
  hidden: readonly string[];
  explode: ExplodeState;
  selection: readonly string[];
  /** every face name on screen */
  faceNames(): string[];
  /** the edges on screen, so that a clicked rim can stand for its round face */
  edges?(): ReadonlyArray<{ key?: string; faces?: string[]; pts?: number[][] }>;
  /** the faces of the body that holds this face (for the interference highlight) */
  bodyFaces(name: string): string[];
  select(names: string[]): void;
  /** The pointer is over a component row (its id) or left it (null): the viewer tints the component. */
  hover?(id: string | null): void;
  frame(names: string[]): void;
  edit(ops: EditOp[]): Promise<boolean>;
  preview(ops: EditOp[]): Promise<{ ok: boolean; hint?: string }>;
  cancelPreview(): Promise<void>;
  samples(): Promise<Array<{ id: string; title: string; url: string }>>;
  readUrl(url: string): Promise<string>;
  openFile(opts?: { accept?: string[] }): Promise<{ name: string; text: string } | null>;
  saveFile(name: string, data: string, mime: string): Promise<void>;
  partVolume(part: unknown): Promise<number | null>;
  notify(text: string, level?: 'info' | 'warn' | 'error'): void;
  toggleHidden(id: string): void;
  /** Open this component's own part (its whole feature tree) to edit; Done in the app writes it back. Absent where the app cannot. */
  editPart?(id: string): void;
  setExplode(patch: Partial<ExplodeState>): void;
  interference: AsmInterference;
  /** Motion studies (the Motion section); absent where the app cannot drive a mechanism. */
  motion?: MotionStore;
  mech?: MechStore;
  press?: { store: PressStore; names: Record<string, string> };
  stress?: StressStore;
  /** Plugin-declared hinge/slide joints surfaced in the Motion section. */
  pluginJoints?: { entries: readonly PluginJointEntry[]; values: Readonly<Record<string, number>>; onChange(id: string, value: number): void; onReset(): void };
  /** Available external component sources (open tabs, library parts, files) for linked component status and sync. */
  linkedSources?: AvailableSourcesInput;
}

export interface AsmProps { host: AsmHost; section: Section; onSection(s: Section): void }

const fmt = (x: number, d = 3): string => String(+x.toPrecision(d));
const kindLabel = (k: string): string => (mateKind(k) ? t('asm.mate.kind.' + k) : t('asm.mate.kind.unknown', { kind: k }));

export function AssemblyPanel(p: AsmProps): JSX.Element {
  const { host } = p;
  return (
    <div class="asm" aria-label={t('asm.title')}>
      <div class="asm-tabs" role="tablist">
        {SECTIONS.map((s) => <button key={s} type="button" role="tab" class="asm-tab" aria-selected={p.section === s} onClick={() => p.onSection(s)}>{t('asm.sec.' + s)}</button>)}
      </div>
      {!host.doc ? <div class="empty">{t('asm.noDoc')}</div>
        : p.section === 'parts' ? <PartsSection host={host} />
        : p.section === 'mates' ? <MatesSection host={host} />
        : p.section === 'interference' ? <InterferenceSection host={host} />
        : p.section === 'bom' ? <BomSection host={host} />
        : p.section === 'motion' ? (host.motion ? (host.mech ? <MotionSections mech={host.mech} stress={host.stress} press={host.press} motion={<MotionPanel store={host.motion} pluginJoints={host.pluginJoints?.entries} pluginJointValues={host.pluginJoints?.values} onPluginJointChange={host.pluginJoints?.onChange} onPluginJointReset={host.pluginJoints?.onReset} />} /> : <MotionPanel store={host.motion} pluginJoints={host.pluginJoints?.entries} pluginJointValues={host.pluginJoints?.values} onPluginJointChange={host.pluginJoints?.onChange} onPluginJointReset={host.pluginJoints?.onReset} />) : <div class="empty">{t('motion.none')}</div>)
        : <ExplodeSection host={host} />}
    </div>
  );
}

// ---- helpers ---------------------------------------------------------------------------------------------------------

const facesOfComponent = (host: AsmHost, id: string): string[] => { const ins = insertIds(host.doc!); return host.faceNames().filter((n) => componentOfName(n, ins) === id); };
const nameOfFace = (host: AsmHost, face: string | undefined): string => {
  if (!face) return t('asm.mate.unpicked');
  const c = componentOfName(face, insertIds(host.doc!));
  return c ? (host.doc!.features.find((f) => f.id === c)?.name ?? c) : t('asm.mate.root');
};

function DofBadge(p: { row: ComponentRow }): JSX.Element {
  const r = p.row;
  if (r.suppressed) return <span class="asm-dof off">{t('asm.part.suppressed')}</span>;
  if (r.dof === null) return r.fixed ? <span class="asm-dof ok">{t('asm.dof.fixed')}</span> : <span class="asm-dof off">{t('asm.dof.unknown')}</span>;
  if (r.fixed) return <span class="asm-dof ok">{t('asm.dof.fixed')}</span>;
  return <span class={'asm-dof ' + (r.dof === 0 ? 'ok' : 'free')} title={r.dof === 0 ? t('asm.dof.tip.zero', { name: r.name }) : t('asm.dof.tip', { name: r.name, n: r.dof ?? 0 })}>{r.dof === 0 ? t('asm.dof.zero') : t('asm.dof', { n: r.dof ?? 0 })}</span>;
}

// ---- parts -----------------------------------------------------------------------------------------------------------

/** One labelled row of the panel kit (`Field` of @kit/ui: its name clashes with the Inspector's `Field` type in the package index). */
function FieldRow(p: { label: string; title?: string; children: ComponentChildren }): JSX.Element {
  return <label class="fedit-fld" title={p.title}><span class="fedit-fld-label">{p.label}</span><span class="fedit-ctl">{p.children}</span></label>;
}

/** A number in the panel's field grid (label left, value with its unit inside the box); `allowEmpty` leaves an optional value unset. */
function Num(p: { label: string; shown?: string; value: number | string; unit?: string; optional?: boolean; expr?: boolean; title?: string; onValue(v: number | string): void }): JSX.Element {
  return (
    <label class="fedit-fld" title={p.title}>
      <span class="fedit-fld-label">{p.shown ?? p.label}</span>
      <span class="fedit-num">
        <ExprInput value={hasValue(p.value) ? p.value : ''} unit={p.unit} label={p.label} plain={!p.expr} allowEmpty={p.optional}
          onValue={(v) => { if (p.expr && typeof v === 'string' && hasValue(v)) { p.onValue(v); return; } const x = typeof v === 'number' ? v : parseFloat(v); p.onValue(Number.isFinite(x) ? x : p.optional ? NaN : 0); }} />
      </span>
    </label>
  );
}

function PlacementFields(p: { value: Placement; onChange(v: Placement): void }): JSX.Element {
  const v = p.value;
  const num = (k: 'dx' | 'dy' | 'dz' | 'angle') => <Num key={k} label={t('asm.place.' + k)} unit={k === 'angle' ? '\u00B0' : 'mm'} value={v[k]} onValue={(x) => p.onChange({ ...v, [k]: x as number })} />;
  return (
    <>
      {num('dx')}{num('dy')}{num('dz')}
      <SelectField name="axis" label={t('asm.place.axis')} value={v.axis ?? ''} options={[['', t('asm.place.none')], ['x', 'X'], ['y', 'Y'], ['z', 'Z']]}
        onChange={(a) => p.onChange({ ...v, axis: a === 'x' || a === 'y' || a === 'z' ? a : null })} />
      {v.axis ? num('angle') : null}
    </>
  );
}

function PartsSection({ host }: { host: AsmHost }): JSX.Element {
  const [samples, setSamples] = useState<Array<{ id: string; title: string; url: string }> | null>(null);
  const [chosen, setChosen] = useState<{ title: string; part: Record<string, unknown>; source: string } | null>(null);
  const [place, setPlace] = useState<Placement>(NO_PLACEMENT);
  const [fixedChoice, setFixed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [editPlace, setEditPlace] = useState<Placement | null>(null);
  useEffect(() => { let live = true; void host.samples().then((s) => { if (live) setSamples(s); }).catch(() => { if (live) setSamples([]); }); return () => { live = false; }; }, []);
  const rows = componentRows(host.doc, host.dof);
  const fixed = fixedChoice ?? rows.length === 0;   // the first part is what the others are placed against, unless the user says otherwise

  const accept = (name: string, text: string, source: string): boolean => {
    try {
      const d = JSON.parse(text) as Record<string, unknown>;
      if (!isPartFormat(d.format) || !Array.isArray(d.features)) { host.notify(t('asm.insert.notPart'), 'error'); return false; }
      setChosen({ title: name, part: d, source }); return true;
    } catch (e) { host.notify(t('asm.insert.failed', { message: (e as Error).message }), 'error'); return false; }
  };
  const pickSample = async (url: string) => {
    if (!url) { setChosen(null); return; }
    const s = samples?.find((x) => x.url === url);
    setBusy(true);
    try { accept(s?.title ?? url, await host.readUrl(url), s?.id ?? url); } catch (e) { host.notify(t('asm.insert.failed', { message: (e as Error).message }), 'error'); } finally { setBusy(false); }
  };
  const openFile = async () => { const f = await host.openFile({ accept: ['.ckpart', '.ckpart', '.json'] }); if (f) accept(f.name, f.text, f.name); };
  const insert = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const f = insertFeature(chosen.part, place, { source: chosen.source, fixed, doc: host.doc });
      if (await host.edit([{ op: 'add', feature: f }])) { setFixed(null); host.notify(t('asm.insert.inserted', { name: String(f.name) })); }
    } finally { setBusy(false); }
  };
  /** Parse a stored part, or null (with the notice) when it is not one. */
  const parsePart = (text: string): Record<string, unknown> | null => {
    try {
      const d = JSON.parse(text) as Record<string, unknown>;
      if (isPartFormat(d.format) && Array.isArray(d.features)) return d;
    } catch { /* falls through */ }
    return null;
  };
  /** Re-read the parts of components that came from the sample list (all of them, or just `only`) and update the ones that changed: one undo step. */
  const refresh = async (only?: ComponentRow) => {
    if (!host.doc) return;
    setBusy(true);
    try {
      const list = samples ?? await host.samples().catch(() => []);
      const ops: EditOp[] = [];
      let same = 0, gone = 0, changedN = 0;
      for (const r of only ? [only] : rows) {
        const s = list.find((x) => x.id === r.source);
        if (!s) { gone++; continue; }
        let fresh: Record<string, unknown> | null = null;
        try { fresh = parsePart(await host.readUrl(s.url)); } catch { /* counted below */ }
        if (!fresh) { gone++; continue; }
        const o = refreshOps(host.doc, r.id, fresh);
        if (o.changed) { ops.push(...o.ops); changedN++; } else same++;
      }
      if (ops.length && !(await host.edit(ops))) return;
      host.notify(t('asm.refresh.done', { changed: changedN, same, gone }), gone && !changedN ? 'warn' : 'info');
    } finally { setBusy(false); }
  };
  /** Update one component from a part file the user points at (a file source cannot be re-read by name). */
  const refreshFromFile = async (r: ComponentRow) => {
    const f = await host.openFile({ accept: ['.ckpart', '.ckpart', '.json'] });
    if (!f || !host.doc) return;
    const fresh = parsePart(f.text);
    if (!fresh) { host.notify(t('asm.insert.notPart'), 'error'); return; }
    const o = refreshOps(host.doc, r.id, fresh);
    if (!o.changed) { host.notify(t('asm.refresh.done', { changed: 0, same: 1, gone: 0 })); return; }
    if (await host.edit(o.ops)) host.notify(t('asm.refresh.done', { changed: 1, same: 0, gone: 0 }));
  };
  const del = async (r: ComponentRow) => {
    const ops = deleteComponentOps(host.doc!, r.id);
    if (await host.edit(ops)) host.notify(ops.length > 1 ? t('asm.part.deleted', { name: r.name, n: ops.length - 1 }) : t('asm.part.deletedOnly', { name: r.name }));
  };
  const selectRow = (r: ComponentRow) => { setSel(r.id); setEditPlace({ dx: r.dx, dy: r.dy, dz: r.dz, axis: r.axis, angle: r.angle || 90 }); host.select(facesOfComponent(host, r.id)); };

  const availableSources = host.linkedSources ?? [];
  const normSources = useMemo(() => normalizeAvailableSources(availableSources), [availableSources]);

  const linkComponent = async (r: ComponentRow) => {
    if (!host.doc) return;
    let sourceKind: 'file' | 'tab' | 'library' = 'tab';
    let sourceUri = '';
    let sourceHash: string | undefined;
    const match =
      (r.source ? normSources.get(r.source) : undefined) ??
      [...normSources.values()].find((s) => s.name === r.partName || s.name === r.name) ??
      [...normSources.values()][0];
    if (match) {
      sourceKind = match.sourceKind;
      sourceUri = match.sourceUri;
      sourceHash = match.sourceHash;
    } else if (r.source) {
      sourceKind = samples?.some((s) => s.id === r.source) ? 'library' : 'file';
      sourceUri = r.source;
    } else {
      const f = await host.openFile({ accept: ['.ckpart', '.ckpart', '.json'] });
      if (f) {
        sourceKind = 'file';
        sourceUri = f.name;
      } else {
        sourceKind = 'tab';
        sourceUri = `tab:${r.partName || r.name || r.id}`;
      }
    }
    const ops = linkInsertedPartOps(host.doc, r.id, { sourceKind, sourceUri, ...(sourceHash ? { sourceHash } : {}) });
    if (ops.length && (await host.edit(ops))) {
      host.notify(t('asm.link.linkedDone', { name: r.name, source: sourceUri }));
    }
  };

  const updateLink = async (r: ComponentRow) => {
    if (!host.doc) return;
    const { ops, updatedIds } = updateLinkedComponentsOps(host.doc, availableSources, [r.id]);
    if (ops.length) {
      if (await host.edit(ops)) host.notify(t('asm.link.updatedDone', { n: updatedIds.length }));
      return;
    }
    await refreshFromFile(r);
  };

  const staleLinks = rows.filter((r) => { const s = getComponentLinkStatus(host.doc, r.id, availableSources); return s?.linked && s.outOfDate && s.sourceAvailable; });
  const updateAllLinks = async () => {
    if (!host.doc) return;
    const { ops, updatedIds } = updateLinkedComponentsOps(host.doc, availableSources, staleLinks.map((r) => r.id));
    if (ops.length && (await host.edit(ops))) host.notify(t('asm.link.updatedDone', { n: updatedIds.length }));
  };

  const breakLink = async (r: ComponentRow) => {
    if (!host.doc) return;
    const ops = breakComponentLinkOps(host.doc, r.id);
    if (ops.length && (await host.edit(ops))) {
      host.notify(t('asm.link.brokenDone', { name: r.name }));
    }
  };

  const toggleFlexible = async (r: ComponentRow, nextFlexible: boolean) => {
    if (!host.doc) return;
    const ops = setSubassemblyFlexibleOps(host.doc, r.id, nextFlexible);
    if (ops.length) await host.edit(ops);
  };

  const rowActions = (r: ComponentRow): JSX.Element => {
    const linkStatus = getComponentLinkStatus(host.doc, r.id, availableSources);
    const isLinked = Boolean(linkStatus?.linked);
    const isSubasm = isSubassemblyComponent(host.doc, r.id);
    const flexible = isSubassemblyFlexible(host.doc, r.id);
    // a button with its label both visible and as the accessible name (the tests and screen readers find it by that name)
    const act = (label: string, onClick: () => void, o: { action?: string; testid?: string; pressed?: boolean; title?: string; danger?: boolean; icon?: string } = {}) => (
      <button type="button" class={'btn' + (o.danger ? ' danger' : '') + (o.pressed ? ' on' : '')} aria-label={label} title={o.title ?? label} aria-pressed={o.pressed} data-action={o.action} data-testid={o.testid} onClick={onClick}>
        {o.icon ? <Icon name={o.icon} size={14} /> : null}{label}
      </button>
    );
    return (
      <div class="fedit-actions asm-row-acts" onClick={(e) => e.stopPropagation()}>
        {act(r.fixed ? t('asm.part.float') : t('asm.part.fix'), () => void host.edit([{ op: 'set', id: r.id, path: 'fixed', value: !r.fixed }]), { pressed: r.fixed })}
        {act(r.suppressed ? t('asm.part.unsuppress') : t('asm.part.suppress'), () => void host.edit([{ op: 'set', id: r.id, path: 'suppressed', value: !r.suppressed }]), { pressed: r.suppressed })}
        {act(t('asm.part.rename'), () => setRenaming(r.id), { icon: 'edit' })}
        {host.editPart ? act(t('asm.part.editPartShort'), () => host.editPart!(r.id), { action: 'edit-part', title: t('asm.part.editPart') }) : null}
        {r.source ? act(t('asm.refresh.oneShort'), () => void (samples?.some((x) => x.id === r.source) ? refresh(r) : refreshFromFile(r)), { action: 'refresh-part', title: t('asm.refresh.one') }) : null}
        {isSubasm ? act(flexible ? t('asm.subasm.flexible') : t('asm.subasm.rigid'), () => void toggleFlexible(r, !flexible), { action: 'toggle-flexible', testid: `toggle-flexible-${r.id}`, pressed: flexible, title: flexible ? t('asm.subasm.flexibleTip') : t('asm.subasm.rigidTip') }) : null}
        {isLinked ? (
          <>
            {linkStatus?.outOfDate || linkStatus?.sourceAvailable ? act(t('asm.link.update'), () => void updateLink(r), { action: 'update-link', testid: `update-link-${r.id}` }) : null}
            {act(t('asm.link.break'), () => void breakLink(r), { action: 'break-link', testid: `break-link-${r.id}` })}
          </>
        ) : act(t('asm.link.linkTo'), () => void linkComponent(r), { action: 'link-component', testid: `link-component-${r.id}` })}
        {act(t('asm.part.delete'), () => void del(r), { danger: true, icon: 'trash' })}
      </div>
    );
  };

  return (
    <div class="asm-sec fedit">
      <EditorSection id="asm.insert" title={t('asm.insert.title')} defaultClosed={rows.length > 0} summary={chosen ? String(chosen.part.name ?? chosen.title) : undefined}>
        <SelectField name="sample" label={t('asm.insert.sample')} value={chosen ? samples?.find((s) => s.id === chosen.source)?.url ?? '' : ''}
          options={[['', t('asm.insert.choose')], ...(samples ?? []).map((s): [string, string] => [s.url, s.title])]} onChange={(u) => void pickSample(u)} />
        <ButtonRow><Button onClick={() => void openFile()}>{t('asm.insert.file')}</Button></ButtonRow>
        {chosen ? <Note id="chosen"><span class="asm-chosen">{String(chosen.part.name ?? chosen.title)}</span></Note> : null}
        <PlacementFields value={place} onChange={setPlace} />
        <CheckField name="fixed" label={t('asm.insert.fixedShort')} sub={t('asm.insert.fixedSub')} value={fixed} onChange={setFixed} />
        <ButtonRow end><Button kind="primary" disabled={!chosen || busy} onClick={() => void insert()}>{busy ? t('asm.insert.loading') : t('asm.insert.go')}</Button></ButtonRow>
      </EditorSection>
      <EditorSection id="asm.components" title={t('asm.parts.list')} summary={String(rows.length)}>
        {rows.some((r) => r.source) || staleLinks.length ? (
          <ButtonRow>
            {rows.some((r) => r.source) ? <button type="button" class="btn" disabled={busy} title={t('asm.refresh.allTip')} data-action="refresh-all" onClick={() => void refresh()}>{t('asm.refresh.all')}</button> : null}
            {staleLinks.length ? <button type="button" class="btn" data-action="update-all-links" onClick={() => void updateAllLinks()}>{t('asm.link.updateAll', { n: staleLinks.length })}</button> : null}
          </ButtonRow>
        ) : null}
        {rows.length === 0 ? <Note>{t('asm.parts.empty')}</Note> : null}
        {rows.map((r) => {
          const hidden = host.hidden.includes(r.id);
          const linkStatus = getComponentLinkStatus(host.doc, r.id, availableSources);
          return (
            <div key={r.id}>
              <div class={'asm-row' + (sel === r.id ? ' sel' : '') + (r.suppressed ? ' suppressed' : '') + (hidden ? ' hid' : '')} onMouseEnter={() => host.hover?.(r.id)} onMouseLeave={() => host.hover?.(null)} onClick={() => (sel === r.id ? setSel(null) : selectRow(r))} title={t('asm.part.select', { name: r.name })}>
                <span class="row-id">{r.id}</span>
                {renaming === r.id
                  ? <InlineName value={r.name} onCommit={(n) => { setRenaming(null); void host.edit([{ op: 'set', id: r.id, path: 'name', value: n }]); }} onCancel={() => setRenaming(null)} />
                  : <span class="row-name" onDblClick={() => setRenaming(r.id)}><span class="asm-name">{r.name}</span><small class="asm-part">{r.partName}{linkStatus?.linked ? <span class={'asm-link-badge' + (linkStatus.outOfDate ? ' stale' : '')} data-testid={`linked-badge-${r.id}`} title={linkStatus.sourceUri}>{linkStatus.outOfDate ? t('asm.link.outOfDate') : t('asm.link.linked')}</span> : null}</small></span>}
                <DofBadge row={r} />
                <span class="asm-acts" onClick={(e) => e.stopPropagation()}>
                  <button type="button" class="row-act on" aria-pressed={!hidden} title={hidden ? t('asm.part.show') : t('asm.part.hide')} aria-label={hidden ? t('asm.part.show') : t('asm.part.hide')} onClick={() => host.toggleHidden(r.id)}><Icon name={hidden ? 'eye-off' : 'eye'} size={16} /></button>
                </span>
              </div>
              {sel === r.id && editPlace ? (
                <div class="asm-detail" aria-label={t('asm.part.edit', { name: r.name })}>
                  {rowActions(r)}
                  <PlacementFields value={editPlace} onChange={setEditPlace} />
                  <ButtonRow end><Button onClick={() => { const ops = placementOps(r.id, r, editPlace); if (ops.length) void host.edit(ops); }}>{t('asm.place.apply')}</Button></ButtonRow>
                </div>
              ) : null}
            </div>
          );
        })}
      </EditorSection>
    </div>
  );
}

const mateLabel = (doc: DocLike, id: string): string => {
  const f = doc.features.find((x) => x.id === id) as ({ name?: string; kind?: string } | undefined);
  return f?.name ?? (f ? `${kindLabel(String(f.kind ?? 'coincident'))} ${id}` : id);
};
const REJECT_CODES = new Set(['mateConflict', 'mateGeometry', 'mateFixed', 'mateSameBody', 'missingReference']);
/** Why the kernel rolled a mate back, in a sentence. */
function rolledBack(doc: DocLike, id: string, e: AsmFeatureError): string {
  const others = (e.mates ?? []).filter((m) => m !== id).map((m) => mateLabel(doc, m)).join(', ');
  const why = e.code === 'mateConflict' ? t('asm.rb.conflict', { mates: others || '-' })
    : e.code === 'mateGeometry' ? t('asm.rb.geometry', { detail: e.detail ?? '-' })
    : e.code === 'mateFixed' ? t('asm.rb.fixed') : e.code === 'mateSameBody' ? t('asm.rb.sameBody') : t('asm.rb.missing');
  return t('asm.rb.note', { name: mateLabel(doc, id), why });
}

function DofReport(p: { host: AsmHost; selMate: string | null; onMate(id: string): void }): JSX.Element | null {
  const { host } = p, r = host.report, doc = host.doc!;
  const rejected = [...(host.featureErrors ?? [])].filter(([id, e]) => REJECT_CODES.has(e.code) && doc.features.some((f) => f.id === id && f.type === 'mate'));
  if (!r && !rejected.length) return null;
  const nameOf = (id: string) => doc.features.find((f) => f.id === id)?.name ?? id;
  return (
    <EditorSection id="asm.dof" title={t('asm.rep.title')} summary={r ? t('asm.rep.total', { n: r.dof.total }) : t('asm.rb.tag')}>
    <div class="asm-report" aria-label={t('asm.rep.title')}>
      {r ? (
        <>
          <div class="asm-rep-total" role="status">
            <b>{t('asm.rep.total', { n: r.dof.total })}</b> <span>{t('asm.rep.split', { t: r.dof.translational, r: r.dof.rotational })}</span>
            {r.truncated ? <small> {t('asm.rep.truncated')}</small> : null}
          </div>
          {r.components.length ? (
            <ul class="asm-rep-comps">
              {r.components.map((c) => (
                <li key={c.id} class={c.fixed ? 'fixed' : c.dof === 0 ? 'ok' : 'free'}>
                  <span>{nameOf(c.id)}</span>
                  <span class="val">{c.fixed ? t('asm.dof.fixed') : t('asm.rep.comp', { n: c.dof, t: c.translational, r: c.rotational })}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {r.overConstrained || r.redundant.length || r.conflicts.length ? (
            <div class="asm-banner warn" role="alert">
              <b>{t('asm.rep.over')}</b>
              {r.redundant.length ? <div>{t('asm.rep.redundant', { mates: r.redundant.map((m) => mateLabel(doc, m)).join(', ') })}</div> : null}
              {r.redundant.map((m) => <button type="button" key={m} class={'asm-pair' + (p.selMate === m ? ' sel' : '')} onClick={() => p.onMate(m)}><span>{mateLabel(doc, m)}</span><span class="val">{t('asm.rep.redundantTag')}</span></button>)}
              {r.conflicts.map((c) => (
                <button type="button" key={c.mate} class={'asm-pair conflict' + (p.selMate === c.mate ? ' sel' : '')} onClick={() => p.onMate(c.mate)} title={t('asm.rep.conflictTip')}>
                  <span>{t('asm.rep.conflict', { mate: mateLabel(doc, c.mate), with: c.with.map((m) => mateLabel(doc, m)).join(', ') || '-' })}</span>
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {rejected.map(([id, e]) => <div key={id} class="asm-note warn fedit-warn" role="status">{rolledBack(doc, id, e)}</div>)}
    </div>
    </EditorSection>
  );
}

// ---- mates -----------------------------------------------------------------------------------------------------------

function MatesSection({ host }: { host: AsmHost }): JSX.Element {
  const doc = host.doc!;
  const mates = doc.features.filter((f) => f.type === 'mate');
  const liftedMates = useMemo(() => expandFlexibleSubassemblyMates(doc).liftedMates, [doc]);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  useEffect(() => { mateEditorOpen.value = editing !== null; return () => { mateEditorOpen.value = false; }; }, [editing]);
  const [draft, setDraft] = useState<MateDraft>(() => newDraft());
  const [picking, setPicking] = useState<RefKey | null>(null);
  const [selMate, setSelMate] = useState<string | null>(null);
  const [driving, setDriving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [previewed, setPreviewed] = useState(false);
  const faces = useMemo(() => new Set(host.faceNames()), [host.faceNames().length]);
  const selKey = host.selection.join('\u0001');
  const rows = componentRows(doc, host.dof);

  // a face picked in the model (or a rim, where an axis is wanted) fills the slot being picked; the next one is then armed
  useEffect(() => {
    if (!picking) return;
    const k = mateKind(draft.kind);
    const slot = k?.refs.find((r) => r.key === picking);
    if (!k || !slot?.accept.includes('face')) return;
    const got = mateRefOf(host.selection, faces, host.edges?.() ?? [], slot);
    if (!got) return;
    if ('why' in got) { setMsg(t('asm.mate.pickWrong.' + got.why)); return; }
    if (Object.entries(draft.refs).some(([key, v]) => key !== picking && v === got.ref)) return;   // the click that filled the slot before is still selected
    const refs = { ...draft.refs, [picking]: got.ref };
    setDraft((d) => ({ ...d, refs: { ...d.refs, [picking]: got.ref } })); setMsg(null);
    const next = nextEmptySlot(k, refs);
    setPicking(next);
    if (next) host.select([]); else if (isComplete(k, refs)) setShow(true);
  }, [selKey, picking]);
  // both faces chosen by clicking: show the result at once
  const [show, setShow] = useState(false);

  const open = (id: string | 'new', d: MateDraft) => {
    const k = mateKind(d.kind);
    let refs = d.refs;
    // a new mate starts picking; a face already selected fills its first slot
    const first = id === 'new' && k ? nextEmptySlot(k, refs) : null;
    const slot = k?.refs.find((r) => r.key === first);
    const got = first && slot ? mateRefOf(host.selection, faces, host.edges?.() ?? [], slot) : null;
    if (first && got && 'ref' in got) refs = { ...refs, [first]: got.ref };
    setEditing(id); setDraft({ ...d, refs }); setPicking(id === 'new' && k ? nextEmptySlot(k, refs) : null); setMsg(null); setPreviewed(false); setDriving(false); setShow(false); host.select([]);
  };
  const close = () => { if (previewed) void host.cancelPreview(); setEditing(null); setPicking(null); setMsg(null); setPreviewed(false); setDriving(false); setShow(false); };
  const problem = draftProblem(draft);
  const old = editing && editing !== 'new' ? (doc.features.find((f) => f.id === editing) as Record<string, unknown> | undefined) : undefined;
  const opsOf = (): EditOp[] => {
    if (!old) return [{ op: 'add', feature: mateFeature(draft) }];
    if (String(old.kind) !== draft.kind || mateDropsField(old, draft)) return [{ op: 'replace', id: editing!, feature: { ...mateFeature(draft), id: editing! } }];
    return mateChanges(old, draft).map((c) => ({ op: 'set' as const, id: editing!, path: c.path, value: c.value }));
  };
  const apply = async () => {
    if (problem) { setMsg(t(problem)); return; }
    const ops = opsOf();
    if (previewed) { await host.cancelPreview(); setPreviewed(false); }
    if (!ops.length) { close(); return; }
    if (await host.edit(ops)) { host.notify(old ? t('asm.mate.update') : t('asm.mate.ok')); setEditing(null); setMsg(null); }
  };
  const preview = async () => {
    if (problem) { setMsg(t(problem)); return; }
    const r = await host.preview(opsOf());
    setPreviewed(r.ok);
    setMsg(r.ok ? t('asm.mate.previewOk') : (r.hint ?? t('asm.mate.failed', { code: '?' })));
  };
  useEffect(() => { if (show && !problem) { setShow(false); void preview(); } }, [show, draft]);
  const setKind = (id: string) => {
    const refs = isConnectorMateKind(draft.kind) === isConnectorMateKind(id) ? draft.refs : {}, k = mateKind(id);
    setDraft((d) => ({ ...newDraft(id), refs, name: d.name, flip: d.flip }));
    if (editing === 'new' && k) { const next = nextEmptySlot(k, refs); setPicking(next); if (next) host.select([]); }
  };
  const connOptions = useMemo(() => availableConnectors(doc, host.components), [doc, host.components]);
  // the test slider of a Drive field: every change previews the motion (the preview is dropped on Cancel; Apply keeps the value)
  const driveKey = mateKind(draft.kind)?.params.find((q) => q.drive)?.key;
  const driveVal = driveKey ? draft.params[driveKey] : undefined;
  useEffect(() => {
    if (!driving || !editing) return;
    const id = setTimeout(() => { void preview(); }, 90);
    return () => clearTimeout(id);
  }, [driving, driveVal]);
  const selectMate = (id: string) => {
    setSelMate(id);
    const m = doc.features.find((f) => f.id === id) as Record<string, unknown> | undefined;
    const names = (['a', 'a2', 'b', 'b2', 'c', 'd'] as const).map((k) => m?.[k]).filter((n): n is string => typeof n === 'string' && faces.has(n));
    host.select(names);
  };
  const kdef = mateKind(draft.kind);
  const unitOf = (q: MateParam): string | undefined => (limitsAreAngles(draft) && (q.key === 'min' || q.key === 'max')) || q.type === 'angle' ? '\u00B0' : q.type === 'length' || q.key === 'min' || q.key === 'max' ? 'mm' : undefined;
  const movers = rows.filter((r) => !r.fixed && !r.suppressed && r.dof !== null);
  const setParam = (key: string, x: number | string) => setDraft((d) => ({ ...d, params: { ...d.params, [key]: x } }));
  const optional = (label: string, opt?: boolean) => (opt ? `${label} (${t('asm.mate.optional')})` : label);
  const shownParams = (kdef?.params ?? []).filter((q) => !q.vec);
  const vecKeys = [...new Set((kdef?.params ?? []).filter((q) => q.vec).map((q) => q.vec!.key))];
  const hasValues = !!kdef && (shownParams.length > 0 || vecKeys.length > 0 || !!kdef.choice || kdef.flip);
  const noConn = connOptions.length === 0;
  // a generic slot reads "First: Face"; a named one ("Stop face", "Slot wall") reads as itself, numbered when the kind has two of it
  const refLabel = (r: { key: RefKey; label: string }): string => {
    if (['face', 'axis', 'connector'].includes(r.label)) return `${t('asm.mate.ref.' + r.key)}: ${t('asm.mate.ref.' + r.label)}`;
    const same = (kdef?.refs ?? []).filter((x) => x.label === r.label);
    return same.length > 1 ? `${t('asm.mate.ref.' + r.label)} ${same.findIndex((x) => x.key === r.key) + 1}` : t('asm.mate.ref.' + r.label);
  };
  const refText = (v: string): string => { const face = v.replace(/@[^@]*$/, ''); return `${nameOfFace(host, v)} \u00B7 ${face}`; };
  const editorKeys = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Enter' && el.tagName !== 'BUTTON' && el.tagName !== 'SELECT' && !el.closest('.expr-list') && !problem) { e.preventDefault(); void apply(); }
  };

  return (
    <div class="asm-sec fedit">
      {!editing && !host.report && movers.length ? <div class="asm-tip" role="status">{movers.map((r) => (r.dof === 0 ? t('asm.dof.tip.zero', { name: r.name }) : t('asm.dof.tip', { name: r.name, n: r.dof ?? 0 }))).join(' \u00B7 ')}</div> : null}
      {/* while a mate is made or edited the editor is what matters: the report comes back when it closes */}
      {!editing ? <DofReport host={host} selMate={selMate} onMate={selectMate} /> : null}
      {editing ? (
        <div class="asm-mate-editor" onKeyDown={editorKeys}>
        <PanelCard id="mate-editor" icon="mate" title={old ? t('asm.mate.titleEdit') : t('asm.mate.titleNew')}
          onOk={() => void apply()} okDisabled={problem ? t(problem) : null} onClose={close}
          footer={<ButtonRow end><Button act="preview" disabled={!!problem} onClick={() => void preview()}>{t('asm.mate.preview')}</Button></ButtonRow>}>
          <div class="fedit-sec"><div class="fedit-sec-fields">
            <FieldRow label={t('asm.mate.kind')} title={kdef ? t('asm.mate.tip.' + kdef.id) : undefined}>
              <select value={draft.kind} aria-label={t('asm.mate.kind')} onChange={(e) => setKind((e.target as HTMLSelectElement).value)}>
                {KIND_GROUPS.map((g) => (
                  <optgroup key={g} label={t('asm.mate.group.' + g)}>
                    {MATE_KINDS.filter((k) => k.group === g && (!k.pending || k.id === draft.kind)).map((k) => {
                      const why = k.pending ? t('asm.mate.pending.' + k.id) : g === 'connector' && noConn ? t('asm.mate.noConnectorsShort') : null;
                      return <option key={k.id} value={k.id} disabled={!!why && k.id !== draft.kind} title={why ?? t('asm.mate.tip.' + k.id)}>{k.icon} {kindLabel(k.id)}{why ? ` (${k.pending ? t('asm.mate.pendingTag') : t('asm.mate.needsConnectors')})` : ''}</option>;
                    })}
                  </optgroup>
                ))}
                {!kdef ? <option value={draft.kind}>{kindLabel(draft.kind)}</option> : null}
              </select>
            </FieldRow>
            {kdef ? <Note id="kind-tip">{kdef.pending ? t('asm.mate.pending.' + kdef.id) : t('asm.mate.tip.' + kdef.id)}</Note> : null}
          </div></div>
          <EditorSection id="asm.mate.refs" title={t('asm.mate.sec.refs')} help={t(isConnectorMateKind(draft.kind) ? 'asm.mate.connectorHint' : 'asm.mate.hint')}>
            {(kdef?.refs ?? []).map((r) => (
              r.accept.includes('connector') ? (
                <label class="fedit-fld" key={r.key}>
                  <span class="fedit-fld-label">{t('asm.mate.ref.' + r.key)}</span>
                  <select value={draft.refs[r.key] ?? ''} aria-label={t('asm.mate.ref.' + r.key)} onChange={(e) => {
                    const v = (e.target as HTMLSelectElement).value;
                    setDraft((d) => { const refs = { ...d.refs }; if (v) refs[r.key] = v; else delete refs[r.key]; return { ...d, refs }; });
                    setMsg(null);
                  }}>
                    <option value="">{t('asm.mate.chooseConnector')}</option>
                    {connOptions.map((c) => <option key={c.key} value={c.key}>{c.componentName ? `${c.componentName}: ${c.name}` : `${t('asm.mate.root')}: ${c.name}`}</option>)}
                  </select>
                </label>
              ) : (
                <div class={'fedit-fld asm-ref' + (picking === r.key ? ' picking' : '')} key={r.key} data-ref={r.key}>
                  <span class="fedit-fld-label">{optional(refLabel(r), r.optional)}</span>
                  <span class="fedit-ref">
                    <button type="button" class={'fedit-pick' + (picking === r.key ? ' on' : '')} aria-pressed={picking === r.key} onClick={() => { setPicking(picking === r.key ? null : r.key); host.select([]); }}>{picking === r.key ? t('asm.mate.picking') : t('asm.mate.pick')}</button>
                    <span class={'asm-ref-v' + (draft.refs[r.key] ? '' : ' empty')} title={draft.refs[r.key]}>{draft.refs[r.key] ? refText(draft.refs[r.key]!) : t('asm.mate.unpicked')}</span>
                    {r.optional && draft.refs[r.key] ? <button type="button" class="row-act on" title={t('asm.mate.clear')} aria-label={t('asm.mate.clear') + ' ' + t('asm.mate.ref.' + r.key)} onClick={() => setDraft((d) => { const refs = { ...d.refs }; delete refs[r.key]; return { ...d, refs }; })}><Icon name="close" size={14} /></button> : null}
                  </span>
                </div>
              )
            ))}
            {isConnectorMateKind(draft.kind) && noConn ? <Warn id="no-connectors">{t('asm.mate.noConnectors')}</Warn> : null}
          </EditorSection>
          {hasValues ? (
            <EditorSection id="asm.mate.values" title={t('asm.mate.sec.values')}>
              {kdef?.choice ? (
                <SelectField name={kdef.choice.key} label={t('asm.mate.choice.' + kdef.choice.key)} value={draft.choice}
                  options={kdef.choice.values.map((v): [string, string] => [v, t('asm.mate.choice.' + kdef.choice!.key + '.' + v)])} onChange={(v) => setDraft((d) => ({ ...d, choice: v }))} />
              ) : null}
              {shownParams.map((q) => {
                const label = t(q.drive ? 'asm.mate.param.drive' : 'asm.mate.param.' + q.key);
                return (
                  <div key={q.key}>
                    <Num label={label} shown={optional(label, q.optional)} unit={unitOf(q)} optional={q.optional} expr value={draft.params[q.key]} title={t(q.drive ? 'asm.mate.ptip.drive' : 'asm.mate.ptip.' + q.key)} onValue={(x) => setParam(q.key, x)} />
                    {q.drive ? (
                      <div class="asm-slider wide" title={t('asm.mate.testDriveTip')}>
                        <input type="range" min={draft.kind === 'screw' ? -1080 : -360} max={draft.kind === 'screw' ? 1080 : 360} step="1" value={typeof draft.params[q.key] === 'number' && Number.isFinite(draft.params[q.key]) ? draft.params[q.key] : 0} aria-label={t('asm.mate.testDrive')}
                          onInput={(e) => { setDriving(true); setParam(q.key, parseFloat((e.target as HTMLInputElement).value)); }} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
              {vecKeys.map((vecKey) => {
                const label = vecKey === 'offset' ? t('asm.mate.param.offset') : t('asm.mate.param.dir');
                return (kdef?.params ?? []).filter((q) => q.vec?.key === vecKey).map((q) => {
                  const l = `${label} ${'XYZ'[q.vec!.i]}`;
                  return <Num key={q.key} label={l} shown={optional(l, true)} unit={vecKey === 'offset' ? 'mm' : undefined} optional value={draft.params[q.key]} title={vecKey === 'offset' ? t('asm.mate.ptip.offset') : t('asm.mate.ptip.dir')} onValue={(x) => setParam(q.key, x)} />;
                });
              })}
              {kdef?.flip ? <CheckField name="flip" label={kdef.flipLabel ? t('asm.mate.flip.' + kdef.id) : t('asm.mate.flip')} why={kdef.flipLabel ? t('asm.mate.fliptip.' + kdef.id) : undefined} value={draft.flip} onChange={(v) => setDraft((d) => ({ ...d, flip: v }))} /> : null}
            </EditorSection>
          ) : null}
          <EditorSection id="asm.mate.more" title={t('asm.mate.name')} defaultClosed summary={draft.name || undefined}>
            <FieldRow label={t('asm.mate.name')}><input {...textAttrs} type="text" aria-label={t('asm.mate.name')} value={draft.name} onInput={(e) => setDraft((d) => ({ ...d, name: (e.target as HTMLInputElement).value }))} /></FieldRow>
          </EditorSection>
          {problem && !msg ? <div class="fedit-sec"><Note id="problem">{t(problem)}</Note></div> : null}
          {msg ? <div class="fedit-sec"><Warn id="msg">{msg}</Warn></div> : null}
        </PanelCard>
        </div>
      ) : <ButtonRow><Button kind="primary" icon="mate" act="new-mate" onClick={() => open('new', newDraft())}>{t('asm.mate.new')}</Button></ButtonRow>}
      {mates.length === 0 && liftedMates.length === 0 && !editing ? <Note>{t('asm.mate.empty')}</Note> : null}
      {mates.map((m) => {
        const kind = String(m.kind ?? 'coincident');
        const comps = mateComponents(doc, m).map((c) => doc.features.find((f) => f.id === c)?.name ?? c);
        const err = host.errors.get(m.id);
        const fe = host.featureErrors?.get(m.id);
        const rb = fe && REJECT_CODES.has(fe.code);
        const icon = mateKind(kind)?.icon ?? '?';
        return (
          <div key={m.id} class={'asm-row' + (err ? ' err' : '') + (m.suppressed ? ' suppressed' : '') + (selMate === m.id ? ' sel' : '')} onClick={() => selectMate(m.id)} title={rb ? rolledBack(doc, m.id, fe) : undefined}>
            <span class="row-id">{m.id}</span>
            <span class="asm-kind-icon" aria-hidden="true">{icon}</span>
            <span class="row-name"><span class="asm-name">{m.name ?? kindLabel(kind)}</span><small class="asm-part">{kindLabel(kind)}{comps.length >= 2 ? ` \u00B7 ${t('asm.mate.between', { a: comps[0], b: comps[1] })}` : ''}{err ? ` \u00B7 ${t('asm.mate.failed', { code: err })}` : ''}{rb ? ` \u00B7 ${t('asm.rb.tag')}` : ''}</small></span>
            <span class="asm-acts" onClick={(e) => e.stopPropagation()}>
              <button type="button" class="row-act on" title={t('asm.mate.edit')} aria-label={t('asm.mate.edit')} disabled={editing !== null} onClick={() => open(m.id, draftOf(m as Record<string, unknown>))}><Icon name="edit" size={15} /></button>
              <button type="button" class="row-act on del" title={t('asm.mate.delete')} aria-label={t('asm.mate.delete')} onClick={() => { if (editing === m.id) close(); void host.edit([{ op: 'remove', id: m.id }]); }}><Icon name="trash" size={15} /></button>
            </span>
          </div>
        );
      })}
      {liftedMates.map((m) => {
        const kind = String(m.kind ?? 'coincident');
        const icon = mateKind(kind)?.icon ?? '?';
        return (
          <div key={m.id} class="asm-row lifted-mate" data-testid={`lifted-mate-${m.id}`}>
            <span class="row-id">{m.id}</span>
            <span class="asm-kind-icon" aria-hidden="true">{icon}</span>
            <span class="row-name"><span class="asm-name">{m.name ?? kindLabel(kind)}</span><small class="asm-part">{`${kindLabel(kind)} \u00B7 ${t('asm.subasm.flexible')}`}</small></span>
          </div>
        );
      })}
    </div>
  );
}

// ---- interference -----------------------------------------------------------------------------------------------------

function InterferenceSection({ host }: { host: AsmHost }): JSX.Element {
  const i = host.interference, r = i.data;
  const clashes = r ? r.pairs.filter((q) => !q.intended) : [], meant = r ? r.pairs.filter((q) => q.intended) : [];
  const show = (a: string, b: string) => { const names = [...new Set([...host.bodyFaces(a), ...host.bodyFaces(b)])]; host.select(names); host.frame(names); };
  return (
    <div class="asm-sec fedit">
      <EditorSection id="asm.int" title={t('asm.int.title')} help={t('asm.int.help')}>
        <ButtonRow><Button kind="primary" act="check" icon="asm-interference" disabled={i.busy} onClick={i.run}>{i.busy ? t('asm.int.running') : t('asm.int.run')}</Button></ButtonRow>
        {i.stale && r ? <Warn id="stale">{t('asm.int.stale')}</Warn> : null}
        {!r ? <Note>{t('asm.int.none')}</Note> : null}
        {r && r.bodies < 2 ? <Note>{t('asm.int.single')}</Note> : null}
        {r && r.bodies >= 2 && clashes.length === 0 ? <div class="asm-ok" role="status">{t('asm.int.clean', { n: r.bodies })}</div> : null}
        {clashes.length ? <Warn id="count">{t('asm.int.count', { n: clashes.length })}</Warn> : null}
        {[...clashes, ...meant].map((q, k) => (
          <div key={k} class="asm-bar" data-intended={q.intended ? '' : undefined}>
            <button type="button" class="asm-pair" onClick={() => show(q.a, q.b)}>
              <span>{t('asm.int.pair', { a: nameOfFace(host, q.a), b: nameOfFace(host, q.b) })}</span>
              <span class="val">{q.error ? t('asm.int.failed', { code: q.error }) : t(q.intended ? 'asm.int.intended' : 'asm.int.volume', { v: fmt(Math.abs(q.volume ?? 0), 4) })}</span>
            </button>
            {!q.error && i.setIntended ? <Button kind="ghost" onClick={() => i.setIntended!(q.a, q.b, q.intended ? null : q.volume ?? 0)}>{t(q.intended ? 'inspect.interference.unmark' : 'inspect.interference.mark')}</Button> : null}
          </div>
        ))}
      </EditorSection>
    </div>
  );
}

// ---- bill of materials ------------------------------------------------------------------------------------------------

function BomSection({ host }: { host: AsmHost }): JSX.Element {
  const doc = host.doc!;
  const [vols, setVols] = useState<Map<string, number | null>>(new Map());
  const [busy, setBusy] = useState(false);
  const parts = useMemo(() => {
    const m = new Map<string, unknown>();
    for (const f of doc.features) if (f.type === 'insertPart' && f.part && f.suppressed !== true) m.set(JSON.stringify(f.part), f.part);
    return m;
  }, [doc]);
  useEffect(() => {
    let live = true;
    const todo = [...parts].filter(([k]) => !vols.has(k));
    if (!todo.length) return;
    setBusy(true);
    void (async () => {
      const next = new Map(vols);
      for (const [k, part] of todo) { next.set(k, await host.partVolume(part).catch(() => null)); if (!live) return; }
      setVols(next); setBusy(false);
    })();
    return () => { live = false; };
  }, [parts]);
  const items = bomItems(doc, (part) => vols.get(JSON.stringify(part)) ?? null);
  const total = bomTotal(items);
  const partial = partialNames(doc, host.components);
  const save = async () => {
    const csv = bomCsv(items, [t('asm.bom.no'), t('asm.bom.part'), t('asm.bom.qty'), t('asm.bom.material'), `${t('asm.bom.massEach')} (g)`, `${t('asm.bom.massTotal')} (g)`], t('asm.bom.total'));
    await host.saveFile(t('asm.bom.file'), csv, 'text/csv');
    host.notify(t('asm.bom.saved', { name: t('asm.bom.file') }));
  };
  const head = () => [t('asm.bom.no'), t('asm.bom.part'), t('asm.bom.qty'), t('asm.bom.material'), `${t('asm.bom.massEach')} (g)`, `${t('asm.bom.massTotal')} (g)`];
  const copyText = async () => {
    try { await navigator.clipboard.writeText(bomText(items, head(), t('asm.bom.total'))); host.notify(t('asm.bom.copied')); } catch { host.notify(t('asm.bom.copyFailed')); }
  };
  const saveText = async () => {
    await host.saveFile(t('asm.bom.fileText'), bomText(items, head(), t('asm.bom.total')), 'text/plain');
    host.notify(t('asm.bom.saved', { name: t('asm.bom.fileText') }));
  };
  const selectItem = (comps: string[]) => { const ins = insertIds(doc); host.select(host.faceNames().filter((n) => { const c = componentOfName(n, ins); return !!c && comps.includes(c); })); };
  return (
    <div class="asm-sec fedit">
      <EditorSection id="asm.bom" title={t('asm.bom.title')} summary={items.length ? t('asm.bom.summary', { n: items.length }) : undefined}>
        {items.length === 0 ? <Note>{t('asm.bom.empty')}</Note> : (
          <table class="asm-bom">
            <thead><tr><th class="no">{t('asm.bom.no')}</th><th>{t('asm.bom.part')}</th><th class="num">{t('asm.bom.qty')}</th><th class="num">{t('asm.bom.massEach')}</th><th class="num">{t('asm.bom.massTotal')}</th></tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.no} class="asm-bom-row" tabIndex={0} onClick={() => selectItem(it.components)} onKeyDown={(e) => { if (e.key === 'Enter') selectItem(it.components); }}>
                  <td class="no">{it.no}</td><td class="part" title={it.part}>{it.part}</td><td class="num">{it.qty}</td><td class="num">{it.massEach === null ? '–' : massText(it.massEach)}</td><td class="num">{it.massTotal === null ? '–' : massText(it.massTotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td></td><td>{t('asm.bom.total')}</td><td class="num">{items.reduce((s, i) => s + i.qty, 0)}</td><td></td><td class="num">{total === null ? '–' : massText(total)}</td></tr></tfoot>
          </table>
        )}
        {busy ? <Note>{t('asm.bom.measuring')}</Note> : null}
        {items.some((i) => i.massEach === null && densityOf(i.material) === null) && !busy && items.length ? <Note>{t('asm.bom.noMass')}</Note> : null}
        {partial.length ? <div class="asm-note warn fedit-warn" role="status">{t('asm.bom.partial', { names: partial.join(', ') })}</div> : null}
      </EditorSection>
      <EditorSection id="asm.bom.export" title={t('asm.bom.export')}>
        <ButtonRow>
          <Button act="csv" icon="export-dxf-views" disabled={!items.length} onClick={() => void save()}>{t('asm.bom.csv')}</Button>
          <Button act="copy" disabled={!items.length} onClick={() => void copyText()}>{t('asm.bom.copyText')}</Button>
          <Button act="text" disabled={!items.length} onClick={() => void saveText()}>{t('asm.bom.saveText')}</Button>
        </ButtonRow>
      </EditorSection>
    </div>
  );
}

// ---- exploded view -----------------------------------------------------------------------------------------------------

function ExplodeSection({ host }: { host: AsmHost }): JSX.Element {
  const e = host.explode;
  const rows = componentRows(host.doc, host.dof).filter((r) => !r.suppressed);
  const [comp, setComp] = useState<string>(rows[0]?.id ?? '');
  const [axis, setAxis] = useState<0 | 1 | 2>(2);
  const cur = e.manual[comp] ?? [0, 0, 0];
  const setOffset = (v: number) => { const m: V3 = [...cur] as V3; m[axis] = Number.isFinite(v) ? v : 0; host.setExplode({ manual: { ...e.manual, [comp]: m } }); };
  return (
    <div class="asm-sec fedit">
      <EditorSection id="asm.exp" title={t('asm.exp.title')} help={t('asm.exp.note')}>
        <FieldRow label={t('asm.exp.spread')}>
          <span class="asm-slider">
            <input type="range" min="0" max="3" step="0.02" value={e.spread} aria-label={t('asm.exp.spread')} onInput={(ev) => host.setExplode({ spread: parseFloat((ev.target as HTMLInputElement).value) })} />
            <span class="asm-slider-v">{`${fmt(e.spread, 3)}\u00D7`}</span>
          </span>
        </FieldRow>
        <SelectField name="dir" label={t('asm.exp.dir')} value={e.dir} options={(['auto', 'x', 'y', 'z'] as const).map((d): [string, string] => [d, t('asm.exp.' + d)])} onChange={(v) => host.setExplode({ dir: v as ExplodeDir })} />
        <ButtonRow end><Button kind="ghost" act="reset" onClick={() => host.setExplode({ spread: 0, dir: 'auto', manual: {} })}>{t('asm.exp.reset')}</Button></ButtonRow>
      </EditorSection>
      <EditorSection id="asm.exp.move" title={t('asm.exp.drag')}>
        {rows.length ? (
          <>
            <SelectField name="comp" label={t('asm.exp.comp')} value={comp} options={rows.map((r): [string, string] => [r.id, r.name])} onChange={setComp} />
            <SegField name="axis" label={t('asm.exp.axis')} value={String(axis) as '0' | '1' | '2'} choices={['0', '1', '2'] as const} text={(c) => 'XYZ'[+c]} onChange={(c) => setAxis(+c as 0 | 1 | 2)} />
            <Num label={t('asm.exp.offset')} unit="mm" value={cur[axis]} onValue={(x) => setOffset(x as number)} />
            <div class="asm-slider wide">
              <input type="range" min={Math.min(-150, cur[axis])} max={Math.max(150, cur[axis])} step="1" value={cur[axis]} aria-label={t('asm.exp.offsetSlider')} onInput={(ev) => setOffset(parseFloat((ev.target as HTMLInputElement).value))} />
            </div>
          </>
        ) : <Note>{t('asm.bom.empty')}</Note>}
      </EditorSection>
    </div>
  );
}
