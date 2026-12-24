// The radii of a variable fillet: the two end radii, how the radius runs, and radius points along the edge between them.
import type { JSX } from 'preact';
import { t } from './i18n';
import { Icon } from '@kit/ui';
import { Num, Select } from './FeatureOptions';
import { RADIUS_LAWS, addPoint, patchRadii, patchRadiusLaw, pointsOf, radiiOf, radiusLawOf, removePoint, setPoint } from './optionRules';

type Wire = Record<string, unknown>;

function RadiusPoints(p: { eff: Wire; change: (patch: Wire) => void }): JSX.Element {
  const pts = pointsOf(p.eff);
  return (
    <div class="fedit-points" data-path="points">
      <div class="fedit-hint-line">{t('opt.fillet.points')}</div>
      {pts.map((pt, i) => (
        <div class="fedit-point-row" key={i} data-point={i}>
          <div class="fedit-order-row">
            <span class="fedit-fld-label">{t('opt.fillet.points.n', { n: String(i + 1) })}</span>
            <button type="button" class="fedit-mini" data-act="remove-point" aria-label={t('opt.fillet.points.remove')} title={t('opt.fillet.points.remove')} onClick={() => p.change(removePoint(p.eff, i))}><Icon name="close" size={12} /></button>
          </div>
          <Num name={`points.${i}.at`} label={t('opt.fillet.points.at')} value={pt.at} unit="" plain onChange={(v) => p.change(setPoint(p.eff, i, 'at', v))} />
          <Num name={`points.${i}.radius`} label={t('opt.fillet.points.radius')} value={pt.radius} unit="mm" plain onChange={(v) => p.change(setPoint(p.eff, i, 'radius', v))} />
        </div>
      ))}
      <button type="button" class="btn" data-act="add-point" onClick={() => p.change(addPoint(p.eff))}>{t('opt.fillet.points.add')}</button>
    </div>
  );
}

export function VariableRadii(p: { eff: Wire; change: (patch: Wire) => void; chord: boolean }): JSX.Element {
  const { eff, change, chord } = p;
  const radii = radiiOf(eff);
  return (
    <>
      <Num name="radii0" label={t(chord ? 'opt.fillet.chord0' : 'opt.fillet.radius0')} value={radii[0]} unit="mm" plain onChange={(v) => change(patchRadii(eff, 0, Number(v)))} />
      <Num name="radii1" label={t(chord ? 'opt.fillet.chord1' : 'opt.fillet.radius1')} value={radii[1]} unit="mm" plain onChange={(v) => change(patchRadii(eff, 1, Number(v)))} />
      <Select name="radiusLaw" label={t('opt.fillet.law')} value={radiusLawOf(eff)} options={RADIUS_LAWS.map((l): [string, string] => [l, t('opt.fillet.law.' + l)])} onChange={(v) => change(patchRadiusLaw(v === 'smooth' ? 'smooth' : 'linear'))} />
      <RadiusPoints eff={eff} change={change} />
    </>
  );
}
