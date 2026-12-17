import type { JSX } from 'preact';
import type { NetView } from './netState';
import type { FreeformSettings } from './netEdit';
import { FREEFORM_LIMITS } from './netEdit';
import { t } from './i18n';

/** The panel of the Control net command: what is shown, what dragging does, and the way back. Reuses the continuity bar's look. */
const FIELDS: Array<[keyof FreeformSettings, string, number]> = [['degreeU', 'net.degreeU', FREEFORM_LIMITS.degree], ['degreeV', 'net.degreeV', FREEFORM_LIMITS.degree], ['spansU', 'net.spansU', FREEFORM_LIMITS.spans], ['spansV', 'net.spansV', FREEFORM_LIMITS.spans]];
export function NetBar(p: { view: NetView; settings?: FreeformSettings; onSettings?(s: FreeformSettings): void; onKeep?: (() => void) | null; onReset(): void; onClose(): void }): JSX.Element {
  const v = p.view;
  return (
    <div class="cont-bar" role="region" aria-label={t('net.title')} data-testid="net-bar">
      <div class="cont-head">
        <b>{t('net.title')}</b>
        {v.size && v.degree ? <span class="cont-sub" data-testid="net-size">{t('net.size', { nu: v.size[0], nv: v.size[1], du: v.degree[0], dv: v.degree[1] })}</span> : null}
        <span class="cont-spacer" />
        {v.moved ? <button type="button" class="cont-reset" data-testid="net-reset" onClick={p.onReset}>{t('net.reset')}</button> : null}
        <button type="button" class="cont-x" aria-label={t('net.close')} title={t('net.close')} onClick={p.onClose}>{'×'}</button>
      </div>
      {v.state === 'hint' ? <div class="cont-note" data-testid="net-note">{t('net.hint')}</div> : null}
      {v.state === 'busy' ? <div class="cont-note" data-testid="net-note">{t('net.busy')}</div> : null}
      {v.state === 'refused' ? <div class="cont-note" role="alert" data-testid="net-note">{v.text}</div> : null}
      {v.state === 'ok' ? (
        <>
          <div class="cont-note" data-testid="net-note">{t('net.drag')}</div>
          <div class="cont-note" data-testid="net-preview">{t('net.preview')}</div>
          {v.freeform ? <div class="cont-note" data-testid="net-source">{t('net.source.freeform')}</div> : null}
          {v.ownWhy ? <div class="cont-note" data-testid="net-source">{t('net.source.own', { why: v.ownWhy })}</div> : null}
          {v.ringHeld ? <div class="cont-note" data-testid="net-ring">{t('net.ring')}</div> : null}
          {typeof v.fitDeviation === 'number' ? <div class="cont-note" data-testid="net-fit">{t('net.fit', { v: v.fitDeviation.toPrecision(2) })}</div> : null}
          {v.gaps ? <div class="cont-note" data-testid="net-gaps">{t('net.gaps', { n: v.gaps })}</div> : null}
          {v.text ? <div class="cont-note" role="alert" data-testid="net-text">{v.text}</div> : null}
        </>
      ) : null}
      {p.settings && p.onSettings && v.state !== 'hint' ? (
        <div class="cont-note net-settings" role="group" aria-label={t('net.settings')} data-testid="net-settings">
          {FIELDS.map(([k, label, max]) => (
            <label key={k} class="net-field">{t(label)}
              <input type="number" min={1} max={max} step={1} value={p.settings![k]} data-testid={`net-${k}`}
                onChange={(e) => { const n = Math.round(Number((e.currentTarget as HTMLInputElement).value)); if (Number.isFinite(n) && n >= 1 && n <= max) p.onSettings!({ ...p.settings!, [k]: n }); }} />
            </label>
          ))}
        </div>
      ) : null}
      {p.onKeep ? <div class="cont-note"><button type="button" class="cont-reset" data-testid="net-keep" title={t('net.keepTip')} onClick={p.onKeep}>{t('net.keep')}</button></div> : null}
    </div>
  );
}
