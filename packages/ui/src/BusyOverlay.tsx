import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';

/** "Rebuilding model... 1.8 s [Cancel]" panel for slow work. Hidden for quick work (shown only after `delayMs`). */
export function BusyOverlay(p: { busy: boolean; onCancel(): void; delayMs?: number; /** Replaces the "Rebuilding model" line (an import says what it is reading and how far it is). */ label?: string; /** A bar under the text: 0..1 for how far, null for a moving one (the work gives no count); left out, no bar. */ fraction?: number | null; /** With a label: add the seconds since the work started, so a long step shows that it is still going. */ showElapsed?: boolean; /** False when the work cannot be stopped (the Cancel button is left out). */ cancelable?: boolean; /** With a label: `m:ss` since this time (epoch ms) instead of the seconds since the overlay appeared, so one clock covers work done in several steps. */ since?: number; /** A quieter second line under the text (what to expect from a long job). */ hint?: string }): JSX.Element | null {
  const delay = p.delayMs ?? 400;
  const [elapsed, setElapsed] = useState<number | null>(null);   // ms since the work started, once visible
  useEffect(() => {
    if (!p.busy) { setElapsed(null); return; }
    const t0 = Date.now();
    let tick: ReturnType<typeof setInterval> | undefined;
    const show = setTimeout(() => {
      setElapsed(Date.now() - t0);
      tick = setInterval(() => setElapsed(Date.now() - t0), 100);
    }, delay);
    return () => { clearTimeout(show); if (tick) clearInterval(tick); };
  }, [p.busy, delay]);
  if (!p.busy || elapsed === null) return null;
  const clock = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0'); return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`; };
  const text = p.label ? (p.showElapsed ? (p.since !== undefined ? `${p.label} (${clock(Date.now() - p.since)})` : `${p.label} ${Math.floor(elapsed / 1000)} s`) : p.label) : t('ui.busy.rebuilding', { seconds: (elapsed / 1000).toFixed(1) });
  return (
    <div class="busy-overlay" role="status">
      <span class="busy-spin" aria-hidden="true" />
      <span>{text}</span>
      {p.cancelable === false ? null : <button class="busy-cancel" onClick={p.onCancel}>{t('ui.cancel')}</button>}
      {p.hint ? <span class="busy-hint">{p.hint}</span> : null}
      {p.fraction === undefined ? null : <span class={`busy-bar${p.fraction === null ? ' moving' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.fraction === null ? undefined : Math.round(p.fraction * 100)}><i style={p.fraction === null ? undefined : { width: `${Math.round(p.fraction * 100)}%` }} /></span>}
    </div>
  );
}
