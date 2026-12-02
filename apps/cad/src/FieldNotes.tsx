// Small parts for the notes an editor shows beside its fields: a Readout (what the app worked out, as label and value rows), an InfoTip (an (i)
// button that opens a short explanation, so the form is not a wall of grey text) and a FieldWarn (one line, with a warning mark, for what is
// wrong with the numbers just typed). Keyboard: Tab to the button, Enter or Space opens it, Esc closes it; a tap opens it on a phone.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { t } from './i18n';

/** What the app worked out: rows of a label and a value. Rows with an empty value are left out. */
export function Readout(p: { rows: Array<[label: string, value: string]>; testid?: string; tip?: JSX.Element | null }): JSX.Element {
  return (
    <div class="fedit-readout" data-testid={p.testid}>
      <dl class="fedit-ro-list">
        {p.rows.filter(([, v]) => v !== '').map(([k, v]) => <div key={k} class="fedit-ro-row"><dt class="fedit-ro-k">{k}</dt><dd class="fedit-ro-v">{v}</dd></div>)}
      </dl>
      {p.tip ?? null}
    </div>
  );
}

let tipSeq = 0;
/** An (i) button; the text opens under it. Esc, a click elsewhere or the button again closes it. */
export function InfoTip(p: { text: string; label?: string; testid?: string }): JSX.Element {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useRef(`fedit-info-${++tipSeq}`).current;
  useEffect(() => {
    if (!open) return;
    const away = (e: Event): void => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false); };   // from wherever the focus is
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const label = p.label ?? t('info.more');
  return (
    <span class="fedit-info" ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" class="fedit-info-btn" aria-label={label} title={label} aria-expanded={open} aria-controls={open ? id : undefined} aria-describedby={open ? id : undefined} data-testid={p.testid ?? 'info-tip'} onClick={() => setOpen(!open)}>i</button>
      {open ? <span class="fedit-info-text" role="note" id={id}>{p.text}</span> : null}
    </span>
  );
}

/** One line under a field: what is wrong and what to do. */
export function FieldWarn(p: { text: string; testid?: string }): JSX.Element {
  return <div class="fedit-warn" role="status" aria-live="polite" data-testid={p.testid}><span class="fedit-warn-mark" aria-hidden="true">!</span><span>{p.text}</span></div>;
}
