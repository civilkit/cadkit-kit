import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { FaceDot, HistoryEntry } from './faceHistory';
import { t } from './i18n';

/** Where a dot is on screen right now (client pixels) and whether to draw it (it faces the camera); null = hide. */
export type PlaceFn = (dot: FaceDot) => { x: number; y: number; show: boolean } | null;

/** Small numbered dots on the faces that more than their own feature acted on. Positions are set straight on the elements after every viewport frame (no re-render while the camera moves).
 *  A click or a right click opens the history popover; the dots are real buttons, so Tab reaches them and Enter opens one. */
export function FaceDots(p: { dots: FaceDot[]; place: PlaceFn; subscribe(fn: () => void): () => void; onOpen(face: string, x: number, y: number): void; featureName(face: string): string }): JSX.Element | null {
  const root = useRef<HTMLDivElement>(null);
  const place = useRef(p.place); place.current = p.place;
  const dots = useRef(p.dots); dots.current = p.dots;
  const update = (): void => {
    const el = root.current;
    if (!el) return;
    const base = el.getBoundingClientRect();
    el.querySelectorAll<HTMLElement>('[data-face]').forEach((b, i) => {
      const d = dots.current[i];
      const pos = d ? place.current(d) : null;
      if (!pos || !pos.show) { b.style.display = 'none'; return; }
      b.style.display = '';
      b.style.transform = `translate(${Math.round(pos.x - base.left)}px, ${Math.round(pos.y - base.top)}px) translate(-50%, -50%)`;
    });
  };
  useLayoutEffect(update, [p.dots, p.place]);
  useEffect(() => p.subscribe(update), [p.subscribe]);
  if (!p.dots.length) return null;
  return (
    <div class="fh-dots" ref={root} data-testid="face-dots">
      {p.dots.map((d) => (
        <button type="button" key={d.face} class="fh-dot" data-face={d.face} aria-haspopup="dialog" title={t('fh.dot.tip', { face: d.face, n: d.count })} aria-label={t('fh.dot.tip', { face: d.face, n: d.count })}
          onClick={(e) => { e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); p.onOpen(d.face, r.left + r.width / 2, r.top + r.height / 2); }}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); p.onOpen(d.face, e.clientX, e.clientY); }}>{d.count}</button>
      ))}
    </div>
  );
}

/** The list of features that touched one face, in document order, each a button that opens that feature in its editor. Read only: nothing here changes the part. */
export function FaceHistoryPopover(p: { face: string; entries: HistoryEntry[]; x: number; y: number; kindLabel(type: string): string; onJump(id: string): void; onClose(): void }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); p.onClose(); } };
    const down = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) p.onClose(); };
    addEventListener('keydown', key, true); addEventListener('pointerdown', down, true);
    box.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    return () => { removeEventListener('keydown', key, true); removeEventListener('pointerdown', down, true); };
  }, []);
  const w = typeof innerWidth === 'number' && innerWidth > 0 ? innerWidth : 1280, h = typeof innerHeight === 'number' && innerHeight > 0 ? innerHeight : 800;
  const left = Math.min(Math.max(8, p.x + 12), w - 300), top = Math.min(Math.max(8, p.y + 12), h - 40 - 34 * Math.min(p.entries.length, 8));
  return (
    <div class="fh-pop" ref={box} role="dialog" aria-label={t('fh.title', { face: p.face })} data-testid="face-history" style={{ left: left + 'px', top: top + 'px' }}>
      <div class="fh-head"><b>{t('fh.title', { face: p.face })}</b><button type="button" class="fh-x" aria-label={t('fh.close')} title={t('fh.close')} onClick={p.onClose}>{'×'}</button></div>
      <ol class="fh-list">
        {p.entries.map((e, i) => (
          <li key={e.id}>
            <button type="button" class={'fh-item' + (e.suppressed ? ' sup' : '')} data-feature={e.id} title={t('fh.open', { name: e.name ?? p.kindLabel(e.type) })} onClick={() => { p.onJump(e.id); p.onClose(); }}>
              <span class="fh-n">{i + 1}</span>
              <span class="fh-name">{e.name ?? p.kindLabel(e.type)}</span>
              <span class="fh-id">{e.id}</span>
              <span class={'fh-role ' + e.role}>{e.role === 'created' ? t('fh.created') : t('fh.used')}</span>
              {e.suppressed ? <span class="fh-role">{t('fh.suppressed')}</span> : null}
            </button>
          </li>
        ))}
      </ol>
      <div class="fh-note">{t('fh.note')}</div>
    </div>
  );
}
