// The parts of a fillet or chamfer along each edge: where it starts and stops (partial blends), and a fillet's corner setback.
import type { JSX } from 'preact';
import { t } from './i18n';
import { Num } from './FeatureOptions';

type Wire = Record<string, unknown>;

export function BlendExtras(p: { eff: Wire; change(patch: Wire): void; setback?: boolean }): JSX.Element | null {
  if (p.eff.propagate === true) return null;   // a blend that follows tangent edges by itself cannot stop short (the kernel refuses)
  const field = (name: string, label: string): JSX.Element => <Num name={name} label={label} value={p.eff[name] ?? 0} unit="mm" onChange={(v) => p.change({ [name]: v === 0 || v === '0' || v === '' ? null : v })} />;
  return (
    <>
      {field('startOffset', t('opt.blend.startOffset'))}
      {field('endOffset', t('opt.blend.endOffset'))}
      {p.setback ? field('setback', t('opt.blend.setback')) : null}
    </>
  );
}
