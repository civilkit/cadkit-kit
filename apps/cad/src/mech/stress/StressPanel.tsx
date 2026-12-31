// The stress check under the suspension readings: pick a part that carries force, run it, read the peak; the colours are drawn in the view.
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { Button, ButtonRow, Facts, FieldRow, Note, Warn } from '@kit/ui';
import { t } from '../../i18n';
import { useSig } from '../../motion/useStore';
import type { Setup } from '../suspension';
import { MATERIALS } from './request';
import { stressColour } from './surface';
import { STRESS_ROLES, type StressStore } from './store';

const SCALE = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((x) => `rgb(${stressColour(x).map((c) => Math.round(c * 255)).join()})`).join()})`;

export function StressPanel({ store, setup, names }: { store: StressStore; setup: Setup; names: Record<string, string> }): JSX.Element {
  const s = useSig(() => ({ busy: store.busy.value, result: store.result.value, problem: store.problem.value, material: store.material.value }));
  const parts = STRESS_ROLES.flatMap((r) => setup.bind[r] ?? []);
  const [chosen, setChosen] = useState('');
  const part = parts.includes(chosen) ? chosen : parts[0] ?? '';
  const value = (ev: Event) => (ev.currentTarget as HTMLSelectElement).value;
  return (
    <div class="mech-stress">
      <div class="fedit-fld-label">{t('mech.stress.title')}</div>
      <FieldRow name="stressPart" label={t('mech.stress.part')} wide>
        <select value={part} onChange={(ev) => { setChosen(value(ev)); store.clear(); }}>{parts.map((id) => <option key={id} value={id}>{names[id] ?? id}</option>)}</select>
      </FieldRow>
      <FieldRow name="stressMaterial" label={t('mech.stress.material')} wide>
        <select value={s.material} onChange={(ev) => { store.material.value = value(ev) as keyof typeof MATERIALS; store.clear(); }}>
          {Object.keys(MATERIALS).map((m) => <option key={m} value={m}>{t(`mech.stress.${m as keyof typeof MATERIALS}`)}</option>)}
        </select>
      </FieldRow>
      <ButtonRow>
        <button type="button" class="btn" data-testid="mech-stress-run" disabled={s.busy || !part} onClick={() => void store.run(setup, part)}>{t(s.busy ? 'mech.stress.running' : 'mech.stress.run')}</button>
        {s.result ? <Button kind="ghost" act="mech-stress-clear" onClick={() => store.clear()}>{t('mech.stress.clear')}</Button> : null}
      </ButtonRow>
      {s.problem ? <Warn error>{t(`mech.stress.${s.problem}`)}</Warn> : null}
      {s.result ? (
        <div data-testid="mech-stress-result">
          <Facts rows={[
            [t('mech.stress.peak'), `${s.result.peak.toFixed(0)} MPa`],
            ...(s.result.safety !== null ? [[t('mech.stress.safety'), s.result.safety.toFixed(1)] as [string, string]] : []),
            [t('mech.stress.deflection'), `${s.result.deflection.toFixed(3)} mm`],
          ]} />
          <div class="mech-scale" style={{ background: SCALE }} />
          <div class="mech-scale-ends"><span>0</span><span>{s.result.peak.toFixed(0)} MPa</span></div>
          <Note>{t('mech.stress.note')}</Note>
        </div>
      ) : null}
    </div>
  );
}
