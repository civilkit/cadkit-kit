// The strip of tools beside a selection (Shapr3D's selection-aware toolbar): a few buttons for what is picked, shown next to
// where the pick was made. It has no behaviour of its own: a button runs the registry command, like the right-click menu.
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { MenuItem } from './menuModel';
import { t } from './i18n';

export const STRIP_GAP = 18;
const REST_MS = 200;

/** Where the strip goes for a pick at (x, y) in the window: just below the pointer, starting a little left of it; slid left as far
 *  as the canvas edge needs, and above the pointer when there is no room below. */
export function stripPlace(x: number, y: number, w: number, h: number, bounds: { left: number; top: number; right: number; bottom: number }): { left: number; top: number } {
  const left = Math.max(bounds.left + 8, Math.min(x - 24, bounds.right - 8 - w));
  let top = y + STRIP_GAP;
  if (top + h > bounds.bottom - 8) top = Math.max(bounds.top + 8, y - STRIP_GAP - h);
  return { left, top };
}

/** The strip's place moved off any drag handle: above the pick or further off it, then the same heights to either side; where it
 *  was if nowhere is clear. */
export function clearOf(at: { left: number; top: number }, size: { w: number; h: number }, pick: { x: number; y: number }, bounds: { left?: number; top: number; right?: number; bottom: number },
  covered: (left: number, top: number, w: number, h: number) => boolean): { left: number; top: number } {
  const tops = [at.top, pick.y - STRIP_GAP - size.h, ...[60, 120, 180].flatMap((k) => [pick.y + STRIP_GAP + k, pick.y - STRIP_GAP - size.h - k])]
    .filter((y, i) => i === 0 || (y >= bounds.top + 8 && y + size.h <= bounds.bottom - 8));
  const aside = [-0.5, 0.5, -1, 1, -1.5, 1.5].map((k) => at.left + k * size.w)
    .filter((x) => x >= (bounds.left ?? -Infinity) + 8 && x + size.w <= (bounds.right ?? Infinity) - 8);
  for (const left of [at.left, ...aside]) {
    const top = tops.find((y) => !covered(left, y, size.w, size.h));
    if (top !== undefined) return left === at.left && top === at.top ? at : { left, top };
  }
  // a crowded (short) screen: look closer, nearest first
  const near: { left: number; top: number; d: number }[] = [];
  for (let dx = -480; dx <= 480; dx += 32) for (let dy = -160; dy <= 160; dy += 20) {
    const left = at.left + dx, top = at.top + dy;
    if (left >= (bounds.left ?? -Infinity) + 8 && left + size.w <= (bounds.right ?? Infinity) - 8 && top >= bounds.top + 8 && top + size.h <= bounds.bottom - 8) near.push({ left, top, d: Math.abs(dx) + 2 * Math.abs(dy) });
  }
  const free = near.sort((a, b) => a.d - b.d).find((s) => !covered(s.left, s.top, size.w, size.h));
  return free ? { left: free.left, top: free.top } : at;
}

/** Is the view cube, or a button that sits on the view, under this box of the window? The strip must not lie over those either. */
export function overControls(left: number, top: number, w: number, h: number): boolean {
  return [...document.querySelectorAll('#vp .viewcube, #vp button:not(.sel-strip-btn)')].some((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.left < left + w && r.right > left && r.top < top + h && r.bottom > top;
  });
}

/** `handles`: where the drag handles are; they can appear after the strip does, so it is checked again on each frame. */
export function SelectionStrip(p: { items: MenuItem[]; left: number; top: number; onRun(id: string): void; handles?: { covered(left: number, top: number, w: number, h: number): boolean; onFrame(fn: () => void): () => void; pick: { x: number; y: number }; bounds: { left?: number; top: number; right?: number; bottom: number }; dragging?(): boolean; /** a handle is being pulled: the strip goes */ onGrab?(): void } }) {
  const el = useRef<HTMLDivElement>(null);
  const now = useRef(p); now.current = p;
  // where the strip sits for this pick: kept while it stays clear, so it does not hop as the camera moves
  const spot = useRef<{ pick: string; left: number; top: number } | null>(null);
  const showAt = useRef(0);
  useLayoutEffect(() => {
    const box = el.current, { handles, left, top } = now.current;
    // the same element serves a strip without handles (a region): nothing of the waiting or the moving stays on it
    if (box && !handles) { spot.current = null; Object.assign(box.style, { visibility: '', left: `${left}px`, top: `${top}px` }); }
    if (!box || !handles) return;
    const put = (): void => { box.style.left = `${spot.current!.left}px`; box.style.top = `${spot.current!.top}px`; };
    const settle = (): void => {
      const size = { w: box.offsetWidth, h: box.offsetHeight }, s = spot.current!;
      if (!now.current.handles!.covered(s.left, s.top, size.w, size.h)) return;
      Object.assign(s, clearOf({ left, top }, size, handles.pick, handles.bounds, now.current.handles!.covered));
      put();
    };
    const pick = `${left},${top}`, fresh = spot.current?.pick !== pick;
    if (fresh) spot.current = { pick, left, top };
    put();
    // the handles arrive a moment after the pick: a new strip waits for them, unseen, rather than show and then jump
    if (fresh) { box.style.visibility = 'hidden'; showAt.current = Date.now() + REST_MS; settle(); }
    const show = box.style.visibility === 'hidden' ? setTimeout(() => { settle(); box.style.visibility = ''; }, Math.max(0, showAt.current - Date.now())) : undefined;   // re-renders do not restart the wait
    // handles that appear or move are looked at once the camera has rested
    let rest: ReturnType<typeof setTimeout> | undefined;
    const off = handles.onFrame(() => { if (now.current.handles!.dragging?.()) now.current.handles!.onGrab?.(); clearTimeout(rest); rest = setTimeout(settle, REST_MS); });
    rest = setTimeout(settle, REST_MS);
    return () => { off(); clearTimeout(rest); clearTimeout(show); };
  });
  if (!p.items.length) return null;
  return (
    <div ref={el} class="sel-strip" role="toolbar" aria-label={t('strip.label')} style={{ left: `${p.left}px`, top: `${p.top}px` }}
      onPointerDown={(e) => e.stopPropagation()}>
      {p.items.map((i) => (
        <button key={i.id} type="button" class={'sel-strip-btn' + (i.id === 'isolate' ? ' iso' : '')} data-cmd={i.id}
          title={i.keys ? `${i.label} (${i.keys})` : i.label} onClick={() => p.onRun(i.id)}>{i.label}</button>
      ))}
    </div>
  );
}
