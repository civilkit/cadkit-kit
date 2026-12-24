// The panel of the picture on the open sketch: where it is, how big, how see-through, and Calibrate (two points of the picture and the real
// distance between them, which sets its true size). Pure UI: main.tsx keeps the record, runs the clicks and draws the picture.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { Icon } from '@kit/ui';
import { t } from './i18n';
import { heightOf, isStdPlaneUnderlay, parseField, type StdUnderlayPlane, type Underlay } from './underlay';
import { groundPlaneId, planeRole, viewPlaneIds } from './planeNames';

export type Calibration = { step: 'a' } | { step: 'b'; a: { x: number; y: number } } | { step: 'dist'; a: { x: number; y: number }; b: { x: number; y: number } };

export interface UnderlayPanelProps {
  u: Underlay;
  calibration: Calibration | null;
  /** the distance between the two calibration points on screen, mm (given with the `dist` step) */
  measured?: number;
  /** change fields; the owner keeps it as one undo step */
  onChange(patch: Partial<Underlay>): void;
  onCalibrate(): void;
  onCalibrateCancel(): void;
  /** the real distance between the two points, mm */
  onCalibrateApply(mm: number): void;
  onReplace(): void;
  onRemove(): void;
  onClose(): void;
  /** horizontal offset from viewport left edge (follows editorCardLeft when left pane opens/closes) */
  left?: number;
  /** whether the image's sketch is currently open (Calibrate requires an open sketch) */
  inSketch?: boolean;
}

const fmt = (v: number): string => String(Math.round(v * 1000) / 1000);
/** A standard plane's name as the tree gives it for the view's up axis (Front, Top or Right). */
const planeLabel = (id: string): string => { const r = planeRole(id); return r === 'top' ? t('ul.plane.top') : r === 'right' ? t('ul.plane.right') : t('ul.plane.front'); };
/** An image on the plane that lies flat for the view's up axis: it is on the ground already (the Y-up ground also as xz, seen from below). */
const onGround = (plane: string): boolean => plane === groundPlaneId() || (groundPlaneId() === 'top' && plane === 'xz');

export function UnderlayPanel(p: UnderlayPanelProps): JSX.Element {
  const u = p.u;
  const [real, setReal] = useState('');
  useEffect(() => { if (p.calibration?.step !== 'dist') setReal(''); }, [p.calibration?.step]);
  const num = (k: 'w' | 'x' | 'y' | 'rot', label: string, unit: string, positive = false): JSX.Element => {
    // an edit applies on Enter or when the field is left: each is one undo step, not one per keystroke
    const commit = (el: HTMLInputElement): void => {
      const v = parseField(el.value);
      if (v === null || (positive && !(v > 0))) { el.value = fmt(u[k]); return; }
      if (v !== u[k]) p.onChange({ [k]: v });
    };
    return (
      <label class="fedit-fld ul-fld" data-path={k}>
        <span class="fedit-fld-label">{label}</span>
        <span class="fedit-num">
          <input type="text" inputMode="decimal" value={fmt(u[k])} key={k + fmt(u[k])} aria-label={label} data-testid={'ul-' + k} disabled={u.locked}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(e.currentTarget as HTMLInputElement); } }} onBlur={(e) => commit(e.currentTarget as HTMLInputElement)} />
          <span class="fedit-unit">{unit}</span>
        </span>
      </label>
    );
  };
  const cal = p.calibration;
  const apply = (): void => { const v = parseField(real); if (v !== null && v > 0) p.onCalibrateApply(v); };
  return (
    <div class="fedit prop-wizard underlay-panel" data-testid="ul-panel" role="group" aria-label={t('ul.title')} style={p.left !== undefined ? { left: p.left } : undefined}>
      <div class="fedit-head">
        <Icon name="sketch-underlay" size={20} class="fedit-icon" />
        <div class="fedit-title">{t('ul.title')}</div>
        <button type="button" class="fedit-cancel" onClick={p.onClose} title={t('ul.close')} aria-label={t('ul.close')}><Icon name="close" size={18} /></button>
      </div>
      <div class="fedit-sec-fields prop-body">
        <div class="ul-name" data-testid="ul-name" title={u.name}>{u.name}</div>
        {cal ? (
          <div class="ul-cal" data-testid="ul-cal" role="status">
            {cal.step === 'a' ? <p>{t('ul.cal.a')}</p> : null}
            {cal.step === 'b' ? <p>{t('ul.cal.b')}</p> : null}
            {cal.step === 'dist' ? (
              <>
                <p>{t('ul.cal.dist', { now: fmt(p.measured ?? 0) })}</p>
                <label class="fedit-fld ul-fld">
                  <span class="fedit-fld-label">{t('ul.cal.real')}</span>
                  <span class="fedit-num">
                    <input type="text" inputMode="decimal" value={real} autofocus aria-label={t('ul.cal.real')} data-testid="ul-real" placeholder={fmt(p.measured ?? 0)}
                      onInput={(e) => setReal((e.currentTarget as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} />
                    <span class="fedit-unit">mm</span>
                  </span>
                </label>
                <button type="button" class="fedit-card-btn prop-create" data-testid="ul-cal-apply" disabled={!(parseField(real) !== null && parseField(real)! > 0)} onClick={apply}>{t('ul.cal.apply')}</button>
              </>
            ) : null}
            <button type="button" class="fedit-card-btn" data-testid="ul-cal-cancel" onClick={p.onCalibrateCancel}>{t('ul.cal.cancel')}</button>
          </div>
        ) : (
          <>
            {isStdPlaneUnderlay(u.sketch) ? (
              <label class="fedit-fld ul-fld" data-path="plane">
                <span class="fedit-fld-label">{t('ul.plane')}</span>
                <select value={u.sketch} aria-label={t('ul.plane')} data-testid="ul-plane" disabled={u.locked}
                  onChange={(e) => p.onChange({ sketch: (e.currentTarget as HTMLSelectElement).value as StdUnderlayPlane })}>
                  {viewPlaneIds().includes(u.sketch as StdUnderlayPlane) ? null : <option value={u.sketch}>{t('ul.plane.otherAxes', { name: planeLabel(u.sketch) })}</option>}
                  {viewPlaneIds().map((id) => <option key={id} value={id}>{planeLabel(id)}</option>)}
                </select>
              </label>
            ) : null}
            {num('w', t('ul.width'), 'mm', true)}
            {num('x', t('ul.x'), 'mm')}
            {num('y', t('ul.y'), 'mm')}
            {num('rot', t('ul.rot'), '°')}
            <label class="fedit-fld ul-fld" data-path="opacity">
              <span class="fedit-fld-label">{t('ul.opacity')}</span>
              <span class="fedit-num">
                <input type="range" min="5" max="100" step="5" value={Math.round(u.opacity * 100)} aria-label={t('ul.opacity')} data-testid="ul-opacity"
                  onChange={(e) => p.onChange({ opacity: Number((e.currentTarget as HTMLInputElement).value) / 100 })} />
                <span class="fedit-unit">{Math.round(u.opacity * 100)}%</span>
              </span>
            </label>
            <div class="fedit-actions">
              <button type="button" class="btn" data-testid="ul-ground" disabled={u.locked || onGround(u.sketch)} title={onGround(u.sketch) ? t('ul.ground.flat') : t('ul.ground.tip')} onClick={() => p.onChange({ y: Math.round((heightOf(u) / 2) * 1000) / 1000 })}>{t('ul.ground')}</button>
              <button type="button" class="btn" data-testid="ul-centre" disabled={u.locked} title={t('ul.centre.tip')} onClick={() => p.onChange({ x: 0, y: 0 })}>{t('ul.centre')}</button>
            </div>
            <label class="fedit-fld bool" data-path="visible">
              <input type="checkbox" checked={u.visible} data-testid="ul-visible" aria-label={t('ul.show')} onChange={(e) => p.onChange({ visible: (e.currentTarget as HTMLInputElement).checked })} />
              <span class="fedit-fld-label">{t('ul.show')}</span>
            </label>
            <label class="fedit-fld bool" data-path="showIn3d">
              <input type="checkbox" checked={u.showIn3d !== false} data-testid="ul-show3d" aria-label={t('ul.show3d')} onChange={(e) => p.onChange({ showIn3d: (e.currentTarget as HTMLInputElement).checked })} />
              <span class="fedit-fld-label">{t('ul.show3d')}</span>
            </label>
            <label class="fedit-fld bool" data-path="locked">
              <input type="checkbox" checked={u.locked} data-testid="ul-locked" aria-label={t('ul.lock')} onChange={(e) => p.onChange({ locked: (e.currentTarget as HTMLInputElement).checked })} />
              <span class="fedit-fld-label">{t('ul.lock')}</span>
            </label>
            <div class="fedit-note">{t('ul.note')}</div>
          </>
        )}
      </div>
      {cal ? null : (
        <div class="fedit-footer ul-nav">
          <button type="button" class="btn primary" data-testid="ul-calibrate" disabled={u.locked || !u.visible} title={u.locked ? t('ul.locked.tip') : t('ul.calibrate.tip')} onClick={p.onCalibrate}>{t('ul.calibrate')}</button>
          <button type="button" class="btn" data-testid="ul-replace" onClick={p.onReplace}>{t('ul.replace')}</button>
          <button type="button" class="btn danger" data-testid="ul-remove" onClick={p.onRemove}>{t('ul.remove')}</button>
        </div>
      )}
    </div>
  );
}
