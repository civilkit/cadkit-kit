// The Spring wizard: one panel over the spring() helper of the Script tab. Outer diameter, wire diameter, free length and turns, the winding hand, where the first end
// centre sits and which way the spring extends. Every change goes to onDraft with the whole record (the app previews it live in the viewport, debounced by the
// controller); Add spring commits the features as one tree folder, Escape / the cross cancels. Rules: spring.ts.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint } from '@kit/ui';
import { t } from './i18n';
import { EXTENSION_DEFAULTS, TORSION_DEFAULTS, springIssue, springSummary, DEFAULT_SPRING, SPRING_AXES, SPRING_ENDS, SPRING_HANDS, SPRING_KINDS, type SpringParams } from './spring';
import { WizardCard, WizMode, WizSection, WizNum, WizSelect, WizSeg, WizNote, WizIssue, WizPlacement } from './wizards/WizardKit';

export interface SpringWizardProps {
  params: SpringParams;
  onDraft(next: SpringParams): void;
  onApply(next: SpringParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

export function SpringWizard(p: SpringWizardProps): JSX.Element {
  const [draft, setDraft] = useState<SpringParams>(p.params);
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = springIssue(draft);
  const change = (patch: Partial<SpringParams>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!springIssue(next)) p.onDraft(next);
  };
  /** switching type starts from that type's usual numbers, keeping where it sits and which way it winds */
  const setKind = (kind: SpringParams['kind']): void => {
    if (kind === draft.kind) return;
    change(kind === 'extension'
      ? { kind, ...EXTENSION_DEFAULTS, ends: 'plain', topOuter: null, progression: 1 }
      : kind === 'torsion'
      ? { kind, ...TORSION_DEFAULTS, ends: 'plain', topOuter: null, progression: 1 }
      : { kind, outer: DEFAULT_SPRING.outer, wire: DEFAULT_SPRING.wire, coils: DEFAULT_SPRING.coils, length: DEFAULT_SPRING.length });
  };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  const s = issue ? null : springSummary(draft);
  const comp = draft.kind === 'compression';
  const slow = !comp || draft.ends !== 'plain' || draft.progression !== 1 || (draft.topOuter !== null && draft.topOuter !== draft.outer);
  const opts = (values: readonly string[], text: (v: string) => string) => values.map((v) => [v, text(v)] as const);
  return (
    <WizardCard name="spring" icon="add-spring" title={t('spring.title')} help="wizard:spring" applyLabel={t('spring.apply')} blocked={issue ? t('spring.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizMode>
        <WizSeg name="kind" label={t('spring.kind')} value={draft.kind} options={opts(SPRING_KINDS, (v) => t('spring.kind.' + v))} onChange={(v) => setKind(v as SpringParams['kind'])} />
      </WizMode>
      <WizSection id="spring.size" title={t('spring.section.size')} help={draft.kind === 'torsion' ? t('spring.torsionNote') : draft.kind === 'extension' ? t('spring.extensionNote') : t('spring.coilsTip')}
        summary={`${draft.outer} x ${draft.wire} mm, ${draft.coils} ${t('spring.coils').toLowerCase()}`}>
        <WizNum name="outer" label={t('spring.outer')} unit="mm" min={0.1} value={draft.outer} tip={t('spring.outerTip')} onChange={(v) => change({ outer: v })} />
        <WizNum name="wire" label={t('spring.wire')} unit="mm" min={0.05} value={draft.wire} onChange={(v) => change({ wire: v })} />
        {comp ? <WizNum name="length" label={t('spring.length')} unit="mm" min={0.1} value={draft.length} tip={t('spring.lengthTip')} onChange={(v) => change({ length: v })} /> : null}
        <WizNum name="coils" label={t('spring.coils')} min={0.25} value={draft.coils} tip={comp ? t('spring.coilsTip') : t('spring.coilsBodyTip')} onChange={(v) => change({ coils: v })} />
        {draft.kind === 'torsion' ? <WizNum name="leg1" label={t('spring.leg1')} unit="mm" min={0.1} value={draft.leg1} onChange={(v) => change({ leg1: v })} /> : null}
        {draft.kind === 'torsion' ? <WizNum name="leg2" label={t('spring.leg2')} unit="mm" min={0.1} value={draft.leg2} onChange={(v) => change({ leg2: v })} /> : null}
        <WizSeg name="hand" label={t('spring.hand')} value={draft.hand} options={opts(SPRING_HANDS, (v) => t('spring.hand.' + v))} onChange={(v) => change({ hand: v as SpringParams['hand'] })} />
        {s && draft.kind === 'torsion' ? <WizNote testid="spring-summary">{t('spring.legAngle', { angle: Math.round(s.legAngle), length: r2(s.length) })}</WizNote> : null}
        {s && draft.kind === 'extension' ? <WizNote testid="spring-summary">{t('spring.overall', { length: r2(s.length) })}</WizNote> : null}
        {s && comp ? <WizNote testid="spring-summary">{t('spring.summary', { pitch: r2(s.pitch), gap: r2(s.gap), mean: r2(s.meanDiameter), wireLength: r2(s.wireLength) })}</WizNote> : null}
      </WizSection>
      {comp ? (
        <WizSection id="spring.ends" title={t('spring.section.ends')} summary={t('spring.ends.' + draft.ends) + (draft.topOuter !== null || draft.progression !== 1 ? ' · ' + t('spring.section.shaped') : '')}
          help={t('spring.endsTip') + ' ' + t('spring.groundNote') + ' ' + t('spring.topOuterTip') + ' ' + t('spring.progressionTip')}>
          <WizSelect name="ends" label={t('spring.ends')} value={draft.ends} tip={t('spring.endsTip')} options={opts(SPRING_ENDS, (v) => t('spring.ends.' + v))} onChange={(v) => change({ ends: v as SpringParams['ends'] })} />
          {draft.ends !== 'plain' ? <WizNum name="closedTurns" label={t('spring.closedTurns')} min={0.25} value={draft.closedTurns} tip={t('spring.closedTurnsTip')} onChange={(v) => change({ closedTurns: v })} /> : null}
          <WizNum name="topOuter" label={t('spring.topOuter')} unit="mm" min={0.1} value={draft.topOuter ?? draft.outer} tip={t('spring.topOuterTip')} onChange={(v) => change({ topOuter: v === draft.outer ? null : v })} />
          <WizNum name="progression" label={t('spring.progression')} min={0.05} value={draft.progression} tip={t('spring.progressionTip')} onChange={(v) => change({ progression: v })} />
          {draft.ends === 'ground' ? <WizNote testid="spring-ground-note" tip={t('spring.groundNote')}>{t('spring.groundShort')}</WizNote> : null}
        </WizSection>
      ) : null}
      <WizPlacement id="spring" title={t('spring.position')} tip={draft.kind === 'extension' ? t('spring.extensionPositionTip') : t('spring.positionTip')} origin={draft.origin} onOrigin={(o) => change({ origin: o })}
        axis={{ label: t('spring.axis'), value: draft.axis, values: SPRING_AXES, text: (v) => t('spring.axis.' + v), onChange: (v) => change({ axis: v }) }} />
      {slow ? <WizNote testid="spring-slow-note" tip={t('spring.slowNote')}>{t('spring.slowShort')}</WizNote> : null}
      {issue ? <WizIssue code={issue.code}>{issue.code === 'kernel' ? issue.message : t('spring.issue.' + issue.code, issue.params, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="spring-hint" />
    </WizardCard>
  );
}
