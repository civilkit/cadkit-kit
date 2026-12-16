import type { JSX } from 'preact';
import { continuityColor } from '@kit/viewport';
import { LEVELS, achievedLevel, metricsOf, worstEdge, type Level, type Metric } from './continuity';
import type { ContView } from './continuityState';
import { t } from './i18n';
import { HelpButton } from './HelpButton';

const css = (c: readonly number[]): string => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
/** The gradient of every bar: 0 to twice the tolerance, green through yellow (the tolerance, the middle) to red. */
export const BAR_GRADIENT = `linear-gradient(to right, ${Array.from({ length: 9 }, (_, i) => css(continuityColor(i / 4))).join(',')})`;

/** A value with its unit; anything under a thousandth of the tolerance is numerical noise and reads as 0. */
const fmt = (v: number, unit: Metric['unit'], tol = 0): string => {
  const a = Math.abs(v);
  const s = a === 0 || (tol > 0 && a < tol / 1000) ? '0' : a >= 100 ? v.toFixed(0) : a >= 1 ? v.toFixed(2) : a >= 0.001 ? v.toFixed(3) : v.toExponential(1);
  return `${s} ${unit === 'deg' ? '°' : unit}`;
};
/** Marker position on the bar, 0..100 per cent (the bar runs from 0 to twice the tolerance). */
export const markerPercent = (ratio: number): number => Math.round(Math.min(Math.max(ratio, 0), 2) * 50 * 10) / 10;

const nameOf = (id: Metric['id']): string => (id === 'gap' ? t('cont.gap') : id === 'angle' ? t('cont.angle') : id === 'curvature' ? t('cont.curvature') : t('cont.rate'));

function Row(p: { m: Metric }): JSX.Element {
  const m = p.m;
  if (m.value === null || m.ratio === null) return (
    <div class="cont-row cont-unmeasured" data-metric={m.id}>
      <span class="cont-name">{nameOf(m.id)} <small>{m.level}</small></span>
      <span class="cont-val" data-unmeasured="1">{t('cont.unmeasured')}</span>
    </div>
  );
  return (
    <div class="cont-row" data-metric={m.id}>
      <span class="cont-name">{nameOf(m.id)} <small>{m.level}</small></span>
      <div class="cont-track" style={{ background: BAR_GRADIENT }} role="meter" aria-label={nameOf(m.id)} aria-valuemin={0} aria-valuemax={2} aria-valuenow={Math.round(Math.min(m.ratio, 2) * 100) / 100} aria-valuetext={fmt(m.value, m.unit, m.tol)}>
        <i class="cont-tol" title={t('cont.tol', { v: fmt(m.tol, m.unit) })} />
        <i class="cont-mark" style={{ left: markerPercent(m.ratio) + '%' }} />
      </div>
      <span class="cont-val">{fmt(m.value, m.unit, m.tol)}</span>
    </div>
  );
}

/** The quality bar of the continuity check: how well the picked faces meet along an edge, as a green to red bar for the gap, the angle and the curvature difference. */
export function ContinuityBar(p: { view: ContView; required: Level; whole: boolean; onRequired(l: Level): void; onWhole(on: boolean): void; onClose(): void }): JSX.Element {
  const v = p.view, tol = v.tol;
  const worst = tol && v.state === 'ok' ? worstEdge(v.edges, tol, p.required) : null;
  const metrics = worst && tol ? metricsOf(worst, tol, p.required) : [];
  const got = worst && tol ? achievedLevel(worst, tol) : null;
  const judged = v.edges.filter((e) => e.kind === 'judged').length;
  const corners = v.edges.filter((e) => e.kind === 'corner').length;
  const tone = worst?.status === 'fail' ? 'bad' : worst?.status === 'warn' ? 'warn' : worst ? 'good' : '';
  return (
    <div class="cont-bar" role="region" aria-label={t('cont.title')} data-testid="continuity-bar">
      <div class="cont-head">
        <b>{t('cont.title')}</b>
        <HelpButton topic="continuity" class="cont-help" />
        {got ? <span class={'cont-badge ' + tone} data-testid="continuity-badge" title={t('cont.badge.tip')}>{got === 'none' ? t('cont.none') : got}</span> : null}
        <span class="cont-spacer" />
        <label>{t('cont.required')}
          <select aria-label={t('cont.required')} value={p.required} onChange={(e) => p.onRequired((e.currentTarget as HTMLSelectElement).value as Level)}>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label class="cont-whole"><input type="checkbox" checked={p.whole} onChange={(e) => p.onWhole((e.currentTarget as HTMLInputElement).checked)} />{t('cont.whole')}</label>
        <button type="button" class="cont-x" aria-label={t('cont.close')} title={t('cont.close')} onClick={p.onClose}>{'×'}</button>
      </div>
      {v.state === 'hint' ? <div class="cont-note">{t('cont.hint')}</div> : null}
      {v.state === 'busy' ? <div class="cont-note">{t('cont.busy')}</div> : null}
      {v.state === 'none' ? <div class="cont-note">{t('cont.noEdge')}</div> : null}
      {v.state === 'error' ? <div class="cont-note">{t('cont.error')}</div> : null}
      {v.state === 'ok' && !worst ? <div class="cont-note">{corners ? t('cont.corner') : t('cont.open')}</div> : null}
      {worst ? (
        <>
          <div class="cont-sub">{judged > 1 ? t('cont.worstOf', { n: judged }) : t('cont.edgeOf', { a: worst.faces[0] ?? '', b: worst.faces[1] ?? worst.faces[0] ?? '' })}</div>
          {metrics.map((m) => <Row key={m.id} m={m} />)}
          <div class="cont-key"><span>{t('cont.exact')}</span><span>{t('cont.atTol')}</span><span>{t('cont.far')}</span></div>
        </>
      ) : null}
    </div>
  );
}
