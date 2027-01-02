// Controls that float over the view (the selection strip, the "Sketch on this face" chips) must leave the drag handles, their
// number labels and hover readings free to be seen and grabbed.
import { useLayoutEffect } from 'preact/hooks';
import type { RefObject } from 'preact';
import { overControls } from './SelectionStrip';
import type { ViewBody } from '@kit/viewport';

type Covered = (left: number, top: number, w: number, h: number) => boolean;
interface HandleView { handlesUnder(left: number, top: number, w: number, h: number): boolean; handleDragging?(): boolean; onFrame(fn: () => void): () => void }
const REST_MS = 200;

/** How far to move a control so no handle is under it: aside first, then down; nowhere clear leaves it where it was. */
export function clearShift(box: { left: number; top: number; width: number; height: number }, area: { left: number; top: number; right: number; bottom: number }, covered: Covered): { x: number; y: number } {
  const dx = [0, -box.width, box.width, -box.width * 2, box.width * 2], dy = [0, box.height + 8, (box.height + 8) * 2, (box.height + 8) * 3];
  for (const y of dy) for (const x of dx) {
    const left = box.left + x, top = box.top + y;
    if (left >= area.left && left + box.width <= area.right && top + box.height <= area.bottom && !covered(left, top, box.width, box.height)) return { x, y };
  }
  return { x: 0, y: 0 };
}

/** Is anything but the drawing under this box: a panel, a bar, the view cube? `stack` lists what is at a point, topmost first. */
export function underSomething(self: Element, left: number, top: number, w: number, h: number, stack: (x: number, y: number) => Element[]): boolean {
  return [left + 2, left + w / 2, left + w - 2].some((x) => {
    const hit = stack(x, top + h / 2).find((n) => !self.contains(n));
    return !!hit && (hit.tagName !== 'CANVAS' || hit.classList.contains('viewcube'));
  });
}

/** Keeps `ref`'s element off the handles: looked at once the camera (or the handles) have rested. */
export function useKeepClear(ref: RefObject<HTMLElement>, view: () => HandleView | null): void {
  useLayoutEffect(() => {
    const vp = view();
    if (!vp) return;
    const settle = (): void => {
      const el = ref.current, region = el?.parentElement;
      if (!el || !region || vp.handleDragging?.()) return;   // nothing hops about under a pull
      const side = region.getBoundingClientRect(), view = (el.closest('#vp') ?? region).getBoundingClientRect();
      const taken: Covered = (l, t, w, h) => vp.handlesUnder(l, t, w, h) || underSomething(el, l, t, w, h, (x, y) => document.elementsFromPoint?.(x, y) ?? []);
      const now = el.getBoundingClientRect();
      if ((el.style.translate || el.style.marginTop) && now.left >= side.left && now.left + now.width <= side.right && !taken(now.left, now.top, now.width, now.height)) return;
      el.style.translate = ''; el.style.removeProperty('margin-top');   // measured from where the stylesheet puts it
      // an overlay region clips what leaves it: sideways stays inside the region, downwards takes up room so the region grows
      const s = clearShift(el.getBoundingClientRect(), { left: side.left, right: side.right, top: view.top, bottom: view.bottom }, taken);
      if (s.x) el.style.translate = `${Math.round(s.x)}px 0px`;
      if (s.y) el.style.setProperty('margin-top', `${Math.round(s.y)}px`, 'important');
    };
    let rest = setTimeout(settle, REST_MS);
    const off = vp.onFrame(() => { clearTimeout(rest); rest = setTimeout(settle, REST_MS); });
    return () => { off(); clearTimeout(rest); };
  });
}

/** What the selection strip is told about the view for a pick made at `pick`. */
export function stripHandles(view: () => (HandleView & { handleDragging(): boolean }) | null, pick: { x: number; y: number; box: DOMRect }, onGrab: () => void) {
  return {
    pick, bounds: pick.box, onGrab,
    // the page is asked first: sampling the handles is the dear part, and a crowded screen asks about many spots
    covered: (l: number, t: number, w: number, h: number): boolean => overControls(l, t, w, h)
      || underSomething(document.querySelector('.sel-strip') ?? document.createElement('div'), l, t, w, h, (x, y) => document.elementsFromPoint?.(x, y) ?? [])
      || (view()?.handlesUnder(l, t, w, h) ?? false),
    dragging: (): boolean => view()?.handleDragging() ?? false,
    onFrame: (fn: () => void): (() => void) => view()?.onFrame(fn) ?? (() => {}),
  };
}

/** A rebuilt body has nothing marked on it, so the selection goes back on with it. */
export function showBody(view: { setBody(body: ViewBody | null): void; setHighlight(names: string[]): void } | null | undefined, body: ViewBody | null, marked: string[]): void {
  view?.setBody(body);
  view?.setHighlight(marked);
}
