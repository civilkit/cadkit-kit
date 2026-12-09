// The pairing code as five boxes: the port, then four groups of four. Upper-cased, moves on by itself when a box is full, Backspace steps back,
// and a paste into any box fills all five (dashes and spaces ignored).
import { useRef } from 'preact/hooks';
import type { JSX } from 'preact';
import { t } from '../i18n';

export const CODE_BOXES = [5, 4, 4, 4, 4] as const;
const clean = (s: string): string => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

/** Pasted text to the five boxes. With dashes or spaces the pieces are taken as they come; without, the last 16 characters are the code and what precedes them is the port. */
export function parsePasted(text: string): string[] {
  const pieces = text.trim().split(/[\s-]+/).map(clean).filter(Boolean);
  if (pieces.length >= 5) return CODE_BOXES.map((n, i) => pieces[i]!.slice(0, n));
  const all = pieces.join('');
  if (all.length > 16) { const port = all.slice(0, all.length - 16), g = all.slice(-16); return [port.slice(0, 5), g.slice(0, 4), g.slice(4, 8), g.slice(8, 12), g.slice(12, 16)]; }
  return CODE_BOXES.map((n, i) => (pieces[i] ?? '').slice(0, n));
}
export const emptyParts = (): string[] => ['', '', '', '', ''];
export const codeComplete = (parts: string[]): boolean => /^\d{2,5}$/.test(parts[0] ?? '') && parts.slice(1).every((p) => p.length === 4);
export const joinCode = (parts: string[]): string => parts.join('-');

export function CodeEntry(p: { parts: string[]; onChange(parts: string[]): void; onSubmit(): void; disabled?: boolean; invalid?: boolean; errorId?: string; autoFocus?: boolean }): JSX.Element {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const focus = (i: number): void => { const el = refs.current[Math.max(0, Math.min(4, i))]; if (el) { el.focus(); el.select(); } };
  const set = (i: number, v: string): void => { const next = [...p.parts]; next[i] = v; p.onChange(next); };
  return (
    <div class="chat-code" role="group" aria-label={t('chat.setup.code')} data-invalid={p.invalid ? 'true' : undefined}>
      {CODE_BOXES.map((n, i) => (
        <>
          {i ? <span class="chat-code-dash" aria-hidden="true">-</span> : null}
          <input key={i} ref={(el) => { refs.current[i] = el; }} class="chat-code-box" data-testid={'chat-code-' + i} type="text" inputMode={i === 0 ? 'numeric' : 'text'} autocomplete="off" autocapitalize="characters" spellcheck={false}
            size={n} disabled={p.disabled} autoFocus={p.autoFocus && i === 0}
            aria-label={t('chat.code.box', { n: i + 1 })} aria-invalid={p.invalid ? 'true' : undefined} aria-describedby={p.invalid ? p.errorId : undefined} value={p.parts[i] ?? ''}
            onPaste={(e) => { const text = e.clipboardData?.getData('text') ?? ''; if (!text) return; e.preventDefault(); const next = parsePasted(text); p.onChange(next); focus(next.findIndex((x, k) => x.length < CODE_BOXES[k]!) < 0 ? 4 : next.findIndex((x, k) => x.length < CODE_BOXES[k]!)); }}
            onInput={(e) => {
              const raw = (e.currentTarget as HTMLInputElement).value;
              const v = (i === 0 ? clean(raw).replace(/\D/g, '') : clean(raw)).slice(0, n);
              set(i, v);
              if (v.length === n && i < 4) focus(i + 1);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              const el = e.currentTarget as HTMLInputElement;
              if (e.key === 'Enter') { e.preventDefault(); p.onSubmit(); }
              else if (e.key === 'Backspace' && el.value === '' && i > 0) { e.preventDefault(); set(i - 1, p.parts[i - 1]!.slice(0, -1)); focus(i - 1); }
              else if (e.key === 'ArrowLeft' && el.selectionStart === 0 && i > 0) { e.preventDefault(); focus(i - 1); }
              else if (e.key === 'ArrowRight' && el.selectionStart === el.value.length && i < 4) { e.preventDefault(); focus(i + 1); }
              else if (e.key === '-' || e.key === ' ') { e.preventDefault(); if (el.value && i < 4) focus(i + 1); }
            }} />
        </>
      ))}
    </div>
  );
}
