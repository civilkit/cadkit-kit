import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, screen, act } from '@testing-library/preact';
import { Tip, placeTip } from './Tip';

afterEach(() => { cleanup(); vi.useRealTimers(); });

// jsdom has no PointerEvent: give a plain event the pointerType the component reads, and (as Preact does when the
// element has no onpointer* property) name it with the handler's casing, e.g. PointerEnter.
const ptr = (el: Element, type: 'pointerenter' | 'pointerleave' | 'pointerdown', pointerType: string) => act(() => {
  const name = 'on' + type in el ? type : { pointerenter: 'PointerEnter', pointerleave: 'PointerLeave', pointerdown: 'PointerDown' }[type];
  const e = new Event(name, { bubbles: false });
  Object.assign(e, { pointerType });
  el.dispatchEvent(e);
});

const setup = (keys?: string) => {
  const r = render(<Tip label="Line" keys={keys}><button>x</button></Tip>);
  return { ...r, btn: r.container.querySelector('button')! };
};

describe('Tip', () => {
  it('a pointer that moves away from a button that lost its pointerleave (it was disabled under the pointer) closes the tip', () => {
    const { btn } = setup();
    btn.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30, width: 40, height: 20, x: 10, y: 10, toJSON() {} }) as DOMRect;
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).not.toBeNull();
    act(() => { const e = new Event('pointermove', { bubbles: true }); Object.assign(e, { clientX: 30, clientY: 20 }); document.body.dispatchEvent(e); });
    expect(screen.queryByRole('tooltip')).not.toBeNull();   // still over it: stays
    act(() => { const e = new Event('pointermove', { bubbles: true }); Object.assign(e, { clientX: 300, clientY: 200 }); document.body.dispatchEvent(e); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('shows at once on pointer enter and hides on leave', () => {
    const { btn } = setup();
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip').textContent).toBe('Line');
    fireEvent.pointerLeave(btn, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('with a delay a mouse tip waits for the pointer to rest, and leaving first cancels it; focus is not delayed', () => {
    vi.useFakeTimers();
    const r = render(<Tip label="Edit" delay={350}><button>x</button></Tip>);
    const btn = r.container.querySelector('button')!;
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerLeave(btn, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole('tooltip')).toBeNull();   // swept across: never shown
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.getByRole('tooltip').textContent).toBe('Edit');
  });
  it('shows on keyboard focus and hides on blur', () => {
    const { btn } = setup();
    fireEvent.focus(btn);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.blur(btn);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('hides on Escape', () => {
    const { btn } = setup();
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('wires aria-describedby to the tooltip while it shows, and uses no native title', () => {
    const { btn } = setup('L');
    expect(btn.getAttribute('aria-describedby')).toBeNull();
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
    const tip = screen.getByRole('tooltip');
    expect(btn.getAttribute('aria-describedby')).toBe(tip.id);
    expect(btn.hasAttribute('title')).toBe(false);
    expect(tip.querySelector('kbd')!.textContent).toBe('L');
  });
  it('keeps the child\'s own handlers', () => {
    const onFocus = vi.fn(), onClick = vi.fn();
    const { container } = render(<Tip label="A"><button onFocus={onFocus} onClick={onClick}>x</button></Tip>);
    const b = container.querySelector('button')!;
    fireEvent.focus(b); fireEvent.click(b);
    expect(onFocus).toHaveBeenCalled(); expect(onClick).toHaveBeenCalled();
  });
  it('shows on touch tap and goes away by itself; a long press also shows it', () => {
    vi.useFakeTimers();
    const { btn } = setup();
    ptr(btn, 'pointerenter', 'touch');
    ptr(btn, 'pointerleave', 'touch');
    expect(screen.getByRole('tooltip')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.queryByRole('tooltip')).toBeNull();
    ptr(btn, 'pointerdown', 'touch');
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });
  it('shows nothing for an empty label', () => {
    const r = render(<Tip label=""><button>x</button></Tip>);
    fireEvent.pointerEnter(r.container.querySelector('button')!, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('placeTip', () => {
  const a = (l: number, t: number, w = 30, h = 30) => ({ left: l, top: t, right: l + w, bottom: t + h });
  it('prefers the requested side', () => {
    expect(placeTip(a(100, 100), 60, 24, 800, 600, 'bottom').side).toBe('bottom');
    expect(placeTip(a(100, 100), 60, 24, 800, 600, 'right').side).toBe('right');
  });
  it('flips above when there is no room below, and stays inside the viewport', () => {
    const p = placeTip(a(100, 580), 60, 24, 800, 600, 'bottom');
    expect(p.side).toBe('top');
    expect(p.y + 24).toBeLessThanOrEqual(600);
  });
  it('flips to the left near the right edge and slides along the edge near a corner', () => {
    expect(placeTip(a(765, 100), 120, 24, 800, 600, 'right').side).toBe('left');
    const c = placeTip(a(780, 5, 15, 15), 120, 24, 800, 600, 'bottom');
    expect(c.x + 120).toBeLessThanOrEqual(800);
    expect(c.x).toBeGreaterThanOrEqual(0);
  });
  it('never returns coordinates outside the viewport', () => {
    for (const [l, t] of [[0, 0], [790, 0], [0, 590], [790, 590], [400, 300]]) {
      for (const s of ['top', 'bottom', 'left', 'right'] as const) {
        const p = placeTip(a(l, t, 10, 10), 150, 30, 800, 600, s);
        expect(p.x).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + 150).toBeLessThanOrEqual(800); expect(p.y + 30).toBeLessThanOrEqual(600);
      }
    }
  });
});

describe('tips and open flyouts', () => {
  it('never places a tip over an obstacle: tries the other sides, else gives none', async () => {
    const { placeTip } = await import('./Tip');
    const a = { left: 600, top: 300, right: 640, bottom: 340 };
    const fly = { left: 300, top: 290, right: 590, bottom: 350 };            // an open flyout just left of the anchor
    const p = placeTip(a, 150, 50, 1000, 700, 'left', [fly])!;
    expect(p.side).not.toBe('left');
    expect(p.x < fly.right && p.x + 150 > fly.left && p.y < fly.bottom && p.y + 50 > fly.top).toBe(false);
    const wall = { left: 0, top: 0, right: 1000, bottom: 700 };
    expect(placeTip(a, 150, 50, 1000, 700, 'left', [wall])).toBeNull();
  });
  it('shows no tip while its button is aria-expanded', () => {
    const { container } = render(<Tip label="Layers"><button type="button" aria-expanded={true}>x</button></Tip>);
    ptr(container.querySelector('button')!, 'pointerenter', 'mouse');
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });
});

describe('tips stay off the Display panel tab strip', () => {
  it('the tab strip is among the things a tip is never placed over', async () => {
    const { TIP_AVOID } = await import('./Tip');
    expect(TIP_AVOID).toContain('.dm-tabs');
    expect(TIP_AVOID).toContain('.rail-fly');
  });
});

describe('a tip never lingers', () => {
  const key = (k: string) => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
  const mouse = () => act(() => { document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
  it('hides on pointer leave even while the button has the focus', () => {
    const { btn } = setup();
    key('Tab'); fireEvent.focus(btn);
    ptr(btn, 'pointerenter', 'mouse');
    expect(screen.getByRole('tooltip')).toBeTruthy();
    ptr(btn, 'pointerleave', 'mouse');
    fireEvent.pointerLeave(btn, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('focus that follows a mouse click (a menu closing hands it back) shows no tip; Tab brings keyboard tips back', () => {
    const { btn } = setup();
    mouse(); fireEvent.focus(btn);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.blur(btn);
    key('Tab'); fireEvent.focus(btn);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.blur(btn);
    key('Escape'); fireEvent.focus(btn);                     // focus returned by Escape: no tip
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('a press (click) hides it', () => {
    const { btn } = setup();
    ptr(btn, 'pointerenter', 'mouse');
    expect(screen.getByRole('tooltip')).toBeTruthy();
    act(() => { btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('hides on scroll, on window blur, and when its button opens a popup (aria-expanded)', () => {
    const { btn } = setup();
    ptr(btn, 'pointerenter', 'mouse'); act(() => { document.dispatchEvent(new Event('scroll')); });
    expect(screen.queryByRole('tooltip')).toBeNull();
    ptr(btn, 'pointerleave', 'mouse'); ptr(btn, 'pointerenter', 'mouse'); act(() => { window.dispatchEvent(new Event('blur')); });
    expect(screen.queryByRole('tooltip')).toBeNull();
    cleanup();
    const r = render(<Tip label="Menu"><button type="button" aria-expanded={false}>m</button></Tip>);
    const b = r.container.querySelector('button')!;
    ptr(b, 'pointerenter', 'mouse'); expect(screen.getByRole('tooltip')).toBeTruthy();
    r.rerender(<Tip label="Menu"><button type="button" aria-expanded={true}>m</button></Tip>);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('removes its tip when the button goes away or is disabled, and only one tip exists at a time', () => {
    vi.useFakeTimers();
    const r = render(<div><Tip label="A"><button id="a">a</button></Tip><Tip label="B"><button id="b">b</button></Tip></div>);
    ptr(r.container.querySelector('#a')!, 'pointerenter', 'mouse');
    ptr(r.container.querySelector('#b')!, 'pointerenter', 'mouse');
    expect(document.querySelectorAll('[role="tooltip"]').length).toBe(1);
    expect(screen.getByRole('tooltip').textContent).toBe('B');
    (r.container.querySelector('#b') as HTMLButtonElement).disabled = true;
    act(() => { vi.advanceTimersByTime(300); });
    expect(document.querySelectorAll('[role="tooltip"]').length).toBe(0);
    ptr(r.container.querySelector('#a')!, 'pointerenter', 'mouse');
    r.unmount();
    expect(document.querySelectorAll('[role="tooltip"]').length).toBe(0);
  });
});
