// The fastener wizards: Nut, Standoff and Heat-set insert, three panels over the nut(), standoff() and heatSetInsert() helpers of the Script tab. Every change goes to onDraft with
// the whole record (the app previews it live in the viewport, debounced by the controller); the Add button commits the features as one tree folder, Escape / the cross cancels.
// Rules: fasteners.ts.
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { PanelHint } from '@kit/ui';
import { t } from './i18n';
import {
  CLEARANCE_LIMIT, FASTENER_AXES, FASTENER_THREADS, INSERT_SIZE_NAMES, NUT_TYPES, STANDOFF_ENDS, STANDOFF_KINDS, STANDOFF_SIZE_NAMES, insertDefaults, insertIssue, insertSummary, nutIssue,
  nutSizeNames, nutSummary, standoffDefaults, standoffIssue, standoffSummary,
  type FastenerIssue, type InsertParams, type NutParams, type StandoffParams,
} from './fasteners';
import { BOLT_TYPES, type BoltType } from './fasten';
import { WizardCard, WizSection, WizNum, WizSelect, WizSeg, WizCheck, WizNote, WizFacts, WizIssue, WizPlacement } from './wizards/WizardKit';

interface WizardProps<P> {
  params: P;
  onDraft(next: P): void;
  onApply(next: P): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

/** A dropdown over { value, text } options (the kit's WizSelect). */
function Pick(p: { name: string; label: string; value: string; options: Array<{ value: string; text: string }>; onChange(v: string): void; hintText?: string }): JSX.Element {
  return <WizSelect name={p.name} label={p.label} value={p.value} tip={p.hintText} options={p.options.map((o) => [o.value, o.text] as const)} onChange={p.onChange} />;
}
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The draft, the live check, and the key handling every wizard shares. */
function useWizard<P>(p: WizardProps<P>, check: (v: P) => FastenerIssue | null): { draft: P; issue: FastenerIssue | null; change(patch: Partial<P>): void; apply(): void } {
  const [draft, setDraft] = useState<P>(p.params);
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = check(draft);
  const change = (patch: Partial<P>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!check(next)) p.onDraft(next);
  };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  return { draft, issue, change, apply };
}

/** The panel frame: the kit's card (title, tick, cross), the fields, the issue and preview hint. */
function Frame(p: { id: 'nut' | 'standoff' | 'insert'; icon: string; title: string; apply: string; issue: FastenerIssue | null; issueText: string; hint?: string | null; onCancel(): void; onApply(): void; children: ComponentChildren }): JSX.Element {
  return (
    <WizardCard name={p.id} icon={p.icon} title={p.title} help={`wizard:${p.id}`} applyLabel={p.apply} blocked={p.issue ? t('fastener.blockedTip') : null} cls="fastener-wizard" onApply={p.onApply} onCancel={p.onCancel}>
      {p.children}
      {p.issue ? <WizIssue code={p.issue.code}>{p.issueText}</WizIssue> : null}
      <PanelHint hint={p.hint} testid={`${p.id}-hint`} />
    </WizardCard>
  );
}

/** The dimensions are catalogue values: a badge and a short line, the full sentence as its tooltip. */
function Unverified(p: { id: string; tip: string }): JSX.Element {
  return <WizNote testid={`${p.id}-unverified`} tip={p.tip}><span class="mat-badge">{t('fastener.unverified')}</span> {t('fastener.unverifiedShort')}</WizNote>;
}

/** The thread choice, the print clearance of a modelled one, and the note that it is slow. */
function ThreadFields(p: { thread: string; clearance: number; onThread(v: (typeof FASTENER_THREADS)[number]): void; onClearance(v: number): void }): JSX.Element {
  return (
    <>
      <Pick name="thread" label={t('fastener.thread')} value={p.thread} hintText={t('fastener.thread.tip')} options={FASTENER_THREADS.map((v) => ({ value: v, text: t('fastener.thread.' + v) }))} onChange={(v) => p.onThread(v as (typeof FASTENER_THREADS)[number])} />
      {p.thread === 'modeled' ? <WizNum name="clearance" label={t('fastener.clearance')} unit="mm" min={-CLEARANCE_LIMIT} max={CLEARANCE_LIMIT} value={p.clearance} tip={t('fastener.clearance.tip')} onChange={p.onClearance} /> : null}
      {p.thread === 'modeled' ? <WizNote testid="fastener-modeled-note" tip={t('fastener.modeledNote')}>{t('fastener.modeledShort')}</WizNote> : null}
    </>
  );
}

/** Where the first face sits and which way the part extends. */
function PlaceFields(p: { id: string; origin: [number, number, number]; axis: (typeof FASTENER_AXES)[number]; axisLabel: string; positionTip?: string; onOrigin(v: [number, number, number]): void; onAxis(v: (typeof FASTENER_AXES)[number]): void }): JSX.Element {
  return <WizPlacement id={p.id} title={t('fastener.position')} tip={p.positionTip ?? t('fastener.positionTip')} origin={p.origin} onOrigin={p.onOrigin}
    axis={{ label: p.axisLabel, value: p.axis, values: FASTENER_AXES, text: (v) => t('fastener.axis.' + v), onChange: p.onAxis }} />;
}

export type NutWizardProps = WizardProps<NutParams>;
export function NutWizard(p: NutWizardProps): JSX.Element {
  const w = useWizard(p, nutIssue);
  const { draft, change } = w;
  const s = w.issue ? null : nutSummary(draft);
  // a size the new type has no row for (style 2 below M5) falls to the smallest size of that type
  const setType = (type: NutParams['type']): void => change({ type, size: nutSizeNames(type).includes(draft.size) ? draft.size : nutSizeNames(type)[0] });
  return (
    <Frame id="nut" icon="add-nut" title={t('nut.title')} apply={t('nut.apply')} issue={w.issue} issueText={w.issue ? (w.issue.code === 'kernel' ? w.issue.message : t('nut.issue.' + w.issue.code, w.issue.params, w.issue.message)) : ''} hint={p.hint} onCancel={p.onCancel} onApply={w.apply}>
      <WizSection id="nut.size" title={t('fastener.section.nut')} summary={`${draft.size} · ${t('nut.type.' + draft.type)}`} help={t('fastener.thread.tip')}>
        <Pick name="type" label={t('nut.type')} value={draft.type} options={NUT_TYPES.map((v) => ({ value: v, text: t('nut.type.' + v) }))} onChange={(v) => setType(v as NutParams['type'])} />
        <Pick name="size" label={t('fastener.size')} value={draft.size} options={nutSizeNames(draft.type).map((n) => ({ value: n, text: n }))} onChange={(v) => change({ size: v })} />
        <ThreadFields thread={draft.thread} clearance={draft.clearance} onThread={(thread) => change({ thread })} onClearance={(clearance) => change({ clearance })} />
        <WizCheck name="chamfer" label={t('nut.chamfer')} tip={t('nut.chamferTip')} value={draft.chamfer} onChange={(chamfer) => change({ chamfer })} />
        {s ? <WizFacts testid="nut-summary" rows={[[t('nut.fact.standard'), s.standard], [t('nut.fact.flats'), `${r2(s.s)} mm`], [t('nut.fact.corners'), `${r2(s.e)} mm`], [t('nut.fact.thick'), `${r2(s.m)} mm`], [t('nut.fact.bore'), `${r2(s.bore)} mm`]]} /> : null}
        <Unverified id="nut" tip={t('nut.unverified') + (s?.unverified ? ' ' + t('nut.unverifiedRow') : '')} />
      </WizSection>
      <PlaceFields id="nut" origin={draft.origin} axis={draft.axis} axisLabel={t('nut.axis')} onOrigin={(origin) => change({ origin })} onAxis={(axis) => change({ axis })} />
    </Frame>
  );
}

export type StandoffWizardProps = WizardProps<StandoffParams>;
export function StandoffWizard(p: StandoffWizardProps): JSX.Element {
  const w = useWizard(p, standoffIssue);
  const { draft, change } = w;
  const s = w.issue ? null : standoffSummary(draft);
  return (
    <Frame id="standoff" icon="add-standoff" title={t('standoff.title')} apply={t('standoff.apply')} issue={w.issue} issueText={w.issue ? (w.issue.code === 'kernel' ? w.issue.message : t('standoff.issue.' + w.issue.code, w.issue.params, w.issue.message)) : ''} hint={p.hint} onCancel={p.onCancel} onApply={w.apply}>
      <WizSection id="standoff.size" title={t('fastener.section.standoff')} summary={`${draft.size} x ${draft.length} · ${t('standoff.kind.' + draft.kind)}`} help={t('fastener.thread.tip')}>
      <Pick name="size" label={t('fastener.size')} value={draft.size} options={STANDOFF_SIZE_NAMES.map((n) => ({ value: n, text: n }))} onChange={(size) => change({ size, ...standoffDefaults(size, draft.kind) })} />
      <WizSeg name="kind" label={t('standoff.kind')} value={draft.kind} options={STANDOFF_KINDS.map((v) => [v, t('standoff.kind.' + v)] as const)} onChange={(kind) => change({ kind: kind as StandoffParams['kind'], outer: standoffDefaults(draft.size, kind as StandoffParams['kind']).outer })} />
      <WizSeg name="ends" label={t('standoff.ends')} value={draft.ends} options={STANDOFF_ENDS.map((v) => [v, t('standoff.ends.' + v)] as const)} onChange={(ends) => change({ ends: ends as StandoffParams['ends'] })} />
      <WizNum name="length" label={t('standoff.length')} unit="mm" min={0.1} value={draft.length} tip={t('standoff.lengthTip')} onChange={(length) => change({ length })} />
      <WizNum name="outer" label={draft.kind === 'round' ? t('standoff.outerRound') : t('standoff.outerHex')} unit="mm" min={0.1} value={draft.outer} onChange={(outer) => change({ outer })} />
      <WizNum name="threadLength" label={t('standoff.threadLength')} unit="mm" min={0.1} value={draft.threadLength} tip={t('standoff.threadLengthTip')} onChange={(threadLength) => change({ threadLength })} />
      <ThreadFields thread={draft.thread} clearance={draft.clearance} onThread={(thread) => change({ thread })} onClearance={(clearance) => change({ clearance })} />
      {s ? <WizFacts testid="standoff-summary" rows={[[t('standoff.fact.total'), `${r2(s.total)} mm`], [t('nut.fact.bore'), `${r2(s.bore)} mm`], [t('standoff.fact.volume'), `${Math.round(s.volume)} mm³`]]} /> : null}
      <Unverified id="standoff" tip={t('standoff.unverified')} />
      </WizSection>
      <PlaceFields id="standoff" origin={draft.origin} axis={draft.axis} axisLabel={t('standoff.axis')} onOrigin={(origin) => change({ origin })} onAxis={(axis) => change({ axis })} />
    </Frame>
  );
}

export interface InsertWizardProps extends WizardProps<InsertParams> {
  /** The names of the document's bodies, for the "cut it into" list. */
  bodies?: string[];
  /** whether there is a solid to cut a hole into (named or not); when given it replaces the check on named bodies */
  canCut?: boolean;
}
export function InsertWizard(p: InsertWizardProps): JSX.Element {
  const w = useWizard(p, insertIssue);
  const { draft, change } = w;
  const s = w.issue ? null : insertSummary(draft);
  const bodies = p.bodies ?? [];
  // cutting the recommended hole needs a body to cut it into: with none the insert is placed and the cut fails with nothingToCut
  const noBody = p.canCut !== undefined ? !p.canCut : p.bodies !== undefined && p.bodies.length === 0;
  return (
    <Frame id="insert" icon="add-insert" title={t('insert.title')} apply={t('insert.apply')} issue={w.issue} issueText={w.issue ? (w.issue.code === 'kernel' ? w.issue.message : t('insert.issue.' + w.issue.code, w.issue.params, w.issue.message)) : ''} hint={p.hint} onCancel={p.onCancel} onApply={w.apply}>
      <WizSection id="insert.size" title={t('fastener.section.insert')} summary={`${draft.size} · ${draft.outer} x ${draft.length} mm`} help={t('fastener.thread.tip')}>
      <Pick name="size" label={t('fastener.size')} value={draft.size} options={INSERT_SIZE_NAMES.map((n) => ({ value: n, text: n }))} onChange={(size) => change({ size, ...insertDefaults(size) })} />
      <WizNum name="outer" label={t('insert.outer')} unit="mm" min={0.1} value={draft.outer} tip={t('insert.outerTip')} onChange={(outer) => change({ outer })} />
      <WizNum name="length" label={t('insert.length')} unit="mm" min={0.1} value={draft.length} onChange={(length) => change({ length })} />
      <WizNum name="holeDiameter" label={t('insert.holeDiameter')} unit="mm" min={0.1} value={draft.holeDiameter} tip={t('insert.holeDiameterTip')} onChange={(holeDiameter) => change({ holeDiameter })} />
      <WizNum name="holeDepth" label={t('insert.holeDepth')} unit="mm" min={0.1} value={draft.holeDepth} tip={t('insert.holeDepthTip')} onChange={(holeDepth) => change({ holeDepth })} />
      <WizNum name="rings" label={t('insert.rings')} min={0} max={8} value={draft.rings} tip={t('insert.ringsTip')} onChange={(rings) => change({ rings: Math.round(rings) })} />
      <ThreadFields thread={draft.thread} clearance={draft.clearance} onThread={(thread) => change({ thread })} onClearance={(clearance) => change({ clearance })} />
      {s ? <WizFacts testid="insert-summary" rows={[[t('insert.fact.press'), `${r2(s.interference)} mm`], [t('nut.fact.bore'), `${r2(s.bore)} mm`]]} /> : null}
      <Unverified id="insert" tip={t('insert.unverified')} />
      </WizSection>
      <WizSection id="insert.also" title={t('insert.section.also')} summary={[draft.hole && !noBody ? t('insert.hole') : '', draft.bolt ? t('insert.bolt') : ''].filter(Boolean).join(', ') || t('insert.section.nothing')} help={t('insert.holeNote') + ' ' + t('insert.boltNote', { size: draft.size })}>
        <WizCheck name="hole" label={t('insert.hole')} tip={t('insert.holeTip')} why={noBody ? t('insert.holeNeedsBody') : null} value={draft.hole && !noBody} onChange={(hole) => change({ hole })} />
        {draft.hole && bodies.length > 0 ? (
          <Pick name="holeIn" label={t('insert.holeIn')} value={draft.holeIn} options={[{ value: '', text: t('insert.holeIn.all') }, ...bodies.map((b) => ({ value: b, text: b }))]} onChange={(holeIn) => change({ holeIn })} />
        ) : null}
        {draft.hole ? <WizNote testid="insert-hole-note" tip={t('insert.holeNote')}>{t('insert.holeShort')}</WizNote> : null}
        <WizCheck name="bolt" label={t('insert.bolt')} tip={t('insert.boltTip')} value={!!draft.bolt} onChange={(bolt) => change({ bolt })} />
        {draft.bolt ? (
          <>
            <Pick name="boltType" label={t('fasten.type')} value={draft.boltType ?? 'cap'} options={BOLT_TYPES.map((v) => ({ value: v, text: t('fasten.type.' + v) }))} onChange={(boltType) => change({ boltType: boltType as BoltType })} />
            <WizNum name="boltClamp" label={t('insert.boltClamp')} unit="mm" min={0} value={draft.boltClamp ?? 0} tip={t('insert.boltClampTip')} onChange={(boltClamp) => change({ boltClamp })} />
            <WizNote testid="insert-bolt-note" tip={t('insert.boltNote', { size: draft.size })}>{t('insert.boltShort', { size: draft.size })}</WizNote>
          </>
        ) : null}
      </WizSection>
      <PlaceFields id="insert" origin={draft.origin} axis={draft.axis} axisLabel={t('insert.axis')} positionTip={t('insert.positionTip')} onOrigin={(origin) => change({ origin })} onAxis={(axis) => change({ axis })} />
    </Frame>
  );
}
