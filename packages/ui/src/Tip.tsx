import { cloneElement, render, type VNode } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

export type TipSide = 'top' | 'bottom' | 'left' | 'right';
const GAP = 7, EDGE = 4, TOUCH_MS = 2200;
let seq = 0;
// Input modality: a focus tip is for the keyboard only. A mouse or touch press switches it off; Tab and the arrow keys switch it on; Escape switches it off
// (focus that returns to a button after a menu closes must not pop a tip). It starts on, so a page that has seen no input still tips on focus.
let keyboard = true;
if (typeof document !== 'undefined') {
  const NAV = /^(Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End)$/;
  document.addEventListener('keydown', (e) => { if (NAV.test(e.key)) keyboard = true; else if (e.key === 'Escape') keyboard = false; }, true);
  document.addEventListener('pointerdown', () => { keyboard = false; }, true);
  document.addEventListener('mousedown', () => { keyboard = false; }, true);
  document.addEventListener('touchstart', () => { keyboard = false; }, true);
}
/** The one tip on screen: opening another removes it. */
let current: (() => void) | null = null;

/** Where a tooltip of size w x h goes next to the anchor rect: the preferred side if it fits, then the opposite,
 *  then the other two, else the preferred side pushed back inside the viewport. Exported for tests. */
type Rect = { left: number; top: number; right: number; bottom: number };
const hits = (x: number, y: number, w: number, h: number, r: Rect) => x < r.right && x + w > r.left && y < r.bottom && y + h > r.top;
/** Open flyouts, menus and panels a tip must never cover (the rail's Layers flyout, the view menu, the Display panel, the left column). */
export const TIP_AVOID = '.rail-fly, .view-menu, .dm-tabs, [data-tip-avoid]';

type Placed = { x: number; y: number; side: TipSide };
export function placeTip(a: Rect, w: number, h: number, vw: number, vh: number, prefer: TipSide): Placed;
export function placeTip(a: Rect, w: number, h: number, vw: number, vh: number, prefer: TipSide, avoid: Rect[]): Placed | null;
export function placeTip(a: Rect, w: number, h: number, vw: number, vh: number, prefer: TipSide, avoid: Rect[] = []): Placed | null {
  const at = (s: TipSide) => {
    const cx = (a.left + a.right) / 2 - w / 2, cy = (a.top + a.bottom) / 2 - h / 2;
    return s === 'bottom' ? { x: cx, y: a.bottom + GAP } : s === 'top' ? { x: cx, y: a.top - GAP - h }
      : s === 'right' ? { x: a.right + GAP, y: cy } : { x: a.left - GAP - w, y: cy };
  };
  const opposite: Record<TipSide, TipSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const order: TipSide[] = [prefer, opposite[prefer], ...(['bottom', 'top', 'right', 'left'] as TipSide[]).filter((s) => s !== prefer && s !== opposite[prefer])];
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, vw - w - EDGE));
  const clampY = (y: number) => Math.max(EDGE, Math.min(y, vh - h - EDGE));
  for (const s of order) {
    const p = at(s);
    const fits = p.x >= EDGE && p.y >= EDGE && p.x + w <= vw - EDGE && p.y + h <= vh - EDGE;
    const vertical = s === 'top' || s === 'bottom';
    // Along the side the tip may slide to stay inside the viewport; across it, it must fit.
    const acrossOk = vertical ? p.y >= EDGE && p.y + h <= vh - EDGE : p.x >= EDGE && p.x + w <= vw - EDGE;
    const q = { x: clampX(p.x), y: clampY(p.y) };
    if ((fits || acrossOk) && !avoid.some((r) => hits(q.x, q.y, w, h, r))) return { ...q, side: s };
  }
  if (avoid.length) return null;                                  // nowhere clear of an open flyout: no tip rather than one on top of it
  const p = at(prefer);
  return { x: clampX(p.x), y: clampY(p.y), side: prefer };
}

/** Wraps one button (or any focusable element) and shows `label` at once on pointer-enter and keyboard focus, with
 *  the shortcut as a small badge. It hides on leave, blur and Escape, flips to stay inside the viewport, and on touch
 *  appears on tap or long press and goes away by itself. The tooltip is drawn on the page body so a scrolling or
 *  blurred toolbar cannot clip it; the child gets aria-describedby while it shows. */
export function Tip(p: { label: string; keys?: string; hint?: string; side?: TipSide; /** ms the pointer must rest on the button before a mouse tip shows (a row of small buttons: sweeping across them must not flash a tip over each neighbour); keyboard focus and touch are not delayed */ delay?: number; children: VNode }): VNode {
  const [id] = useState(() => 'tip-' + ++seq);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [touch, setTouch] = useState(false);
  const clicked = useRef(false);
  const timers = useRef<{ press?: ReturnType<typeof setTimeout>; hide?: ReturnType<typeof setTimeout>; rest?: ReturnType<typeof setTimeout> }>({});
  const open = (((p.children.props ?? {}) as Record<string, unknown>)['aria-expanded'] ?? false) === true || ((p.children.props ?? {}) as Record<string, unknown>)['aria-expanded'] === 'true';   // its own flyout, menu or panel is open: the tip would only sit on it
  const shown = !!p.label && !open && (hover || focus || touch);

  const hideAll = () => { setHover(false); setFocus(false); setTouch(false); };
  useEffect(() => () => { clearTimeout(timers.current.press); clearTimeout(timers.current.hide); clearTimeout(timers.current.rest); }, []);

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideAll(); };
    const onDown = (e: Event) => { if (touch && anchor && !anchor.contains(e.target as Node)) hideAll(); };
    // a disabled button gets no pointerleave from the browser: a tip opened while it was still enabled (the command ran and switched itself off under the pointer)
    // would stay for good. A pointer that is no longer over the anchor, or an anchor that left the page, closes it.
    const onMove = (e: PointerEvent) => {
      if (!hover || touch) return;
      const r = anchor?.getBoundingClientRect();
      if (!anchor || !anchor.isConnected || !r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) setHover(false);
    };
    // a press anywhere ends a mouse tip (the click is the answer to it); a touch tip ends on a press outside its button
    const onPress = () => { if (!touch) hideAll(); };
    const away = () => hideAll();
    const gone = setInterval(() => { if (!anchor || !anchor.isConnected || (anchor as HTMLButtonElement).disabled) hideAll(); }, 200);
    if (current && current !== hideAll) current();                    // only one tip at a time
    current = hideAll;
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('scroll', away, true);
    window.addEventListener('blur', away);
    return () => {
      clearInterval(gone); if (current === hideAll) current = null;
      document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('pointerdown', onPress, true); document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('scroll', away, true); window.removeEventListener('blur', away);
    };
  }, [shown, touch, anchor, hover]);

  // The bubble is rendered into a host element on the page body (a hand-made portal: preact/compat would also remap
  // focus and change events), so a scrolling or blurred toolbar cannot clip it. Positioned right after it is drawn.
  const host = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!shown || !anchor) return;
    const h = (host.current ??= document.createElement('div'));
    document.body.appendChild(h);
    render(
      <div id={id} role="tooltip" class="tip" style={{ visibility: 'hidden' }}>
        <span class="tip-label">{p.label}</span>
        {p.keys ? <kbd class="tip-key">{p.keys}</kbd> : null}
        {p.hint ? <span class="tip-hint">{p.hint}</span> : null}
      </div>, h);
    const el = h.firstElementChild as HTMLElement;
    const avoid = [...document.querySelectorAll(TIP_AVOID)].filter((n) => !n.contains(anchor)).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    const pos = placeTip(anchor.getBoundingClientRect(), el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight, p.side ?? 'bottom', avoid);
    if (!pos) { el.style.display = 'none'; return () => { render(null, h); h.remove(); }; }
    el.style.left = pos.x + 'px'; el.style.top = pos.y + 'px'; el.setAttribute('data-side', pos.side);
    el.style.visibility = 'visible';
    return () => { render(null, h); h.remove(); };
  }, [shown, anchor, p.label, p.keys, p.hint, p.side, id]);

  const child = p.children;
  const cp = (child.props ?? {}) as Record<string, (e: Event) => void> & Record<string, unknown>;
  const call = (name: string, e: Event) => { const f = cp[name]; if (typeof f === 'function') f(e); };
  const showTouch = (el: HTMLElement) => {
    setAnchor(el); setTouch(true);
    clearTimeout(timers.current.hide);
    timers.current.hide = setTimeout(() => setTouch(false), TOUCH_MS);
  };

  const handlers = {
    onPointerEnter: (e: PointerEvent) => {
      call('onPointerEnter', e);
      const el = e.currentTarget as HTMLElement;
      if (e.pointerType === 'touch') showTouch(el);
      else { setAnchor(el); clearTimeout(timers.current.rest); if (p.delay) timers.current.rest = setTimeout(() => setHover(true), p.delay); else setHover(true); }
    },
    onPointerLeave: (e: PointerEvent) => { call('onPointerLeave', e); clearTimeout(timers.current.rest); if (e.pointerType !== 'touch') { setHover(false); setFocus(false); } },   // the pointer leaving ends the tip even while the button has the focus
    onPointerDown: (e: PointerEvent) => {
      call('onPointerDown', e);
      clicked.current = true;                                           // a focus that follows is from the click, not the keyboard
      if (e.pointerType === 'touch') {
        const el = e.currentTarget as HTMLElement;
        clearTimeout(timers.current.press);
        timers.current.press = setTimeout(() => showTouch(el), 450);   // long press
      }
    },
    onPointerUp: (e: PointerEvent) => { call('onPointerUp', e); clearTimeout(timers.current.press); },
    onPointerCancel: (e: PointerEvent) => { call('onPointerCancel', e); clearTimeout(timers.current.press); },
    onFocus: (e: FocusEvent) => { call('onFocus', e); const el = e.currentTarget as HTMLElement; if (!clicked.current && keyboard) { setAnchor(el); setFocus(true); } },
    onBlur: (e: FocusEvent) => { call('onBlur', e); clicked.current = false; setFocus(false); },
  };
  const described = shown ? { 'aria-describedby': id } : {};
  return cloneElement(child, { ...handlers, ...described });
}
