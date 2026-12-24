// The Bicycle gears and chain wizard: three steps (Sprockets, Cassette, Chain) over the rules in bikeGear.ts. Every change goes to onDraft with the whole record
// (the app previews it live, debounced by the controller); Add commits the features, Escape / the cross cancels. The chain is off by default; Simple makes
// one plate-and-block link pair along the path, Links the full link with rollers and pins (slower to rebuild: the readout says how many links).
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { Icon, textAttrs, ProblemSlot, PanelHint } from '@kit/ui';
import { t } from './i18n';
import { WizNum, WizSection } from './wizards/WizardKit';
import { bikeIssue, bikeReadout, CASSETTE_PRESETS, LINKS_WARN, parseTeeth, type BikeParams, type ChainMode } from './bikeGear';
import { HelpButton } from './HelpButton';

export type BikeStep = 'ring' | 'cassette' | 'chain';
export const BIKE_STEPS: BikeStep[] = ['ring', 'cassette', 'chain'];

export interface BikeWizardProps {
  params: BikeParams;
  step?: BikeStep;
  onDraft(next: BikeParams): void;
  onApply(next: BikeParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

const fmt = (v: number, d = 2): string => String(Math.round(v * 10 ** d) / 10 ** d);

/** A number row: the wizards' shared field (unit in the box, expressions, the length limit). */
function Num(p: { name: string; label: string; value: number; unit?: string; min?: number; max?: number; step?: number; cap?: number; disabled?: boolean; onChange(v: number): void; hintText?: string }): JSX.Element {
  return <WizNum name={p.name} label={p.label} value={p.value} unit={p.unit} min={p.min} max={p.max} cap={p.cap} disabled={p.disabled} tip={p.hintText} onChange={p.onChange} />;
}

function Check(p: { name: string; label: string; checked: boolean; onChange(v: boolean): void; tip?: string }): JSX.Element {
  return (
    <label class="fedit-fld" data-path={p.name} title={p.tip}>
      <span class="fedit-fld-label">{p.label}</span>
      <input type="checkbox" checked={p.checked} aria-label={p.label} onChange={(e) => p.onChange((e.currentTarget as HTMLInputElement).checked)} />
    </label>
  );
}

export function BikeWizard(p: BikeWizardProps): JSX.Element {
  const [draft, setDraft] = useState<BikeParams>(p.params);
  const [step, setStep] = useState<BikeStep>(p.step ?? 'ring');
  const [teethText, setTeethText] = useState<string>(p.params.cassette.teeth.join(' '));
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = bikeIssue(draft);
  const change = (patch: Partial<BikeParams>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (!bikeIssue(next)) p.onDraft(next);
  };
  const ring = (patch: Partial<BikeParams['ring']>): void => change({ ring: { ...draft.ring, ...patch } });
  const cass = (patch: Partial<BikeParams['cassette']>): void => change({ cassette: { ...draft.cassette, ...patch } });
  const chain = (patch: Partial<BikeParams['chain']>): void => change({ chain: { ...draft.chain, ...patch } });
  const apply = (): void => { if (!issue) p.onApply(draft); };
  const onKey = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key === 'Enter' && step === 'chain' && tag !== 'SELECT' && tag !== 'BUTTON' && tag !== 'TEXTAREA') { e.preventDefault(); apply(); }
    if (e.key === 'Escape') { e.preventDefault(); p.onCancel(); }
  };
  const ro = bikeReadout(draft);
  const at = BIKE_STEPS.indexOf(step);
  const setTeeth = (text: string): void => {
    setTeethText(text);
    const teeth = parseTeeth(text);
    if (teeth.length) cass({ teeth, ...(draft.chain.sprocket >= teeth.length ? {} : {}) });
  };
  const issueText = issue ? t('bike.issue.' + issue.code, issue.params, issue.message) : '';
  return (
    <div class="fedit thread-editor prop-wizard bike-wizard" tabIndex={0} onKeyDown={onKey} data-testid="bike-wizard" data-step={step}>
      <div class="fedit-head">
        <Icon name="add-bike-gears" size={22} class="fedit-icon" />
        <div class="fedit-title">{t('bike.title')}</div>
        <ProblemSlot />
        <HelpButton topic="wizard:bike" />
        <button type="button" class={'fedit-confirm' + (!!issue ? ' blocked' : '')} data-testid="bike-apply" disabled={!!issue} aria-disabled={!!issue} title={issue ? t('bike.blockedTip') : t('bike.applyTip')} aria-label={t('bike.apply')} onClick={apply}><Icon name="check" size={20} /></button>
        <button type="button" class="fedit-cancel" onClick={p.onCancel} title={t('ui.cancel', undefined, 'Cancel')} aria-label={t('ui.cancel', undefined, 'Cancel')}><Icon name="close" size={20} /></button>
      </div>
      <div class="prop-steps" role="tablist" aria-label={t('prop.steps')}>
        {BIKE_STEPS.map((s, i) => (
          <button key={s} type="button" role="tab" aria-selected={s === step} data-step-tab={s} class={'prop-step' + (s === step ? ' on' : '') + (i < at ? ' done' : '')} onClick={() => setStep(s)}>
            <span class="prop-step-n">{i + 1}</span><span>{t('bike.step.' + s)}</span>
          </button>
        ))}
      </div>

      {step === 'ring' ? (
        <div class="wiz-body" data-section="ring">
          <WizSection id="bike.chainSize" title={t('bike.sec.chainSize')} summary={`${fmt(draft.pitch, 2)} x ${fmt(draft.innerWidth, 2)} mm`} help={t('bike.chainSpec')}>
            <Num name="pitch" label={t('bike.pitch')} unit="mm" min={1} step={0.1} value={draft.pitch} hintText={t('bike.pitchTip')} onChange={(v) => change({ pitch: v })} />
            <Num name="roller" label={t('bike.roller')} unit="mm" min={0.5} step={0.05} value={draft.roller} hintText={t('bike.rollerTip')} onChange={(v) => change({ roller: v })} />
            <Num name="innerWidth" label={t('bike.innerWidth')} unit="mm" min={0.5} step={0.01} value={draft.innerWidth} hintText={t('bike.innerWidthTip')} onChange={(v) => change({ innerWidth: v })} />
          </WizSection>
          <WizSection id="bike.ring" title={t('bike.ring.title')} summary={draft.ring.on ? `${draft.ring.teeth}T, ${fmt(draft.ring.thickness)} mm` : t('bike.off')}>
            <Check name="ringOn" label={t('bike.ring.on')} checked={draft.ring.on} onChange={(v) => ring({ on: v })} />
            {draft.ring.on ? (
              <>
                <Num name="ringTeeth" label={t('bike.teeth')} min={6} max={120} step={1} value={draft.ring.teeth} onChange={(v) => ring({ teeth: Math.round(v) })} />
                <Num name="ringThickness" label={t('bike.thickness')} unit="mm" min={0.2} step={0.1} value={draft.ring.thickness} hintText={t('bike.thicknessTip')} onChange={(v) => ring({ thickness: v })} />
                <Num name="ringBore" label={t('bike.bore')} unit="mm" min={0} step={1} value={draft.ring.bore} onChange={(v) => ring({ bore: v })} />
              </>
            ) : null}
          </WizSection>
          {draft.ring.on ? (
            <WizSection id="bike.bolts" title={t('bike.sec.bolts')} summary={draft.ring.bolts ? `${draft.ring.bolts} x ⌀${fmt(draft.ring.boltDia)}, BCD ${fmt(draft.ring.bcd)} mm` : t('bike.off')} help={t('bike.bcdTip')}>
              <Num name="ringBcd" label={t('bike.bcd')} unit="mm" min={0} step={1} value={draft.ring.bcd} hintText={t('bike.bcdTip')} onChange={(v) => ring({ bcd: v })} />
              <Num name="ringBolts" label={t('bike.bolts')} min={0} max={12} step={1} value={draft.ring.bolts} hintText={t('bike.boltsTip')} onChange={(v) => ring({ bolts: Math.round(v) })} />
              <Num name="ringBoltDia" label={t('bike.boltDia')} unit="mm" min={0.5} step={0.1} value={draft.ring.boltDia} onChange={(v) => ring({ boltDia: v })} />
            </WizSection>
          ) : null}
        </div>
      ) : null}

      {step === 'cassette' ? (
        <div class="wiz-body" data-section="cassette">
          <WizSection id="bike.cassette" title={t('bike.sec.cassette')} summary={draft.cassette.on ? `${draft.cassette.teeth.length}: ${draft.cassette.teeth[0]}–${draft.cassette.teeth[draft.cassette.teeth.length - 1]}T` : t('bike.off')} help={t('bike.cassette.teethTip')}>
            <Check name="cassetteOn" label={t('bike.cassette.on')} checked={draft.cassette.on} onChange={(v) => cass({ on: v })} />
            {draft.cassette.on ? (
              <>
                <label class="fedit-fld" data-path="cassettePreset">
                  <span class="fedit-fld-label">{t('bike.cassette.preset')}</span>
                  <select value="" aria-label={t('bike.cassette.preset')} onChange={(e) => { const pr = CASSETTE_PRESETS.find((x) => x.id === (e.currentTarget as HTMLSelectElement).value); if (pr) { setTeethText(pr.teeth.join(' ')); cass({ teeth: [...pr.teeth] }); } }}>
                    <option value="">{t('bike.cassette.custom')}</option>
                    {CASSETTE_PRESETS.map((x) => <option key={x.id} value={x.id}>{x.id} ({x.teeth.length})</option>)}
                  </select>
                </label>
                <label class="fedit-fld" data-path="cassetteTeeth">
                  <span class="fedit-fld-label">{t('bike.cassette.teeth')}</span>
                  <input {...textAttrs} type="text" value={teethText} aria-label={t('bike.cassette.teeth')} title={t('bike.cassette.teethTip')} onInput={(e) => setTeeth((e.currentTarget as HTMLInputElement).value)} />
                </label>
                <Num name="cassetteSpacing" label={t('bike.cassette.spacing')} unit="mm" min={0.5} step={0.05} value={draft.cassette.spacing} hintText={t('bike.cassette.spacingTip')} onChange={(v) => cass({ spacing: v })} />
                <Num name="cassetteThickness" label={t('bike.thickness')} unit="mm" min={0.2} step={0.1} value={draft.cassette.thickness} hintText={t('bike.thicknessTip')} onChange={(v) => cass({ thickness: v })} />
                <Num name="cassetteBore" label={t('bike.bore')} unit="mm" min={0} step={1} value={draft.cassette.bore} onChange={(v) => cass({ bore: v })} />
              </>
            ) : null}
          </WizSection>
          <WizSection id="bike.place" title={t('bike.sec.place')} summary={`${fmt(draft.centre)} mm`} help={t('bike.centreTip')}>
            <Num name="centre" label={t('bike.centre')} unit="mm" min={20} step={5} value={draft.centre} hintText={t('bike.centreTip')} onChange={(v) => change({ centre: v })} />
          </WizSection>
        </div>
      ) : null}

      {step === 'chain' ? (
        <div class="wiz-body" data-section="chain">
          <WizSection id="bike.chain" title={t('bike.sec.chain')} summary={t('bike.chain.mode.' + draft.chain.mode)} help={t('bike.chain.' + draft.chain.mode + 'Note')}>
            <label class="fedit-fld" data-path="chainMode">
              <span class="fedit-fld-label">{t('bike.chain.mode')}</span>
              <select value={draft.chain.mode} aria-label={t('bike.chain.mode')} onChange={(e) => chain({ mode: (e.currentTarget as HTMLSelectElement).value as ChainMode })}>
                {(['off', 'simple', 'links'] as const).map((m) => <option key={m} value={m}>{t('bike.chain.mode.' + m)}</option>)}
              </select>
            </label>
            {draft.chain.mode !== 'off' ? (
              <>
                <label class="fedit-fld" data-path="chainSprocket">
                  <span class="fedit-fld-label">{t('bike.chain.sprocket')}</span>
                  <select value={String(draft.chain.sprocket)} aria-label={t('bike.chain.sprocket')} onChange={(e) => chain({ sprocket: Number((e.currentTarget as HTMLSelectElement).value) })}>
                    {draft.cassette.teeth.map((z, i) => <option key={i} value={String(i)}>{z}T</option>)}
                  </select>
                </label>
                <Num name="lineOffset" label={t('bike.chain.lineOffset')} unit="mm" step={0.5} value={draft.chain.lineOffset} hintText={t('bike.chain.lineOffsetTip')} onChange={(v) => chain({ lineOffset: v })} />
              </>
            ) : <div class="fedit-note">{t('bike.chain.offNote')}</div>}
          </WizSection>
          <WizSection id="bike.result" title={t('bike.sec.result')} summary={ro.chain ? `${ro.chain.links} ${t('bike.r.links').toLowerCase()}, ${fmt(ro.chain.length, 1)} mm` : undefined} help={t('bike.approx')}>
            <dl class="fedit-facts thread-readout" data-testid="bike-readout">
              {ro.ring ? <><dt>{t('bike.r.ring')}</dt><dd data-k="ring">{fmt(ro.ring.pitchDia, 1)} / {fmt(ro.ring.tipDia, 1)} mm</dd></> : null}
              {ro.cassette.length ? <><dt>{t('bike.r.cassette')}</dt><dd data-k="cassette">{ro.cassette.length} · {fmt(Math.min(...ro.cassette.map((c) => c.pitchDia)), 1)}–{fmt(Math.max(...ro.cassette.map((c) => c.pitchDia)), 1)} mm</dd></> : null}
              {ro.chain ? (
                <>
                  <dt>{t('bike.r.ratio')}</dt><dd data-k="ratio">{fmt(ro.ratio ?? 0, 2)}</dd>
                  <dt>{t('bike.r.links')}</dt><dd data-k="links">{ro.chain.links}</dd>
                  <dt>{t('bike.r.length')}</dt><dd data-k="length">{fmt(ro.chain.length, 1)} mm</dd>
                  <dt>{t('bike.r.centre')}</dt><dd data-k="centre">{fmt(ro.chain.centre, 2)} mm</dd>
                </>
              ) : null}
            </dl>
            {ro.chain && Math.abs(ro.chain.centre - draft.centre) > 0.05 ? <div class="fedit-note" data-testid="bike-centre-note">{t('bike.centreAdjusted', { from: fmt(draft.centre, 1), to: fmt(ro.chain.centre, 2) })}</div> : null}
            {ro.warnings.includes('tooMany') ? <div class="thread-fit warn" role="status" data-issue="tooMany">{t('bike.tooMany', { links: ro.chain?.links ?? 0, max: LINKS_WARN })}</div> : null}
          </WizSection>
          <PanelHint hint={p.hint} testid="bike-hint" />
        </div>
      ) : null}

      {issue ? <div class="thread-fit bad" role="alert" data-issue={issue.code} data-testid="bike-issue">{issueText}</div> : null}
      <div class="prop-nav">
        <button type="button" class="btn" data-testid="bike-back" disabled={at === 0} onClick={() => setStep(BIKE_STEPS[at - 1])}>{t('prop.back')}</button>
        {step !== 'chain'
          ? <button type="button" class="btn" data-testid="bike-next" onClick={() => setStep(BIKE_STEPS[at + 1])}>{t('prop.next')}</button>
          : null}
      </div>
    </div>
  );
}
