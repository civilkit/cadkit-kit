// The Screw wizard: one panel over the screw() helper of the Script tab. Size, length, head, drive, where the bearing face
// centre sits and which way the shank points. Every change goes to onDraft with the whole record (the app previews it live in the viewport, debounced
// by the controller); Add screw commits the features, Escape / the cross cancels. Rules: screw.ts.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint } from '@kit/ui';
import { t } from './i18n';
import { defaultDrive, headsFor, SCREW_AXES, SCREW_DRIVES, SCREW_SIZE_LIST, screwIssue, type ScrewParams } from './screw';
import { WizardCard, WizSection, WizNum, WizSelect, WizNote, WizIssue, WizPlacement } from './wizards/WizardKit';

export interface ScrewWizardProps {
  params: ScrewParams;
  onDraft(next: ScrewParams): void;
  onApply(next: ScrewParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

export function ScrewWizard(p: ScrewWizardProps): JSX.Element {
  const [draft, setDraft] = useState<ScrewParams>(p.params);
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = screwIssue(draft);
  const change = (patch: Partial<ScrewParams>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!screwIssue(next)) p.onDraft(next);
  };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  const approx = draft.drive === 'cross' || draft.drive === 'torx';
  const opts = (values: readonly string[], text: (v: string) => string) => values.map((v) => [v, text(v)] as const);
  return (
    <WizardCard name="screw" icon="add-screw" title={t('screw.title')} help="wizard:screw" applyLabel={t('screw.apply')} blocked={issue ? t('screw.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizSection id="screw.size" title={t('screw.section.screw')} summary={`${draft.size} x ${draft.length} · ${t('screw.head.' + draft.head)}`} help={t('screw.driveApprox')}>
        <WizSelect name="size" label={t('screw.size')} value={draft.size} options={opts(SCREW_SIZE_LIST, (v) => v)} onChange={(v) => { const heads = headsFor(v); change(heads.includes(draft.head) || !heads.length ? { size: v } : { size: v, head: heads[0], drive: defaultDrive(heads[0]) }); }} />
        <WizNum name="length" label={t('screw.length')} unit="mm" min={0.5} value={draft.length} tip={t('screw.lengthTip')} onChange={(v) => change({ length: v })} />
        <WizSelect name="head" label={t('screw.head')} value={draft.head} options={opts(headsFor(draft.size), (v) => t('screw.head.' + v))} onChange={(v) => change({ head: v as ScrewParams['head'], drive: defaultDrive(v as ScrewParams['head']) })} />
        {draft.head === 'hex' ? null : <WizSelect name="drive" label={t('screw.drive')} value={draft.drive} options={opts(SCREW_DRIVES, (v) => t('screw.drive.' + v))} onChange={(v) => change({ drive: v as ScrewParams['drive'] })} />}
        {approx ? <WizNote testid="screw-approx" tip={t('screw.driveApprox')}>{t('screw.driveApproxShort')}</WizNote> : null}
      </WizSection>
      <WizPlacement id="screw" title={t('screw.position')} tip={t('screw.positionTip')} origin={draft.origin} onOrigin={(o) => change({ origin: o })}
        axis={{ label: t('screw.axis'), value: draft.axis, values: SCREW_AXES, text: (v) => t('screw.axis.' + v), onChange: (v) => change({ axis: v }) }} />
      {issue ? <WizIssue code={issue.code}>{issue.code === 'kernel' ? issue.message : t('screw.issue.' + issue.code, issue.params, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="screw-hint" />
    </WizardCard>
  );
}
