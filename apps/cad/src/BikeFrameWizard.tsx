// The Bicycle frame wizard: two steps (Geometry, Tubes) over the rules in bikeFrame.ts. Every change goes to onDraft with the whole record (the app previews it live);
// Add frame commits the skeleton sketch and the frame on it (one undo step), Escape / the cross cancels. The reach or the wheelbase is the input, the other follows.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { Icon, ProblemSlot, PanelHint } from '@kit/ui';
import { t } from './i18n';
import { WizFacts, WizNum, WizSection } from './wizards/WizardKit';
import type { MeasureMark } from '@kit/viewport';
import { bikeFrameIssue, bikeFrameReadout, effectiveReach, type BikeFrameParams } from './bikeFrame';
import { bikeFrameGuides } from './bikeFrameGuides';
import { HelpButton } from './HelpButton';

export type BikeFrameStep = 'geometry' | 'tubes';
export const BIKE_FRAME_STEPS: BikeFrameStep[] = ['geometry', 'tubes'];
export interface BikeFrameWizardProps {
  params: BikeFrameParams;
  onDraft(next: BikeFrameParams): void;
  onApply(next: BikeFrameParams): void;
  onCancel(): void;
  hint?: string | null;
  /** The lengths and angles of the field that has focus, for the 3D view to draw (null: none). */
  onGuides?(marks: MeasureMark[] | null): void;
}
type TubeKey = keyof BikeFrameParams['tubes'];
const TUBES: TubeKey[] = ['head', 'top', 'down', 'seat', 'shell', 'chainStay', 'seatStay'];
const fmt = (v: number, d = 1): string => String(Math.round(v * 10 ** d) / 10 ** d);

/** A number row: the wizards' shared field (unit in the box, expressions, the length limit). */
function Num(p: { name: string; label: string; aria?: string; value: number; unit?: string; min?: number; max?: number; step?: number; cap?: number; disabled?: boolean; onChange(v: number): void; hintText?: string }): JSX.Element {
  return <WizNum name={p.name} label={p.label} aria={p.aria} value={p.value} unit={p.unit} min={p.min} max={p.max} cap={p.cap} disabled={p.disabled} tip={p.hintText} onChange={p.onChange} />;
}

export function BikeFrameWizard(p: BikeFrameWizardProps): JSX.Element {
  const [draft, setDraft] = useState<BikeFrameParams>(p.params);
  const [step, setStep] = useState<BikeFrameStep>('geometry');
  useEffect(() => { p.onDraft(draft); }, []);
  // the field with focus: its lengths and angles show on the frame in the 3D view, and follow the typing
  const [focus, setFocus] = useState<string | null>(null);
  const guidesFor = (params: BikeFrameParams, field: string | null): void => {
    let marks: MeasureMark[] | null = null;
    if (field && !bikeFrameIssue(params)) { try { marks = bikeFrameGuides(params, field); } catch { marks = null; } }
    p.onGuides?.(marks && marks.length ? marks : null);
  };
  useEffect(() => { guidesFor(draft, focus); }, [focus, draft]);
  useEffect(() => () => p.onGuides?.(null), []);
  const issue = bikeFrameIssue(draft);
  const change = (patch: Partial<BikeFrameParams>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!bikeFrameIssue(next)) p.onDraft(next);
  };
  const tube = (k: TubeKey, i: 0 | 1, v: number): void => change({ tubes: { ...draft.tubes, [k]: i === 0 ? [v, draft.tubes[k][1]] : [draft.tubes[k][0], v] } });
  const apply = (): void => { if (!issue) p.onApply(draft); };
  const onKey = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key === 'Enter' && step === 'tubes' && tag !== 'SELECT' && tag !== 'BUTTON') { e.preventDefault(); apply(); }
    if (e.key === 'Escape') { e.preventDefault(); p.onCancel(); }
  };
  const ro = issue ? null : bikeFrameReadout(draft);
  const at = BIKE_FRAME_STEPS.indexOf(step);
  const issueText = issue ? t('bikeframe.issue.' + issue.code, issue.arg ? { name: issue.arg } : undefined) : '';
  return (
    <div class="fedit thread-editor prop-wizard bikeframe-wizard" tabIndex={0} onKeyDown={onKey}
      onFocusCapture={(e) => setFocus((e.target as HTMLElement).closest?.('[data-path]')?.getAttribute('data-path') ?? null)} onBlurCapture={() => setFocus(null)}
      onInput={(e) => { const el = e.target as HTMLInputElement; const name = el.closest?.('[data-path]')?.getAttribute('data-path'); const v = Number(el.value); if (name && el.value.trim() !== '' && Number.isFinite(v) && typeof (draft as unknown as Record<string, unknown>)[name] === 'number') guidesFor({ ...draft, [name]: v } as BikeFrameParams, name); }}
      data-testid="bikeframe-wizard" data-step={step}>
      <div class="fedit-head">
        <Icon name="add-bike-frame" size={22} class="fedit-icon" />
        <div class="fedit-title">{t('bikeframe.title')}</div>
        <ProblemSlot />
        <HelpButton topic="wizard:bikeframe" />
        <button type="button" class={'fedit-confirm' + (!!issue ? ' blocked' : '')} data-testid="bikeframe-apply" disabled={!!issue} aria-disabled={!!issue} title={issue ? t('bikeframe.blockedTip') : t('bikeframe.applyTip')} aria-label={t('bikeframe.apply')} onClick={apply}><Icon name="check" size={20} /></button>
        <button type="button" class="fedit-cancel" onClick={p.onCancel} title={t('ui.cancel', undefined, 'Cancel')} aria-label={t('ui.cancel', undefined, 'Cancel')}><Icon name="close" size={20} /></button>
      </div>
      <div class="prop-steps" role="tablist" aria-label={t('prop.steps')}>
        {BIKE_FRAME_STEPS.map((s, i) => (
          <button key={s} type="button" role="tab" aria-selected={s === step} data-step-tab={s} class={'prop-step' + (s === step ? ' on' : '') + (i < at ? ' done' : '')} onClick={() => setStep(s)}>
            <span class="prop-step-n">{i + 1}</span><span>{t('bikeframe.step.' + s)}</span>
          </button>
        ))}
      </div>
      {step === 'geometry' ? (
        <div class="wiz-body" data-section="geometry">
          <WizSection id="bikeframe.frame" title={t('bikeframe.section.frame')} summary={`${draft.seatAngle}° / ${draft.headAngle}°, stack ${draft.stack}`}>
          <Num name="seatAngle" label={t('bikeframe.seatAngle')} unit="deg" min={40} max={90} step={0.5} value={draft.seatAngle} onChange={(v) => change({ seatAngle: v })} />
          <Num name="headAngle" label={t('bikeframe.headAngle')} unit="deg" min={40} max={90} step={0.5} value={draft.headAngle} onChange={(v) => change({ headAngle: v })} />
          <Num name="seatTube" label={t('bikeframe.seatTube')} unit="mm" min={100} step={5} value={draft.seatTube} hintText={t('bikeframe.seatTubeTip')} onChange={(v) => change({ seatTube: v })} />
          <Num name="headTube" label={t('bikeframe.headTube')} unit="mm" min={40} step={5} value={draft.headTube} onChange={(v) => change({ headTube: v })} />
          <Num name="stack" label={t('bikeframe.stack')} unit="mm" min={100} step={5} value={draft.stack} hintText={t('bikeframe.stackTip')} onChange={(v) => change({ stack: v })} />
          <label class="fedit-fld" data-path="drive">
            <span class="fedit-fld-label">{t('bikeframe.drive')}</span>
            <select value={draft.drive} aria-label={t('bikeframe.drive')} onChange={(e) => change({ drive: (e.currentTarget as HTMLSelectElement).value as BikeFrameParams['drive'] })}>
              <option value="reach">{t('bikeframe.drive.reach')}</option>
              <option value="wheelbase">{t('bikeframe.drive.wheelbase')}</option>
            </select>
          </label>
          <Num name="reach" label={t('bikeframe.reach')} unit="mm" step={5} value={draft.drive === 'reach' ? draft.reach : Math.round(effectiveReach(draft))} disabled={draft.drive !== 'reach'} hintText={t('bikeframe.reachTip')} onChange={(v) => change({ reach: v })} />
          <Num name="wheelbase" label={t('bikeframe.wheelbase')} unit="mm" min={500} step={5} value={draft.drive === 'wheelbase' ? draft.wheelbase : ro?.wheelbase ?? draft.wheelbase} disabled={draft.drive !== 'wheelbase'} onChange={(v) => change({ wheelbase: v })} />
          </WizSection>
          <WizSection id="bikeframe.rear" title={t('bikeframe.section.rear')} summary={`${draft.chainStay} mm, drop ${draft.bbDrop}`}>
          <Num name="chainStay" label={t('bikeframe.chainStay')} unit="mm" min={200} step={5} value={draft.chainStay} hintText={t('bikeframe.chainStayTip')} onChange={(v) => change({ chainStay: v })} />
          <Num name="bbDrop" label={t('bikeframe.bbDrop')} unit="mm" min={0} step={1} value={draft.bbDrop} hintText={t('bikeframe.bbDropTip')} onChange={(v) => change({ bbDrop: v })} />
          <Num name="dropoutSpacing" label={t('bikeframe.dropoutSpacing')} unit="mm" min={60} step={5} value={draft.dropoutSpacing} hintText={t('bikeframe.dropoutSpacingTip')} onChange={(v) => change({ dropoutSpacing: v })} />
          <Num name="shellWidth" label={t('bikeframe.shellWidth')} unit="mm" min={30} step={1} value={draft.shellWidth} onChange={(v) => change({ shellWidth: v })} />
          <Num name="seatStayDrop" label={t('bikeframe.seatStayDrop')} unit="mm" min={0} step={5} value={draft.seatStayDrop} hintText={t('bikeframe.seatStayDropTip')} onChange={(v) => change({ seatStayDrop: v })} />
          </WizSection>
          <WizSection id="bikeframe.fork" title={t('bikeframe.section.fork')} summary={`${draft.forkLength} / ${draft.forkOffset} mm`}>
          <Num name="forkLength" label={t('bikeframe.forkLength')} unit="mm" min={200} step={5} value={draft.forkLength} hintText={t('bikeframe.forkTip')} onChange={(v) => change({ forkLength: v })} />
          <Num name="forkOffset" label={t('bikeframe.forkOffset')} unit="mm" min={0} step={1} value={draft.forkOffset} onChange={(v) => change({ forkOffset: v })} />
          <Num name="wheelRadius" label={t('bikeframe.wheelRadius')} unit="mm" min={100} step={1} value={draft.wheelRadius} hintText={t('bikeframe.wheelRadiusTip')} onChange={(v) => change({ wheelRadius: v })} />
          {ro ? <WizFacts testid="bikeframe-trail" rows={[[t('bikeframe.r.trail'), `${ro.trail} mm`], [t('bikeframe.r.wheelFlop'), `${ro.wheelFlop} mm`]]} /> : null}
          </WizSection>
        </div>
      ) : null}
      {step === 'tubes' ? (
        <div class="fedit-sec-fields prop-body" data-section="tubes">
          <div class="thread-hint">{t('bikeframe.tubesNote')}</div>
          {TUBES.map((k) => (
            <div key={k} class="frame-member" data-tube={k}>
              <span class="frame-member-name">{t('bikeframe.tube.' + k)}</span>
              <Num name={k + 'D'} label={t('bikeframe.diameter')} aria={t('bikeframe.tubeD', { name: t('bikeframe.tube.' + k) })} unit="mm" min={4} step={0.1} value={draft.tubes[k][0]} onChange={(v) => tube(k, 0, v)} />
              <Num name={k + 'T'} label={t('bikeframe.wall')} aria={t('bikeframe.tubeT', { name: t('bikeframe.tube.' + k) })} unit="mm" min={0.3} step={0.1} value={draft.tubes[k][1]} onChange={(v) => tube(k, 1, v)} />
            </div>
          ))}
          {ro ? (
            <dl class="thread-readout" data-testid="bikeframe-readout">
              <dt>{t('bikeframe.r.wheelbase')}</dt><dd data-k="wheelbase">{ro.wheelbase} mm</dd>
              <dt>{t('bikeframe.r.reach')}</dt><dd data-k="reach">{ro.reach} mm</dd>
              <dt>{t('bikeframe.r.effTop')}</dt><dd data-k="effTop">{ro.effectiveTopTube} mm</dd>
              <dt>{t('bikeframe.r.topTube')}</dt><dd data-k="topTube">{ro.topTube} mm</dd>
              <dt>{t('bikeframe.r.stays')}</dt><dd data-k="stays">{ro.chainStay} / {ro.staysLength} mm</dd>
              {Math.abs(ro.axleRise) > 5 && <><dt>{t('bikeframe.r.axleRise')}</dt><dd data-k="axleRise">{ro.axleRise > 0 ? '+' : ''}{ro.axleRise} mm</dd></>}
              <dt>{t('bikeframe.r.standover')}</dt><dd data-k="standover">{fmt(ro.standover, 0)} mm</dd>
            </dl>
          ) : null}
          <div class="thread-hint" data-testid="bikeframe-note">{t('bikeframe.note')}</div>
          <PanelHint hint={p.hint} testid="bikeframe-hint" />
        </div>
      ) : null}
      {issue ? <div class="thread-fit bad" role="alert" data-issue={issue.code} data-testid="bikeframe-issue">{issueText}</div> : null}
      <div class="prop-nav">
        <button type="button" class="btn" data-testid="bikeframe-back" disabled={at === 0} onClick={() => setStep(BIKE_FRAME_STEPS[at - 1])}>{t('prop.back')}</button>
        {step !== 'tubes'
          ? <button type="button" class="btn" data-testid="bikeframe-next" onClick={() => setStep(BIKE_FRAME_STEPS[at + 1])}>{t('prop.next')}</button>
          : null}
      </div>
    </div>
  );
}
