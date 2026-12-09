import type { JSX } from 'preact';
import { t } from './i18n';
import { wireWarnings, type HelixShape, type WireOptions } from './helixWire';

/** The "Add a wire along the helix" option of the Helix editor: off by default; when on, the profile, diameter, end and result of the wire made on Done. */
export function HelixWirePanel(p: { options: WireOptions; shape: HelixShape | null; defaultDiameter: number | null; onChange(patch: Partial<WireOptions>): void }): JSX.Element {
  const o = p.options;
  const d = o.diameter ?? p.defaultDiameter;
  const warns = d !== null && p.shape ? wireWarnings(d, p.shape.pitch, p.shape.radius) : [];
  const round = o.profile === 'circle' && o.result === 'solid';
  return (
    <div class="fedit-extra helix-wire" role="group" aria-label={t('helixWire.on')}>
      <label class="fedit-fld bool"><input type="checkbox" data-hw="on" checked={o.on} onChange={(e) => p.onChange({ on: (e.currentTarget as HTMLInputElement).checked })} /><span>{t('helixWire.on')}</span></label>
      {o.on ? (
        <>
          <label class="fedit-fld"><span>{t('helixWire.profile')}</span>
            <select data-hw="profile" value={o.profile} onChange={(e) => p.onChange({ profile: (e.currentTarget as HTMLSelectElement).value as WireOptions['profile'] })}>
              <option value="circle">{t('helixWire.profile.circle')}</option><option value="polygon">{t('helixWire.profile.polygon')}</option>
            </select></label>
          <label class="fedit-fld"><span>{t('helixWire.diameter')}</span>
            <input type="number" data-hw="diameter" min="0" step="any" value={d ?? ''} aria-invalid={warns.length > 0}
              onInput={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); p.onChange({ diameter: Number.isFinite(v) && v > 0 ? v : null }); }} /></label>
          {!round ? (
            <label class="fedit-fld"><span>{t('helixWire.at')}</span>
              <select data-hw="at" value={o.at} onChange={(e) => p.onChange({ at: (e.currentTarget as HTMLSelectElement).value as WireOptions['at'] })}>
                <option value="end">{t('helixWire.at.end')}</option><option value="start">{t('helixWire.at.start')}</option>
              </select></label>
          ) : null}
          <label class="fedit-fld"><span>{t('helixWire.result')}</span>
            <select data-hw="result" value={o.result} onChange={(e) => p.onChange({ result: (e.currentTarget as HTMLSelectElement).value as WireOptions['result'] })}>
              <option value="solid">{t('helixWire.result.solid')}</option><option value="profile">{t('helixWire.result.profile')}</option>
            </select></label>
          {o.result === 'solid' ? (
            <label class="fedit-fld"><span>{t('helixWire.body')}</span>
              <select data-hw="body" value={o.body} onChange={(e) => p.onChange({ body: (e.currentTarget as HTMLSelectElement).value as WireOptions['body'] })}>
                <option value="new">{t('helixWire.body.new')}</option><option value="join">{t('helixWire.body.join')}</option>
              </select></label>
          ) : null}
          {warns.map((w) => <div key={w} class="fedit-warn" role="alert" data-warn={w}>{t('helixWire.warn.' + w)}</div>)}
          {!p.shape ? <div class="fedit-note">{t('helixWire.warn.unknown')}</div> : null}
          <small class="fedit-note">{round ? t('helixWire.hintRound') : t('helixWire.hintPlaced')}</small>
        </>
      ) : null}
    </div>
  );
}
