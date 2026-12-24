// The Bearing wizard: one panel over the bearing() helper of the Script tab. Pick a size from the ISO 15 table (search by designation: 608, 6204, MR63) or
// type bore, outer diameter and width; seal type, chamfer, balls of an open bearing, where the first face sits and which way the bearing extends. A read-out
// gives the housing seat (diameter and depth with the fit allowance) and, when the wizard was opened on a flat face, a box cuts that pocket. Every change goes
// to onDraft with the whole record (the app previews it live, debounced by the controller); Add bearing commits the features, Escape / the cross cancels.
// Rules: bearing.ts.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint, textAttrs } from '@kit/ui';
import { t } from './i18n';
import { bearingIssue, bearingNumbers, bearingSeat, BEARING_AXES, BEARING_SEALS, findBearings, SEAT_FITS, withPreset, type BearingParams } from './bearing';
import { bearingPreset } from '@kit/script';
import { WizardCard, WizSection, WizNum, WizSelect, WizCheck, WizNote, WizIssue, WizPlacement } from './wizards/WizardKit';

export interface BearingWizardProps {
  params: BearingParams;
  onDraft(next: BearingParams): void;
  onApply(next: BearingParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

const fmt = (v: number): string => String(Math.round(v * 1000) / 1000);
const sealKey = (s: string): string => (s === 'open' ? 'open' : s === '2Z' ? 'shield' : 'seal');

export function BearingWizard(p: BearingWizardProps): JSX.Element {
  const [draft, setDraft] = useState<BearingParams>(p.params);
  const [search, setSearch] = useState<string>('');   // empty: the list shows every size, the current one selected
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = bearingIssue(draft);
  const change = (patch: Partial<BearingParams>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!bearingIssue(next)) p.onDraft(next);
  };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  // typing a whole designation (608, 6204-2RS, mr63zz) picks it; anything shorter only narrows the list
  const onSearch = (q: string): void => {
    setSearch(q);
    const hit = bearingPreset(q);
    if (hit) { const next = withPreset(draft, hit.preset, hit.seal); setDraft(next); if (!bearingIssue(next)) p.onDraft(next); }
  };
  const matches = findBearings(search);
  const size = (patch: Partial<Pick<BearingParams, 'bore' | 'od' | 'width'>>): void => change({ ...patch, designation: '', flange: null, balls: null, ballDiameter: null });
  const num = bearingNumbers(draft);
  const seat = bearingSeat(draft);
  const opts = (values: readonly string[], text: (v: string) => string) => values.map((v) => [v, text(v)] as const);
  return (
    <WizardCard name="bearing" icon="add-bearing" title={t('bearing.title')} help="wizard:bearing" applyLabel={t('bearing.apply')} blocked={issue ? t('bearing.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizSection id="bearing.size" title={t('bearing.section.size')} summary={`${draft.designation || t('bearing.custom')} · ${fmt(draft.bore)} x ${fmt(draft.od)} x ${fmt(draft.width)}`} help={t('bearing.approx')}>
        <label class="fedit-fld ref" data-path="search">
          <span class="fedit-fld-label">{t('bearing.search')}</span>
          <input {...textAttrs} type="search" enterKeyHint="search" value={search} placeholder={t('bearing.searchHint')} aria-label={t('bearing.search')} title={t('bearing.searchTip')} onInput={(e) => onSearch((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label class="fedit-fld ref" data-path="preset">
          <span class="fedit-fld-label wiz-sr">{t('bearing.preset')}</span>
          <select class="wiz-list" size={6} value={draft.designation} aria-label={t('bearing.preset')} onChange={(e) => {
            const hit = bearingPreset((e.currentTarget as HTMLSelectElement).value);
            if (hit) change(withPreset(draft, hit.preset));
          }}>
            {matches.length ? matches.map((m) => <option key={m.designation} value={m.designation}>{`${m.designation}  ${fmt(m.bore)} x ${fmt(m.od)} x ${fmt(m.width)}`}</option>)
              : <option value="" disabled>{t('bearing.noMatch')}</option>}
          </select>
        </label>
        <WizNote testid="bearing-nominal">{draft.designation ? t('bearing.nominal', { name: draft.designation }) : t('bearing.custom')}</WizNote>
        <WizNum name="bore" label={t('bearing.bore')} unit="mm" min={0.1} value={draft.bore} onChange={(v) => size({ bore: v })} />
        <WizNum name="od" label={t('bearing.od')} unit="mm" min={0.2} value={draft.od} onChange={(v) => size({ od: v })} />
        <WizNum name="width" label={t('bearing.width')} unit="mm" min={0.1} value={draft.width} onChange={(v) => size({ width: v })} />
        <WizSelect name="seal" label={t('bearing.seal')} value={draft.seal} options={opts(BEARING_SEALS, (v) => t('bearing.seal.' + sealKey(v)))} onChange={(v) => change({ seal: v as BearingParams['seal'], balls: null, ballDiameter: null })} />
      </WizSection>
      <WizSection id="bearing.detail" title={t('bearing.section.detail')} summary={[`${t('bearing.chamfer')} ${fmt(draft.chamfer ?? num?.chamfer ?? 0)}`, draft.snapRing ? t('bearing.snapRing') : ''].filter(Boolean).join(', ')}>
        <WizNum name="chamfer" label={t('bearing.chamfer')} unit="mm" min={0} value={draft.chamfer ?? num?.chamfer ?? 0} tip={t('bearing.chamferTip')} onChange={(v) => change({ chamfer: v })} />
        <WizCheck name="snapRing" label={t('bearing.snapRing')} tip={t('bearing.snapRingTip')} value={draft.snapRing} onChange={(v) => change({ snapRing: v })} />
        {draft.snapRing && num?.snapRing ? <WizNote testid="bearing-snap-ring">{t('bearing.snapRingReadout', { w: fmt(num.snapRing.width), d: fmt(num.snapRing.depth), o: fmt(num.snapRing.offset) })}</WizNote> : null}
        {draft.seal === 'open' ? (
          <>
            <WizNum name="balls" label={t('bearing.balls')} min={3} integer value={draft.balls ?? num?.balls ?? 0} tip={t('bearing.ballsTip')} onChange={(v) => change({ balls: Math.round(v) })} />
            <WizNum name="ballDiameter" label={t('bearing.ballDiameter')} unit="mm" min={0.1} value={draft.ballDiameter !== null ? draft.ballDiameter : num ? Math.round(num.ballDiameter * 1000) / 1000 : 0} tip={t('bearing.ballDiameterTip')} onChange={(v) => change({ ballDiameter: v })} />
          </>
        ) : null}
        <WizNote testid="bearing-approx" tip={t('bearing.approx')}>{t('bearing.approxShort')}</WizNote>
      </WizSection>
      <WizPlacement id="bearing" title={t('bearing.position')} tip={t('bearing.positionTip')} origin={draft.origin} onOrigin={(o) => change({ origin: o })}
        axis={{ label: t('bearing.axis'), value: draft.axis, values: BEARING_AXES, text: (v) => t('bearing.axis.' + v), onChange: (v) => change({ axis: v }) }} />
      <WizSection id="bearing.seat" title={t('bearing.seat.title')} summary={`${t('bearing.fit.' + draft.seatFit)} · ⌀${fmt(seat.diameter)}`} help={t('bearing.seat.tip')}>
        <WizSelect name="seatFit" label={t('bearing.seat.fit')} value={draft.seatFit} options={opts(SEAT_FITS, (v) => t('bearing.fit.' + v))} onChange={(v) => change({ seatFit: v as BearingParams['seatFit'] })} />
        <WizNote testid="bearing-seat" tip={t('bearing.seat.tip')}>{t('bearing.seat.readout', { d: fmt(seat.diameter), depth: fmt(seat.depth), note: seat.note })}</WizNote>
        <WizCheck name="seat" label={t('bearing.seat.cut')} tip={t('bearing.seat.cutTip')} why={draft.placedOn ? null : t('bearing.seat.needFace')} value={draft.seat && !!draft.placedOn} onChange={(v) => change({ seat: v })} />
        {draft.placedOn ? null : <WizNote testid="bearing-seat-note">{t('bearing.seat.needFaceShort')}</WizNote>}
      </WizSection>
      {issue ? <WizIssue code={issue.code}>{issue.code === 'model' ? issue.message : t('bearing.issue.' + issue.code, issue.params, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="bearing-hint" />
    </WizardCard>
  );
}
