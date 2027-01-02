// The Suspension section of the Motion list: travel and steering sliders that move the real parts (display only), the wheel angles
// and link forces there, curves of the angles over travel or steering, and the hardpoints. A view of the suspension store.
import { Fragment, type ComponentChildren, type JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Button, ButtonRow, EditorSection, Facts, Note, NumField, SegField, numberAttrs } from '@kit/ui';
import { t } from '../i18n';
import { useSig } from '../motion/useStore';
import { StressPanel } from './stress/StressPanel';
import type { StressStore } from './stress/store';
import { AngleCurve } from './AngleCurve';
import { PressPanel } from './press/PressPanel';
import type { PressStore } from './press/store';
import { POINTS, ROLES, type MechStore } from './store';

const ANGLES = ['camber', 'caster', 'toe'] as const;
const FORCES = ['tieRod', 'spring', 'lowerPivot', 'upperPivot'] as const;
const input = (ev: Event): number => parseFloat((ev.currentTarget as HTMLInputElement).value);

/** The Motion section's panels: the suspension goes first when the file has one (the mate panels above it would only say there is nothing to drive). */
export function MotionSections({ mech, stress, press, motion }: { mech: MechStore; stress?: StressStore; press?: { store: PressStore; names: Record<string, string> }; motion: ComponentChildren }): JSX.Element {
  const first = useSig(() => mech.setup.value !== null);
  const own = <MechanismSection key="mech" store={mech} stress={stress} />, rest = <Fragment key="motion">{motion}</Fragment>;
  const effort = press ? <PressPanel key="press" store={press.store} names={press.names} /> : null;
  return <>{first ? [own, rest] : [effort, rest, own]}</>;
}

export function MechanismSection({ store, stress }: { store: MechStore; stress?: StressStore }): JSX.Element {
  const s = useSig(() => ({ setup: store.setup.value, travel: store.travel.value, steer: store.steer.value, reading: store.reading.value, forces: store.forces.value, curves: store.curves.value, problem: store.problem.value, playing: store.playing.value, picking: store.picking.value, names: store.names.value }));
  const [over, setOver] = useState<'travel' | 'steer'>('travel');
  const [points, setPoints] = useState(false);
  const ready = s.setup !== null;
  useEffect(() => { stress?.clear(); }, [s.travel, s.steer, s.setup, stress]);   // a result belongs to the position and setup it was made at
  useEffect(() => { if (ready) void store.setPose(store.travel.peek(), store.steer.peek()).then(() => store.refreshCurves()); }, [ready, store]);
  useEffect(() => {
    if (!s.playing) return;
    let id = 0;
    const step = (now: number) => { store.tick(now); id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [s.playing, store]);

  const slider = (key: 'travel' | 'steer', range: [number, number]) => {
    const to = (value: number): void => {
      if (!Number.isFinite(value)) return;
      const at = Math.min(range[1], Math.max(range[0], value));
      store.pause();
      void store.setPose(key === 'travel' ? at : s.travel, key === 'steer' ? at : s.steer);
    };
    return (
      <div class="motion-driver">
        <NumField name={key} label={t(`mech.${key}`)} value={Math.round(s[key] * 10) / 10} unit="mm" plain min={range[0]} max={range[1]} onChange={(v) => { to(Number(v)); void store.refreshCurves(); }} />
        <div class="asm-slider">
          <input type="range" aria-label={t(`mech.${key}`)} min={range[0]} max={range[1]} step={0.5} value={s[key]}
            onInput={(ev) => to(input(ev))} onChange={() => void store.refreshCurves()} />
        </div>
      </div>
    );
  };

  const pickButton = (on: boolean, label: string, start: () => void) => <button type="button" class={on ? 'btn mech-pick' : 'btn ghost mech-pick'} aria-pressed={on} aria-label={label} onClick={start}>{t('mech.pick')}</button>;

  return (
    <div class="asm-sec fedit motion-panel mech-panel">
    <EditorSection id="motion.mech" title={t('mech.title')} help={t('mech.note')}>
      <div aria-label={t('mech.title')} data-testid="mech-card">
        {!s.setup ? (
          <>
            <Note>{t('mech.empty')}</Note>
            <ButtonRow><button type="button" class="btn" data-testid="mech-sample" onClick={() => store.openSample()}>{t('mech.sample')}</button></ButtonRow>
            {Object.keys(s.names).length ? <ButtonRow><button type="button" class="btn ghost" data-testid="mech-create" onClick={() => store.create()}>{t('mech.create')}</button></ButtonRow> : null}
          </>
        ) : (
          <>
            {slider('travel', s.setup.travel)}
            {slider('steer', s.setup.rack)}
            <ButtonRow>
              <Button act="mech-play" onClick={() => (s.playing ? store.pause() : store.play())}>{t(s.playing ? 'mech.pause' : 'mech.play')}</Button>
              <Button kind="ghost" act="mech-reset" onClick={() => { store.reset(); void store.refreshCurves(); }}>{t('mech.reset')}</Button>
            </ButtonRow>
            {s.problem ? <div class="fedit-warn" role="alert">{s.problem.kind === 'reach' ? t('mech.reach', { travel: s.problem.travel.toFixed(0), steer: s.problem.steer.toFixed(0) }) : s.problem.kind === 'loose' ? t('mech.loose') : s.problem.kind === 'noKernel' ? t('motion.noKernel') : t('mech.failed')}</div> : null}
            {s.reading ? <Facts rows={ANGLES.map((a) => [t(`mech.${a}`), <span data-testid={`mech-${a}`}>{s.reading![a].toFixed(2)}°</span>])} /> : null}
            <SegField<'travel' | 'steer'> name="curves" label={t('mech.curvesOver')} value={over} choices={['travel', 'steer'] as const} text={(c) => (c === 'travel' ? t('mech.travel') : t('mech.steer'))} onChange={setOver} />
            {s.curves ? ANGLES.map((a) => <AngleCurve key={a} label={t(`mech.${a}`)} data={a} points={s.curves![over].map((p) => ({ x: p.x, y: p[a] }))} at={over === 'travel' ? s.travel : s.steer} />) : null}
            {s.forces ? (
              <>
                <Note>{t('mech.forces', { load: s.setup.load })}</Note>
                <Facts rows={FORCES.map((f) => [t(`mech.force.${f}`), <span data-testid={`mech-force-${f}`}>{Math.abs(s.forces![f]).toFixed(0)} N{(f === 'tieRod' || f === 'spring') && Math.abs(s.forces![f]) >= 0.5 ? ` ${t(s.forces![f] > 0 ? 'mech.tension' : 'mech.compression')}` : ''}</span>])} />
              </>
            ) : null}
            {stress ? <StressPanel store={stress} setup={s.setup} names={s.names} /> : null}
            <ButtonRow><button type="button" class="btn ghost" data-testid="mech-points-toggle" aria-expanded={points} onClick={() => setPoints(!points)}>{t('mech.points')}</button></ButtonRow>
            {s.picking ? <div data-testid="mech-picking" role="status"><Note>{s.picking.kind === 'point' ? t('mech.picking.point', { name: t(`mech.point.${s.picking.name}`) }) : t('mech.picking.part', { name: t(`mech.role.${s.picking.role}`) })}</Note></div> : null}
            {points ? ROLES.map((role) => (
              <div class="asm-row" key={role} data-testid={`mech-role-${role}`}>
                <span class="row-name">{t(`mech.role.${role}`)}</span>
                <span class="mech-bound">{(s.setup!.bind[role] ?? []).map((id) => s.names[id] ?? id).join(', ')}</span>
                {pickButton(s.picking?.kind === 'part' && s.picking.role === role, t('mech.pickParts', { name: t(`mech.role.${role}`) }), () => store.startPick({ kind: 'part', role }))}
              </div>
            )) : null}
            {points ? POINTS.map((name) => (
              <div class="fedit-fld seg-wide mech-point" key={name} data-path={name}>
                <span class="fedit-fld-label">{t(`mech.point.${name}`)}</span>
                <span class="fedit-ctl">
                  {([0, 1, 2] as const).map((i) => <input key={i} {...numberAttrs('signed')} type="number" step="any" value={s.setup!.corner[name][i]} aria-label={`${t(`mech.point.${name}`)} ${'xyz'[i]}`} onChange={(ev) => void store.setPoint(name, i, input(ev))} />)}
                </span>
                {pickButton(s.picking?.kind === 'point' && s.picking.name === name, t('mech.pickPoint', { name: t(`mech.point.${name}`) }), () => store.startPick({ kind: 'point', name }))}
              </div>
            )) : null}
          </>
        )}
      </div>
    </EditorSection>
    </div>
  );
}
