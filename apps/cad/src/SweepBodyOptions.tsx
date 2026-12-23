// Sweep body's options. The controls are the feature editor's own.
import type { JSX } from 'preact';
import type { PartDoc } from '@ck/part-model';
import { EditorSection as Section, fmtNum } from '@kit/ui';
import { t } from './i18n';
import { Num, RefText, Select, targetName } from './FeatureOptions';
import { sweepMotion, sweepMotionPatch, type SweepMotion } from './optionRules';
import { targetChoices } from './splitRules';

type Wire = Record<string, unknown>;

/** Sweep body: the solid a body fills while it slides, turns or screws, and which body. */
export function SweepBodyOptions(p: { eff: Wire; change: (patch: Wire) => void; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const motion = sweepMotion(eff);
  const bodies = targetChoices(p.doc, String(eff.id ?? ''), undefined);
  const one = Array.isArray(eff.bodies) && eff.bodies.length === 1 ? targetName(eff.bodies[0]) : '';
  const tr = Array.isArray(eff.translate) ? eff.translate : [0, 0, 0];
  const r = (eff.rotate && typeof eff.rotate === 'object' ? eff.rotate : {}) as { axis?: unknown; origin?: unknown; angle?: number | string; rise?: number | string };
  const origin = Array.isArray(r.origin) ? r.origin as Array<number | string> : [0, 0, 0];
  const turn = (patch: Record<string, unknown>) => change({ rotate: { ...r, ...patch } });
  return (
    <Section id="sweepBody" title={t('opt.sweepBody.title')}>
      <Select name="motion" label={t('opt.sweepBody.motion')} value={motion} options={(['slide', 'turn', 'screw'] as const).map((m) => [m, t('opt.sweepBody.motion.' + m)] as [string, string])} onChange={(v) => change(sweepMotionPatch(v as SweepMotion, eff))} />
      {motion === 'slide'
        ? [0, 1, 2].map((i) => <Num key={i} name={`translate.${i}`} label={t('opt.move.axis', { axis: ['X', 'Y', 'Z'][i] })} value={tr[i] ?? 0} unit="mm" onChange={(v) => change({ translate: [0, 1, 2].map((k) => (k === i ? v : tr[k] ?? 0)) })} />)
        : (
          <>
            {typeof r.axis === 'string' || r.axis === undefined
              ? <Select name="rotate.axis" label={t('opt.sweepBody.axis')} value={typeof r.axis === 'string' ? r.axis : 'z'} options={[['x', 'X'], ['y', 'Y'], ['z', 'Z']]} onChange={(v) => turn({ axis: v })} />
              : <RefText name="rotate.axis" label={t('opt.sweepBody.axis')} text={(r.axis as unknown[]).map((x) => fmtNum(x)).join(', ')} />}
            {[0, 1, 2].map((i) => <Num key={i} name={`rotate.origin.${i}`} label={t('opt.sweepBody.origin', { axis: ['X', 'Y', 'Z'][i] })} value={origin[i] ?? 0} unit="mm" onChange={(v) => turn({ origin: [0, 1, 2].map((k) => (k === i ? v : origin[k] ?? 0)) })} />)}
            <Num name="rotate.angle" label={t('opt.sweepBody.angle')} value={r.angle ?? 90} unit="°" plain onChange={(v) => turn({ angle: v })} />
            {motion === 'screw' ? <Num name="rotate.rise" label={t('opt.sweepBody.rise')} value={r.rise ?? 10} unit="mm" onChange={(v) => turn({ rise: v })} /> : null}
          </>
        )}
      {bodies.length > 1
        ? <Select name="bodies" label={t('opt.scale.bodies')} value={bodies.find(([v]) => v === one)?.[0] ?? ''} options={bodies} onChange={(v) => change({ bodies: v ? [{ body: v }] : null })} />
        : null}
    </Section>
  );
}
