import { useEffect } from 'preact/hooks';

/** A press that moves less than this (CSS px) is a click or tap; more is an orbit, pan or scroll and leaves the panels open. */
export const TAP_PX = 5;
export const isTap = (a: { x: number; y: number }, b: { x: number; y: number }): boolean => Math.hypot(b.x - a.x, b.y - a.y) < TAP_PX;

/** The things that belong to the view controls: a press on them never counts as a tap on empty space. */
export const VIEW_CONTROLS = '.view-rail, .view-menu, .rail-fly, .display-pop, .display-menu';

/** While `active`, a click or tap (not a drag) on the viewport that is not on the view controls calls `onTap`. A click on the model counts too: it selects as before and also closes the popovers. */
export function useViewportTap(active: boolean, onTap: () => void): void {
  useEffect(() => {
    if (!active) return;
    let start: { id: number; x: number; y: number } | null = null;
    const down = (e: PointerEvent): void => {
      const t = e.target as Element | null;
      start = t && t.closest && t.closest('#vp') && !t.closest(VIEW_CONTROLS) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    };
    const up = (e: PointerEvent): void => {
      const s = start; start = null;
      if (s && s.id === e.pointerId && isTap(s, { x: e.clientX, y: e.clientY })) onTap();
    };
    const cancel = (): void => { start = null; };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', cancel, true); };
  }, [active, onTap]);
}
