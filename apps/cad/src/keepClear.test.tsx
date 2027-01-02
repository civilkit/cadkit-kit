import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/preact';
import { useRef } from 'preact/hooks';
import { clearShift, showBody, stripHandles, underSomething, useKeepClear } from './keepClear';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ''; });

const area = { left: 0, top: 0, right: 1200, bottom: 800 };
const box = { left: 500, top: 60, width: 200, height: 40 };
const over = (hx: number, hy: number) => (l: number, t: number, w: number, h: number) => hx >= l && hx <= l + w && hy >= t && hy <= t + h;

describe('moving a floating control off the drag handles', () => {
  it('stays where it is when nothing is under it', () => {
    expect(clearShift(box, area, () => false)).toEqual({ x: 0, y: 0 });
  });
  it('steps aside from a handle, staying in the view', () => {
    const s = clearShift(box, area, over(600, 80));
    expect(over(600, 80)(box.left + s.x, box.top + s.y, box.width, box.height)).toBe(false);
    expect(box.left + s.x).toBeGreaterThanOrEqual(0);
    expect(box.left + s.x + box.width).toBeLessThanOrEqual(area.right);
  });
  it('stays put when there is nowhere clear', () => {
    expect(clearShift(box, area, () => true)).toEqual({ x: 0, y: 0 });
  });
});

describe('a control that keeps clear', () => {
  it('moves once the camera rests, holds still during a pull, and keeps its spot while that is clear', () => {
    let frame = () => {}, dragging = false, handle: [number, number] | null = [600, 80];
    const vp = { handlesUnder: (l: number, t: number, w: number, h: number) => !!handle && over(...handle)(l, t, w, h), handleDragging: () => dragging, onFrame: (fn: () => void) => { frame = fn; return () => {}; } };
    const Chip = () => { const el = useRef<HTMLDivElement>(null); useKeepClear(el, () => vp); return <div ref={el} class="chip">x</div>; };
    const host = document.body.appendChild(document.createElement('div'));
    host.getBoundingClientRect = () => ({ ...area, width: 1200, height: 800 }) as DOMRect;
    const view = render(<Chip />, { container: host });
    const el = view.container.querySelector('.chip') as HTMLElement;
    el.getBoundingClientRect = () => { const [x = 0, y = 0] = (el.style.translate || '').split(' ').map((v) => parseFloat(v) || 0); return { left: box.left + x, top: box.top + (y || 0), width: box.width, height: box.height } as DOMRect; };
    act(() => { frame(); vi.advanceTimersByTime(400); });
    const moved = el.style.translate;
    expect(moved).not.toBe('');
    // a pull: the handle runs under the chip, which must not hop about while it does
    dragging = true; handle = [600 + parseFloat(moved), 80];
    act(() => { frame(); vi.advanceTimersByTime(400); });
    expect(el.style.translate).toBe(moved);
    dragging = false; handle = null;
    act(() => { frame(); vi.advanceTimersByTime(400); });
    expect(el.style.translate).toBe(moved);
  });
});

describe('a control inside an overlay region, which cuts off whatever leaves it', () => {
  it('goes down by taking up room, so the region grows with it, and sideways only within the region', () => {
    let frame = () => {};
    const row = (l: number, t: number, w: number, h: number) => t < 100;   // the whole top row is taken
    const vp = { handlesUnder: row, onFrame: (fn: () => void) => { frame = fn; return () => {}; } };
    const Chip = () => { const el = useRef<HTMLDivElement>(null); useKeepClear(el, () => vp); return <div ref={el} class="chip">x</div>; };
    const root = document.body.appendChild(document.createElement('div'));
    root.id = 'vp';
    root.getBoundingClientRect = () => ({ ...area, width: 1200, height: 800 }) as DOMRect;
    const region = root.appendChild(document.createElement('div'));
    region.getBoundingClientRect = () => ({ left: 300, top: 8, right: 900, bottom: 100, width: 600, height: 92 }) as DOMRect;
    const el = render(<Chip />, { container: region }).container.querySelector('.chip') as HTMLElement;
    el.getBoundingClientRect = () => ({ left: 500, top: 60, width: 200, height: 40 }) as DOMRect;
    act(() => { frame(); vi.advanceTimersByTime(400); });
    expect(el.style.getPropertyValue('margin-top')).toBe('48px');
    expect(el.style.getPropertyPriority('margin-top')).toBe('important');
    expect(el.style.translate || '').toBe('');
  });
});

describe('what the selection strip is told about the view', () => {
  it('counts a panel over the view as taken (seen on a short screen: the strip lay on the feature tree), but not itself', () => {
    const panel = document.body.appendChild(document.createElement('div'));
    const strip = document.body.appendChild(document.createElement('div'));
    strip.className = 'sel-strip';
    const canvas = document.createElement('canvas');
    document.elementsFromPoint = (x: number) => (x < 300 ? [strip, panel, canvas] : [strip, canvas]);
    const h = stripHandles(() => null, { x: 10, y: 20, box: area as unknown as DOMRect }, () => {});
    expect(h.covered(250, 100, 200, 30)).toBe(true);
    expect(h.covered(500, 100, 200, 30)).toBe(false);
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });
  const vp = { handlesUnder: vi.fn(() => false), handleDragging: vi.fn(() => false), onFrame: vi.fn(() => () => {}) };
  const pick = { x: 10, y: 20, box: area as unknown as DOMRect };
  it('counts handles, and the view cube and buttons, as taken', () => {
    const grabbed = vi.fn(), h = stripHandles(() => vp, pick, grabbed);
    expect(h.covered(0, 0, 10, 10)).toBe(false);
    vp.handlesUnder.mockReturnValueOnce(true);
    expect(h.covered(0, 0, 10, 10)).toBe(true);
    const root = document.body.appendChild(document.createElement('div'));
    root.id = 'vp';
    const cube = root.appendChild(document.createElement('canvas'));
    cube.className = 'viewcube';
    cube.getBoundingClientRect = () => ({ left: 0, top: 0, right: 50, bottom: 50, width: 50, height: 50 }) as DOMRect;
    expect(h.covered(0, 0, 10, 10)).toBe(true);
    vp.handleDragging.mockReturnValueOnce(true);
    expect(h.dragging!()).toBe(true);
    h.onGrab!();
    expect(grabbed).toHaveBeenCalled();
    expect(h.pick).toBe(pick);
    expect(h.bounds).toBe(pick.box);
  });
});

describe('putting a rebuilt body on screen', () => {
  it('paints the selection back on: a new body starts with nothing marked', () => {
    const calls: unknown[][] = [];
    showBody({ setBody: (b: unknown) => calls.push(['body', b]), setHighlight: (n: string[]) => calls.push(['mark', n]) }, 'B' as never, ['F2.C1']);
    expect(calls).toEqual([['body', 'B'], ['mark', ['F2.C1']]]);
  });
});

describe('where a control must not be moved', () => {
  const el = document.createElement('div');
  const child = el.appendChild(document.createElement('button'));
  const canvas = document.createElement('canvas'), cube = document.createElement('canvas'), panel = document.createElement('div');
  cube.className = 'viewcube';
  // a side panel on the left, the view cube on the right, the drawing everywhere else
  const at = (x: number) => [child, el, x < 300 ? panel : x > 1100 ? cube : canvas];
  it('is anywhere something else is drawn: it would vanish under a panel', () => {
    expect(underSomething(el, 100, 60, 150, 30, at)).toBe(true);
    expect(underSomething(el, 280, 60, 150, 30, at)).toBe(true);
    expect(underSomething(el, 1080, 60, 150, 30, at)).toBe(true);
  });
  it('is not the open drawing, nor under the control itself', () => {
    expect(underSomething(el, 400, 60, 150, 30, at)).toBe(false);
  });
});
