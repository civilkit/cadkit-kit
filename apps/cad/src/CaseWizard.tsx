// The Case wizard: one panel over the caseBox() helper of the Script tab. Outside width, depth and height, the wall, which edges are rounded (side, top or both) and their radii, the height of the lid, the lip joint
// (tongue height and width, clearance, which half carries it), the names of the two halves and where the case stands. Every change goes to onDraft with the whole record (the app
// previews it live in the viewport, debounced by the controller); Add case commits the features as one tree folder, Escape / the cross cancels. Rules: case.ts.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint, textAttrs } from '@kit/ui';
import { t } from './i18n';
import { CASE_ROUNDS, CASE_TONGUE_SIDES, caseIssue, caseSummary, roundsSide, roundsTop, withChange, type CaseParams } from './case';
import { WizardCard, WizSection, WizNum, WizSelect, WizSeg, WizNote, WizFacts, WizIssue, WizPlacement } from './wizards/WizardKit';

export interface CaseWizardProps {
  params: CaseParams;
  /** The document already holds features: the new case is kept apart from them (shown as a note). */
  hasOthers?: boolean;
  onDraft(next: CaseParams): void;
  onApply(next: CaseParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

export function CaseWizard(p: CaseWizardProps): JSX.Element {
  const [draft, setDraft] = useState<CaseParams>(p.params);
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = caseIssue(draft);
  const change = (patch: Partial<CaseParams>): void => {
    const next = withChange(draft, patch);
    setDraft(next);
    if (!caseIssue(next)) p.onDraft(next);
  };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  const s = issue ? null : caseSummary(draft);
  const text = (name: 'baseName' | 'lidName') => (
    <label class="fedit-fld" data-path={name}>
      <span class="fedit-fld-label">{name === 'baseName' ? t('case.baseName') : t('case.lidName')}</span>
      <input {...textAttrs} type="text" value={draft[name]} aria-label={name === 'baseName' ? t('case.baseName') : t('case.lidName')} onInput={(e) => change({ [name]: (e.currentTarget as HTMLInputElement).value })} />
    </label>
  );
  return (
    <WizardCard name="case" icon="add-case" title={t('case.title')} help="wizard:case" applyLabel={t('case.apply')} blocked={issue ? t('case.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizSection id="case.size" title={t('case.section.size')} summary={`${draft.width} x ${draft.depth} x ${draft.height} mm, ${t('case.wall').toLowerCase()} ${draft.wall}`} help={t('case.notIncluded')}>
        <WizNum name="width" label={t('case.width')} unit="mm" min={0.1} value={draft.width} tip={t('case.sizeTip')} onChange={(v) => change({ width: v })} />
        <WizNum name="depth" label={t('case.depth')} unit="mm" min={0.1} value={draft.depth} tip={t('case.sizeTip')} onChange={(v) => change({ depth: v })} />
        <WizNum name="height" label={t('case.height')} unit="mm" min={0.1} value={draft.height} tip={t('case.sizeTip')} onChange={(v) => change({ height: v })} />
        <WizNum name="wall" label={t('case.wall')} unit="mm" min={0.4} value={draft.wall} tip={t('case.wallTip')} onChange={(v) => change({ wall: v })} />
        <WizSelect name="round" label={t('case.round')} tip={t('case.roundTip')} value={draft.round} options={CASE_ROUNDS.map((v) => [v, t('case.round.' + v)] as const)} onChange={(v) => change({ round: v as CaseParams['round'] })} />
        {roundsSide(draft.round) ? <WizNum name="radius" label={t('case.radius')} unit="mm" min={0} value={draft.radius} tip={t('case.radiusTip')} onChange={(v) => change({ radius: v })} /> : null}
        {roundsTop(draft.round) ? <WizNum name="topRadius" label={t('case.topRadius')} unit="mm" min={0} value={draft.topRadius} tip={t('case.topRadiusTip')} onChange={(v) => change({ topRadius: v })} /> : null}
        <WizNote testid="case-not-included" tip={t('case.notIncluded')}>{t('case.notIncludedShort')}</WizNote>
      </WizSection>
      <WizSection id="case.lid" title={t('case.lip')} summary={`${t('case.lidHeight')} ${draft.lidHeight} mm · ${t('case.tongueOn.' + draft.tongueOn)}`}>
        <WizNum name="lidHeight" label={t('case.lidHeight')} unit="mm" min={0.1} value={draft.lidHeight} tip={t('case.lidHeightTip')} onChange={(v) => change({ lidHeight: v })} />
        <WizSeg name="tongueOn" label={t('case.tongueOn')} value={draft.tongueOn} options={CASE_TONGUE_SIDES.map((v) => [v, t('case.tongueOn.' + v)] as const)} onChange={(v) => change({ tongueOn: v as CaseParams['tongueOn'] })} />
        <WizNum name="tongueHeight" label={t('case.tongueHeight')} unit="mm" min={0.1} value={draft.tongueHeight} tip={t('case.tongueHeightTip')} onChange={(v) => change({ tongueHeight: v })} />
        <WizNum name="tongueFraction" label={t('case.tongueFraction')} unit={t('case.ofWall')} min={0.05} max={0.95} value={draft.tongueFraction} tip={t('case.tongueFractionTip')} onChange={(v) => change({ tongueFraction: v })} />
        <WizNum name="clearance" label={t('case.clearance')} unit="mm" min={0} max={1} value={draft.clearance} tip={t('case.clearanceTip')} onChange={(v) => change({ clearance: v })} />
        {s ? <WizFacts testid="case-summary" rows={[[t('case.fact.halves'), t('case.fact.halvesValue', s)], [t('case.fact.tongue'), `${s.tongueWidth} x ${s.tongueHeight} mm`], [t('case.fact.groove'), `${s.grooveWidth} x ${s.grooveDepth} mm`]]} /> : null}
      </WizSection>
      <WizSection id="case.names" title={t('case.section.names')} summary={`${draft.baseName}, ${draft.lidName}`}>
        {text('baseName')}
        {text('lidName')}
        {p.hasOthers ? <WizNote testid="case-others">{t('case.otherBodies')}</WizNote> : null}
      </WizSection>
      <WizPlacement id="case" title={t('case.position')} tip={draft.axis === 'z' ? t('case.positionTipZ') : t('case.positionTip')} origin={draft.origin} onOrigin={(o) => change({ origin: o })} />
      {issue ? <WizIssue code={issue.code}>{issue.code === 'kernel' ? issue.message : t('case.issue.' + issue.code, issue.params, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="case-hint" />
    </WizardCard>
  );
}
