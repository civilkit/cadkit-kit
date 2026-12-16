// The editor of Extend surface: the distance and the shape of the continuation.
import type { JSX } from 'preact';
import { EditorSection as Section } from '@kit/ui';
import { t } from './i18n';
import { Num, Select } from './FeatureOptions';
import { EXTEND_SHAPES, extendShapeOf } from './optionRules';

type Wire = Record<string, unknown>;

export function ExtendOptions(p: { eff: Wire; change: (patch: Wire) => void }): JSX.Element {
  const shape = extendShapeOf(p.eff);
  // a saved shape the editor does not offer (soft) stays in the list as it is, so the select shows what the feature has
  const shapes: string[] = (EXTEND_SHAPES as readonly string[]).includes(shape) ? [...EXTEND_SHAPES] : [...EXTEND_SHAPES, shape];
  return (
    <Section id="extend" title={t('opt.section.extend')}>
      <Num name="distance" label={t('opt.extend.distance')} value={p.eff.distance} unit="mm" onChange={(v) => p.change({ distance: v })} />
      <Select name="shape" label={t('opt.extend.shape')} value={shape} options={shapes.map((x): [string, string] => [x, t('opt.extend.shape.' + x, undefined, x)])} onChange={(v) => p.change({ shape: v === 'same' ? null : v })} />
      <div class="fedit-hint-line">{t('opt.extend.shape.' + shape + '.note', undefined, t('opt.extend.note'))}</div>
    </Section>
  );
}
