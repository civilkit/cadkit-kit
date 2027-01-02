// "Effort curve": drive one joint of any assembly with a weight on a moving part, and read the force across the stroke.
// A view of the press store.
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { Button, ButtonRow, EditorSection, Facts, Note, NumField, SelectField, Warn } from '@kit/ui';
import { t } from '../../i18n';
import { useSig } from '../../motion/useStore';
import { AngleCurve } from '../AngleCurve';
import { drivable, pressPeak } from './model';
import { shownAt } from './marks';
import type { PressStore } from './store';

export function PressPanel({ store, names }: { store: PressStore; names: Record<string, string> }): JSX.Element {
  const s = useSig(() => store.state.value);
  const named = (id: string) => names[id] ?? id;
  useEffect(() => { store.show(true); return () => store.show(false); }, [store]);
  useEffect(() => {
    if (!s.playing) return;
    let id = 0;
    const step = (now: number) => { store.tick(now); id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [s.playing, store]);
  const joints = s.joints ? drivable(s.joints) : [];
  const joint = joints.find((j) => j.mate === s.joint);
  const slider = joint?.type === 'slider', unit = slider ? ' mm' : '°';
  const peak = s.weight ? pressPeak(s.points, { joint: s.joint, from: s.from, to: s.to, weight: s.weight }, slider) : null;
  const byHandle = s.points.some((p) => p.handle !== undefined);
  const value = (p: (typeof s.points)[number]) => (byHandle ? p.handle ?? 0 : slider ? p.effort : p.effort / 1000);
  // drawn with the largest value upwards, whichever way round the joint's axis runs
  const flip = s.points.length && value(s.points.reduce((a, b) => (Math.abs(value(b)) > Math.abs(value(a)) ? b : a))) < 0 ? -1 : 1;
  const here = shownAt(s.at, s.from, s.to);
  const nearest = s.points.length ? s.points.reduce((a, b) => (Math.abs(b.x - here) < Math.abs(a.x - here) ? b : a)) : null;
  const now = nearest && !nearest.dead && (!byHandle || nearest.handle !== undefined) ? nearest : null;
  const pickRow = (what: 'weight' | 'handle', on: { component: string } | null | undefined) => (
    <div class="asm-row">
      <span class="row-name">{t(`press.${what}`)}</span>
      <span class="mech-bound">{on ? named(on.component) : ''}</span>
      <button type="button" class={s.picking === what ? 'btn mech-pick' : 'btn ghost mech-pick'} aria-pressed={s.picking === what} aria-label={t(`press.pick.${what}`)} onClick={() => store.startPick(what)}>{t('mech.pick')}</button>
      {what === 'handle' && on ? <Button kind="ghost" icon="close" title={t('press.handle.clear')} onClick={() => void store.clearHandle()} /> : null}
    </div>
  );
  return (
    <div class="asm-sec fedit motion-panel press-panel">
    <EditorSection id="motion.press" title={t('press.title')} help={t('press.help')}>
      <div data-testid="press-card">
        {!s.joints ? (
          <ButtonRow><button type="button" class="btn" data-testid="press-read" disabled={s.busy} onClick={() => void store.read()}>{t('press.read')}</button></ButtonRow>
        ) : (
          <>
            {joints.length ? <SelectField name="pressJoint" label={t('press.drive')} value={s.joint} onChange={(v) => void store.choose(v)}
              options={joints.map((j) => [j.mate, `${named(j.mate)} (${t(j.type === 'slider' ? 'press.slider' : 'press.hinge')})`] as [string, string])} /> : null}
            {joint ? (
              <>
                <NumField name="pressFrom" label={t('press.from')} unit={unit.trim()} plain value={s.from} onChange={(v) => void store.setRange(Number(v), s.to)} />
                <NumField name="pressTo" label={t('press.to')} unit={unit.trim()} plain value={s.to} onChange={(v) => void store.setRange(s.from, Number(v))} />
                {pickRow('weight', s.weight)}
                {s.weight ? <NumField name="pressKg" label={t('press.mass')} unit="kg" plain value={s.weight.kg} onChange={(v) => void store.setMass(Number(v))} /> : null}
                {pickRow('handle', s.handle)}
              </>
            ) : null}
            {s.picking ? <div role="status"><Note>{t(`press.picking.${s.picking}`)}</Note></div> : null}
            {joint && ((joint.min !== undefined && s.from < joint.min) || (joint.max !== undefined && s.to > joint.max)) ? <Warn>{t('press.pastLimits', { min: `${joint.min ?? '…'}${unit}`, max: `${joint.max ?? '…'}${unit}` })}</Warn> : null}
            {s.problem ? <Warn error={s.problem !== 'noWeight' && s.problem !== 'noMass' && s.problem !== 'handleOnGround' && s.problem !== 'exploded'}>{t(`press.problem.${s.problem}`)}</Warn> : null}
            {peak ? (
              <div data-testid="press-result">
                <Facts rows={[[t(byHandle ? 'press.peak.handle' : slider ? 'press.peak.slider' : 'press.peak.joint'),
                  <span data-testid="press-peak">{Number.isFinite(peak.value)
                    ? `${peak.value.toFixed(0)} ${peak.unit === 'Nm' ? 'N m' : 'N'} ${t('press.at', { x: `${peak.at.toFixed(0)}${unit}` })}${peak.share !== null && byHandle ? `, ${t('press.share', { n: (peak.share * 100).toFixed(0) })}` : ''}`
                    : t('press.peak.none', { x: `${peak.at.toFixed(0)}${unit}` })}</span>]]} />
                <AngleCurve label={t(byHandle ? 'press.curve.handle' : slider ? 'press.curve.slider' : 'press.curve.joint')} data="press" unit={byHandle || slider ? ' N' : ' N m'} digits={0}
                  zero={unit} points={s.points.map((p) => ({ x: p.x, y: p.dead || (byHandle && p.handle === undefined) ? NaN : flip * value(p) }))} at={here} />
                {now ? <div data-testid="press-now"><Note>{t('press.now', { x: `${now.x.toFixed(0)}${unit}`, f: `${Math.abs(value(now)).toFixed(0)} ${byHandle || slider ? 'N' : 'N m'}` })}{byHandle ? ' ' + t('press.direction') : ''}</Note></div> : null}
                <div class="motion-driver"><div class="asm-slider">
                  <input type="range" aria-label={t('press.position')} min={s.from} max={s.to} step={(s.to - s.from) / 40} value={here} onInput={(ev) => { store.pause(); store.moveTo(parseFloat(ev.currentTarget.value)); }} />
                </div></div>
                <ButtonRow>
                  <Button act="press-play" onClick={() => (s.playing ? store.pause() : store.play())}>{t(s.playing ? 'mech.pause' : 'mech.play')}</Button>
                  <Button kind="ghost" act="press-reset" onClick={() => store.reset()}>{t('mech.reset')}</Button>
                </ButtonRow>
              </div>
            ) : null}
            {s.joints.unmapped.length ? <Warn>{t('press.unmapped', { names: s.joints.unmapped.map((u) => named(u.mate)).join(', ') })}</Warn> : null}
          </>
        )}
      </div>
    </EditorSection>
    </div>
  );
}
