import type { JSX } from 'preact';
import { t } from './i18n';
import { PAD_LABEL, PAD_ROWS, keyEnabled, type PadKey, type PadMode } from './numpad';

/** The pad itself: docked at the bottom of the screen while a value field has the focus. A key acts on pointer down and keeps the focus in the field (a click would let the field lose it first). */
export function NumPad(p: { text: string; label?: string; mode: PadMode; next: boolean; onKey(k: PadKey): void }): JSX.Element {
  const label = (k: PadKey): string => k === 'formula' ? t('expr.pad.formula', undefined, 'abc') : k === 'enter' ? (p.next ? t('expr.pad.next', undefined, 'Next') : t('expr.pad.done', undefined, 'Done')) : PAD_LABEL[k] ?? k;
  return (
    <div class="numpad" role="group" aria-label={t('expr.pad.label', undefined, 'Number pad')} data-testid="numpad" onMouseDown={(e) => e.preventDefault()} onTouchStart={(e) => { if (e.cancelable) e.preventDefault(); }}>
      {/* the pad covers the sheet the field is in on a phone: it shows the field's name and what has been typed itself */}
      <div class="np-show" data-testid="numpad-show"><span class="np-name">{p.label ?? ''}</span><span class="np-val">{p.text || '\u00a0'}</span></div>
      {PAD_ROWS.map((row, i) => (
        <div class="np-row" key={i}>
          {row.map((k) => {
            const on = keyEnabled(k, p.mode, p.text);
            return (
              <button key={k} type="button" tabIndex={-1} class={'np-key' + (k === 'enter' ? ' np-enter' : /^[0-9.]$/.test(k) ? ' np-num' : ' np-fn')} data-key={k} aria-label={k === 'del' ? t('expr.pad.back', undefined, 'Delete') : undefined}
                disabled={!on} onPointerDown={(e) => { e.preventDefault(); if (on) p.onKey(k); }}>{label(k)}</button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
