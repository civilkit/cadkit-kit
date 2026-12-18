// The strip of tools beside a selection (Shapr3D's selection-aware toolbar): a few buttons for what is picked, shown next to
// where the pick was made. It has no behaviour of its own: a button runs the registry command, like the right-click menu.
import type { MenuItem } from './menuModel';
import { t } from './i18n';

export const STRIP_GAP = 18;

/** Where the strip goes for a pick at (x, y) in the window: just below the pointer, starting a little left of it; slid left as far
 *  as the canvas edge needs, and above the pointer when there is no room below. */
export function stripPlace(x: number, y: number, w: number, h: number, bounds: { left: number; top: number; right: number; bottom: number }): { left: number; top: number } {
  const left = Math.max(bounds.left + 8, Math.min(x - 24, bounds.right - 8 - w));
  let top = y + STRIP_GAP;
  if (top + h > bounds.bottom - 8) top = Math.max(bounds.top + 8, y - STRIP_GAP - h);
  return { left, top };
}

export function SelectionStrip(p: { items: MenuItem[]; left: number; top: number; onRun(id: string): void }) {
  if (!p.items.length) return null;
  return (
    <div class="sel-strip" role="toolbar" aria-label={t('strip.label')} style={{ left: `${p.left}px`, top: `${p.top}px` }}
      onPointerDown={(e) => e.stopPropagation()}>
      {p.items.map((i) => (
        <button key={i.id} type="button" class={'sel-strip-btn' + (i.id === 'isolate' ? ' iso' : '')} data-cmd={i.id}
          title={i.keys ? `${i.label} (${i.keys})` : i.label} onClick={() => p.onRun(i.id)}>{i.label}</button>
      ))}
    </div>
  );
}
