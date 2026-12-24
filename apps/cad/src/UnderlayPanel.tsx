// The panel of the picture on the open sketch: where it is, how big, how see-through, and Calibrate (two points of the picture and the real
// distance between them, which sets its true size). Pure UI: main.tsx keeps the record, runs the clicks and draws the picture.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { ButtonRow, CheckField, EditorSection, ExprInput, FieldRow, Icon, Note, evalExpr, parseFieldText, useScope } from '@kit/ui';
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

/** A number box (unit inside, an expression or a variable works and is evaluated when the value is taken) that applies on Enter or when it is left,
 *  so each edit is one undo step, not one per keystroke. A value it cannot take (junk, or not above 0 where `positive`) puts the old one back. */
function UlNum(p: { name: string; label: string; unit: string; value: number; positive?: boolean; disabled?: boolean; onTake(v: number): void }): JSX.Element {
  const scope = useScope();
  const typed = useRef<{ v: number | string; raw: string } | null>(null);   // the last value the box took, and the text it took it from
  const box = useRef<HTMLSpanElement>(null);
  const [seq, setSeq] = useState(0);   // redraw the box with the old value after a refused entry
  const take = (): void => {
    const got = typed.current;
    typed.current = null;
    if (!got) return;
    const n = typeof got.v === 'number' ? got.v : (() => { const r = evalExpr(got.v, scope.values); return r.ok ? r.value : NaN; })();
    if (!Number.isFinite(n) || (p.positive && !(n > 0))) { setSeq((k) => k + 1); return; }
    if (n !== p.value) p.onTake(n);
  };
  return (
    <label class="fedit-fld" data-path={p.name} data-testid={'ul-' + p.name}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-num" ref={box} onBlurCapture={take}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); take(); } }}
        onInput={(e) => { if (typed.current && typed.current.raw !== (e.target as HTMLInputElement).value) typed.current = null; }}>
        <ExprInput key={seq} value={Number(fmt(p.value))} unit={p.unit} label={p.label} disabled={p.disabled}
          onValue={(v) => { typed.current = { v, raw: box.current?.querySelector('input')?.value ?? '' }; }} />
      </span>
    </label>
  );
}

export function UnderlayPanel(p: UnderlayPanelProps): JSX.Element {
  const u = p.u;
  const scope = useScope();
  const [real, setReal] = useState<number | null>(null);
  useEffect(() => { if (p.calibration?.step !== 'dist') setReal(null); }, [p.calibration?.step]);
  const num = (k: 'w' | 'x' | 'y' | 'rot', label: string, unit: string, positive = false): JSX.Element => (
    <UlNum name={k} label={label} unit={unit} value={u[k]} positive={positive} disabled={u.locked} onTake={(v) => p.onChange({ [k]: v })} />
  );
  const cal = p.calibration;
  const apply = (v = real): void => { if (v !== null && v > 0) p.onCalibrateApply(v); };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault(); e.stopPropagation();
    if (cal) p.onCalibrateCancel(); else p.onClose();
  };
  return (
    <section class="fedit panel-card underlay-panel" data-testid="ul-panel" data-panel="ul-panel" role="group" aria-label={t('ul.title')} onKeyDown={onKey} style={p.left !== undefined ? { left: p.left } : undefined}>
      <div class="fedit-head">
        <Icon name="sketch-underlay" size={22} class="fedit-icon" />
        <div class="fedit-title">{t('ul.title')}</div>
        <button type="button" class="fedit-cancel" data-act="close" onClick={p.onClose} title={t('ul.close')} aria-label={t('ul.close')}><Icon name="close" size={20} /></button>
      </div>
      <div class="ul-body">
        <div class="ul-name" data-testid="ul-name" title={u.name}>{u.name}</div>
        {cal ? (
          <EditorSection id="ul.calibrate" title={t('ul.cal.title')} help={t('ul.calibrate.tip')}>
            <div data-testid="ul-cal" role="status">
              <Note id="cal-step">{cal.step === 'a' ? t('ul.cal.a') : cal.step === 'b' ? t('ul.cal.b') : t('ul.cal.dist', { now: fmt(p.measured ?? 0) })}</Note>
              {cal.step === 'dist' ? (
                <label class="fedit-fld" data-path="real" data-testid="ul-real">
                  <span class="fedit-fld-label">{t('ul.cal.real')}</span>
                  <span class="fedit-num" onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); apply(); } }}
                    onInput={(e) => { if (parseFieldText((e.target as HTMLInputElement).value).kind !== 'number') setReal(null); }}>
                    <ExprInput value={real ?? ''} unit="mm" label={t('ul.cal.real')} onValue={(v) => { const n = typeof v === 'number' ? v : (() => { const r = evalExpr(v, scope.values); return r.ok ? r.value : NaN; })(); setReal(Number.isFinite(n) && n > 0 ? n : null); }} />
                  </span>
                </label>
              ) : null}
            </div>
            <ButtonRow end>
              <button type="button" class="btn ghost" data-testid="ul-cal-cancel" onClick={p.onCalibrateCancel}>{t('ul.cal.cancel')}</button>
              {cal.step === 'dist' ? <button type="button" class="btn primary" data-testid="ul-cal-apply" disabled={!(real !== null && real > 0)} onClick={() => apply()}>{t('ul.cal.apply')}</button> : null}
            </ButtonRow>
          </EditorSection>
        ) : (
          <>
            <EditorSection id="ul.place" title={t('ul.sec.place')} summary={`${fmt(u.w)} mm, ${fmt(u.rot)}°`} help={t('ul.note')}>
              {isStdPlaneUnderlay(u.sketch) ? (
                <label class="fedit-fld" data-path="plane">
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
              <ButtonRow>
                <button type="button" class="btn" data-testid="ul-ground" disabled={u.locked || onGround(u.sketch)} title={onGround(u.sketch) ? t('ul.ground.flat') : t('ul.ground.tip')} onClick={() => p.onChange({ y: Math.round((heightOf(u) / 2) * 1000) / 1000 })}>{t('ul.ground')}</button>
                <button type="button" class="btn" data-testid="ul-centre" disabled={u.locked} title={t('ul.centre.tip')} onClick={() => p.onChange({ x: 0, y: 0 })}>{t('ul.centre')}</button>
              </ButtonRow>
            </EditorSection>
            <EditorSection id="ul.look" title={t('ul.sec.look')} summary={`${Math.round(u.opacity * 100)}%${u.visible ? '' : ', ' + t('ul.hidden')}${u.locked ? ', ' + t('ul.lockedShort') : ''}`}>
              <FieldRow label={t('ul.opacity')} name="opacity">
                <input type="range" class="ul-range" min="5" max="100" step="5" value={Math.round(u.opacity * 100)} aria-label={t('ul.opacity')} data-testid="ul-opacity"
                  onChange={(e) => p.onChange({ opacity: Number((e.currentTarget as HTMLInputElement).value) / 100 })} />
                <span class="ul-pct">{Math.round(u.opacity * 100)}%</span>
              </FieldRow>
              <CheckField name="visible" label={t('ul.show')} value={u.visible} onChange={(v) => p.onChange({ visible: v })} />
              <CheckField name="showIn3d" label={t('ul.show3d')} value={u.showIn3d !== false} onChange={(v) => p.onChange({ showIn3d: v })} />
              <CheckField name="locked" label={t('ul.lock')} value={u.locked} onChange={(v) => p.onChange({ locked: v })} />
            </EditorSection>
          </>
        )}
      </div>
      {cal ? null : (
        <div class="fedit-footer">
          <button type="button" class="btn danger" data-testid="ul-remove" onClick={p.onRemove}>{t('ul.remove')}</button>
          <button type="button" class="btn" data-testid="ul-replace" onClick={p.onReplace}>{t('ul.replace')}</button>
          <button type="button" class="btn primary" data-testid="ul-calibrate" disabled={u.locked || !u.visible} title={u.locked ? t('ul.locked.tip') : !u.visible ? t('ul.hidden.tip') : t('ul.calibrate.tip')} onClick={p.onCalibrate}>{t('ul.calibrate')}</button>
        </div>
      )}
    </section>
  );
}
