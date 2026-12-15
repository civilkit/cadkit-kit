import type { JSX } from 'preact';
import type { NetView } from './netState';
import { t } from './i18n';

/** The panel of the Control net command: what is shown, what dragging does, and the way back. Reuses the continuity bar's look. */
export function NetBar(p: { view: NetView; onReset(): void; onClose(): void }): JSX.Element {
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
          {typeof v.fitDeviation === 'number' ? <div class="cont-note" data-testid="net-fit">{t('net.fit', { v: v.fitDeviation.toPrecision(2) })}</div> : null}
          {v.gaps ? <div class="cont-note" data-testid="net-gaps">{t('net.gaps', { n: v.gaps })}</div> : null}
          {v.text ? <div class="cont-note" role="alert" data-testid="net-text">{v.text}</div> : null}
        </>
      ) : null}
    </div>
  );
}
