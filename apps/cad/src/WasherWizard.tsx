// The Washer wizard: one panel over the washer() helper of the Script tab. Flat or spring, a size from the standard tables (filterable) or your own numbers, where the
// first face centre sits and which way the thickness extends. Every change goes to onDraft with the whole record (the app previews it live in the viewport, debounced
// by the controller); Add washer commits the features as one tree folder, Escape / the cross cancels. Rules: washer.ts, sizes: washerSizes.ts.
// "Washer on this hole": the app reads the picked hole (washerHole.ts) and hands the result in as `picked`; the wizard then takes the standard size whose clearance
// hole the hole contains and places the washer coaxial on the face the hole opens on. The size, the end of a through hole and the offset stay editable.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint } from '@kit/ui';
import { t } from './i18n';
import { SizePicker, type SizeMode } from './SizePicker';
import { holePlacement, washerIssue, washerOnHole, WASHER_AXES, WASHER_KINDS, type WasherParams } from './washer';
import { findWasherSize, WASHER_SIZES, washerLabel, washerSizesOf, type HoleSize } from './washerSizes';
import type { HoleResult } from './washerHole';
import { WizardCard, WizMode, WizSection, WizNum, WizSeg, WizNote, WizIssue, WizPlacement } from './wizards/WizardKit';

export interface WasherWizardProps {
  params: WasherParams;
  onDraft(next: WasherParams): void;
  onApply(next: WasherParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
  /** A hole the user just picked on the part (read by washerHole.ts); `id` changes with every pick so the same hole can be picked again. */
  picked?: { id: number; result: HoleResult } | null;
  /** Ask the app to wait for a click on a hole (face pick mode). */
  onPickHole?(): void;
}

export function WasherWizard(p: WasherWizardProps): JSX.Element {
  const [draft, setDraft] = useState<WasherParams>(p.params);
  const [mode, setMode] = useState<SizeMode>(findWasherSize(p.params.kind, p.params.inner, p.params.outer, p.params.thickness) ? 'standard' : 'custom');
  useEffect(() => { p.onDraft(draft); }, []);
  /** how the size was read off the hole, and why a pick was refused */
  const [read, setRead] = useState<{ size: HoleSize | null } | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const hole = draft.hole ?? null;
  const issue = washerIssue(draft);
  const change = (patch: Partial<WasherParams>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!washerIssue(next)) p.onDraft(next);
  };
  /** editing a size number leaves the standard list */
  const edit = (patch: Partial<WasherParams>): void => { setMode('custom'); setRead(null); change(patch); };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  useEffect(() => {
    const pk = p.picked;
    if (!pk) return;
    if (!pk.result.ok) { setRefusal(pk.result.reason); return; }
    setRefusal(null);
    const on = washerOnHole(draft, pk.result.hole, draft.offset ?? 0);
    setRead({ size: on.size });
    setMode(on.size ? 'standard' : 'custom');
    change(on.params);
  }, [p.picked?.id]);
  /** editing the placement by hand leaves the hole */
  const free = (patch: Partial<WasherParams>): void => { setRead(null); change({ ...patch, hole: null }); };
  const withOffset = (offset: number): void => { if (hole) change({ offset, ...holePlacement(hole, offset) }); };
  const otherSeat = (): void => {
    if (!hole || hole.seats.length < 2) return;
    const next = { ...hole, seat: (hole.seat + 1) % hole.seats.length };
    change({ hole: next, ...holePlacement(next, draft.offset ?? 0) });
  };
  const sizes = washerSizesOf(draft.kind);
  const rows = sizes.map((w) => ({ id: w.id, label: washerLabel(w) }));
  const current = findWasherSize(draft.kind, draft.inner, draft.outer, draft.thickness);
  const pick = (id: string): void => {
    const w = WASHER_SIZES.find((x) => x.id === id);
    if (w) { setMode('standard'); setRead(null); change({ inner: w.inner, outer: w.outer, thickness: w.thickness, gap: w.thickness }); }
  };
  const setKind = (kind: WasherParams['kind']): void => {
    if (kind === draft.kind) return;
    // in the standard list keep the same nominal size where the other kind has it, else the M8 row
    const was = current?.size ?? 'M8';
    const w = washerSizesOf(kind).find((x) => x.size === was) ?? washerSizesOf(kind).find((x) => x.size === 'M8') ?? washerSizesOf(kind)[0];
    if (hole && mode === 'standard') { const on = washerOnHole({ ...draft, kind }, hole, draft.offset ?? 0); setRead({ size: on.size }); change(on.params); }
    else if (mode === 'standard' && w) change({ kind, inner: w.inner, outer: w.outer, thickness: w.thickness, gap: w.thickness });
    else change({ kind });
  };
  const holeText = hole ? (hole.counterbore ? t('washer.hole.cboreShort') : hole.blind ? t('washer.hole.blindShort') : '') : '';
  return (
    <WizardCard name="washer" icon="add-washer" title={t('washer.title')} help="wizard:washer" applyLabel={t('washer.apply')} blocked={issue ? t('washer.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizMode>
        <WizSeg name="kind" label={t('washer.kind')} value={draft.kind} options={WASHER_KINDS.map((k) => [k, t('washer.kind.' + k)] as const)} onChange={(v) => setKind(v as WasherParams['kind'])} />
      </WizMode>
      {p.onPickHole ? (
        <WizSection id="washer.hole" title={t('washer.hole.section')} summary={hole ? t('washer.hole.read', { d: +hole.diameter.toFixed(3), face: hole.seats[hole.seat]?.face ?? '' }) : t('washer.hole.noneShort')} help={t('washer.hole.pickTip')}>
          <div class="washer-hole" data-testid="washer-hole">
            <div class="fedit-fld ref">
              <span class="fedit-fld-label">{t('washer.hole.label')}</span>
              <span class="fedit-ref">
                <span class="wiz-ref-text">{hole ? t('washer.hole.read', { d: +hole.diameter.toFixed(3), face: hole.seats[hole.seat]?.face ?? '' }) : t('washer.hole.noneShort')}</span>
                <button type="button" class="fedit-pick" data-testid="washer-pick-hole" title={t('washer.hole.pickTip')} onClick={p.onPickHole}>{t('ui.editor.pick', undefined, 'Pick')}</button>
              </span>
            </div>
            {refusal ? <div class="thread-fit bad" role="alert" data-testid="washer-hole-refused" data-reason={refusal}>{t('washer.hole.refused.' + refusal)}</div> : null}
            {hole ? (
              <div class="thread-hint wiz-note" data-testid="washer-hole-read">
                {read?.size ? <div data-testid="washer-hole-size" data-fit={read.size.fit}>{read.size.fit === 'contains'
                  ? t('washer.hole.matched', { size: read.size.size.size, standard: read.size.size.standard, clearance: read.size.clearance })
                  : t('washer.hole.nearest', { size: read.size.size.size, standard: read.size.size.standard, clearance: read.size.clearance })}</div> : null}
                {holeText ? <div data-testid={hole.counterbore ? 'washer-hole-cbore' : undefined}>{holeText}</div> : null}
              </div>
            ) : <WizNote>{t('washer.hole.none')}</WizNote>}
            {hole && hole.seats.length > 1 ? <button type="button" class="btn" data-testid="washer-hole-other" onClick={otherSeat}>{t('washer.hole.other')}</button> : null}
          </div>
        </WizSection>
      ) : null}
      <WizSection id="washer.size" title={t('washer.section.size')} summary={current ? washerLabel(current) : `${draft.inner} / ${draft.outer} x ${draft.thickness} mm`} help={draft.kind === 'spring' ? t('washer.noLift') : undefined}>
        <SizePicker rows={rows} mode={mode} onMode={setMode} selectedId={current?.id ?? null} onPick={pick} testId="washer-size"
          standardLabel={t('washer.standard')} customLabel={t('washer.custom')} filterPlaceholder={t('washer.filter')} emptyText={t('washer.noMatch')} />
        <WizNum name="inner" label={t('washer.inner')} unit="mm" min={0.1} value={draft.inner} tip={t('washer.innerTip')} onChange={(v) => edit({ inner: v })} />
        <WizNum name="outer" label={t('washer.outer')} unit="mm" min={0.1} value={draft.outer} onChange={(v) => edit({ outer: v })} />
        <WizNum name="thickness" label={t('washer.thickness')} unit="mm" min={0.05} value={draft.thickness} onChange={(v) => edit({ thickness: v })} />
        {draft.kind === 'spring' ? (
          <>
            <WizNum name="gap" label={t('washer.gap')} unit="mm" min={0.05} value={draft.gap} tip={t('washer.gapTip')} onChange={(v) => change({ gap: v })} />
            <WizNote testid="washer-flat-note" tip={t('washer.noLift')}>{t('washer.noLiftShort')}</WizNote>
          </>
        ) : null}
      </WizSection>
      <WizPlacement id="washer" title={t('washer.position')} tip={t('washer.positionTip')} origin={draft.origin} onOrigin={(o) => free({ origin: o })}
        axis={{ label: t('washer.axis'), value: draft.axis, values: WASHER_AXES, text: (v) => t('washer.axis.' + v), onChange: (v) => free({ axis: v }) }}>
        {hole ? <WizNum name="offset" label={t('washer.offset')} unit="mm" value={draft.offset ?? 0} tip={t('washer.offsetTip')} onChange={withOffset} /> : null}
      </WizPlacement>
      {issue ? <WizIssue code={issue.code}>{issue.code === 'kernel' ? issue.message : t('washer.issue.' + issue.code, issue.params, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="washer-hint" />
    </WizardCard>
  );
}
