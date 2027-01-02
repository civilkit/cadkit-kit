import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, act } from '@testing-library/preact';
import { SelectionStrip, STRIP_GAP, overControls } from './SelectionStrip';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** One handle band across the canvas, which the test moves as an orbiting camera would. */
function mount(band: [number, number]) {
  const at = { band };
  let frame = () => {};
  const handles = { pick: { x: 400, y: 300 }, bounds: { top: 0, bottom: 800 }, onFrame: (fn: () => void) => { frame = fn; return () => {}; },
    covered: (_l: number, top: number, _w: number, h: number) => top <= at.band[1] && top + h >= at.band[0] };
  const items = [{ id: 'hole', label: 'Hole' }];
  const props = { items: items as never, left: 376, top: 300 + STRIP_GAP, onRun: () => {}, handles };
  const view = render(<SelectionStrip {...props} />);
  const top = () => parseFloat((view.container.querySelector('.sel-strip') as HTMLElement).style.top);
  const move = (to: [number, number]) => { at.band = to; act(() => { frame(); }); };
  const rest = () => act(() => { vi.advanceTimersByTime(400); });
  const shown = () => (view.container.querySelector('.sel-strip') as HTMLElement).style.visibility !== 'hidden';
  return { top, shown, move, rest, again: () => view.rerender(<SelectionStrip {...props} />) };
}
const usual = 300 + STRIP_GAP;

describe('the tool strip while the camera moves', () => {
  it('starts off any handle', () => {
    expect(mount([usual, usual + 20]).top()).toBeLessThan(300);
  });
  it('keeps its spot while that stays clear, though the usual one has become free', () => {
    const t = mount([usual, usual + 20]), where = t.top();
    t.move([700, 720]); t.rest();
    expect(t.top()).toBe(where);
    t.again();
    expect(t.top()).toBe(where);
  });
  it('moves off a handle only once the camera rests', () => {
    const t = mount([700, 720]);
    expect(t.top()).toBe(usual);
    t.move([usual, usual + 20]);
    expect(t.top()).toBe(usual);
    t.again();
    expect(t.top()).toBe(usual);
    t.rest();
    expect(t.top()).toBeLessThan(300);
  });
});

describe('a strip made before the handles are there (they arrive a moment after the pick)', () => {
  it('shows only once they have had their chance, already off them: no jump', () => {
    const t = mount([700, 720]);
    expect(t.shown()).toBe(false);
    t.move([usual, usual + 20]);
    act(() => { vi.advanceTimersByTime(100); });
    t.again();   // a re-render on the way does not leave it hidden for good
    t.rest();
    expect(t.shown()).toBe(true);
    expect(t.top()).toBeLessThan(300);
  });
});

describe('a strip waiting for its handles', () => {
  it('shows after the wait even while the app keeps re-rendering it (rebuild progress)', () => {
    const t = mount([700, 720]);
    for (let i = 0; i < 4; i++) { act(() => { vi.advanceTimersByTime(100); }); t.again(); }
    expect(t.shown()).toBe(true);
  });
  it('a region picked while it waits gets a strip that shows, at its own place', () => {
    const handles = { pick: { x: 400, y: 300 }, bounds: { top: 0, bottom: 800 }, onFrame: () => () => {}, covered: (_l: number, t: number) => t === 318 };
    const items = [{ id: 'hole', label: 'Hole' }] as never;
    const view = render(<SelectionStrip items={items} left={376} top={318} onRun={() => {}} handles={handles} />);
    view.rerender(<SelectionStrip items={items} left={376} top={318} onRun={() => {}} />);
    const el = view.container.querySelector('.sel-strip') as HTMLElement;
    expect(el.style.visibility).not.toBe('hidden');
    expect(el.style.top).toBe('318px');
  });
});

describe('the tool strip and the rest of the screen', () => {
  it('goes away once a handle is being pulled: it would jump about and land on the new size', () => {
    let frame = () => {}, pulling = false;
    const grabbed = vi.fn();
    const handles = { pick: { x: 400, y: 300 }, bounds: { top: 0, bottom: 800 }, onFrame: (fn: () => void) => { frame = fn; return () => {}; }, covered: () => false, dragging: () => pulling, onGrab: grabbed };
    render(<SelectionStrip items={[{ id: 'hole', label: 'Hole' }] as never} left={376} top={318} onRun={() => {}} handles={handles} />);
    act(() => { frame(); });
    expect(grabbed).not.toHaveBeenCalled();
    pulling = true;
    act(() => { frame(); });
    expect(grabbed).toHaveBeenCalled();
  });
  it('counts the view cube and the buttons on the view as taken, but not its own buttons', () => {
    const vp = document.body.appendChild(document.createElement('div'));
    vp.id = 'vp';
    vp.innerHTML = '<canvas class="viewcube"></canvas><div class="sel-strip"><button class="sel-strip-btn">Hole</button></div>';
    const at = (el: Element, left: number, top: number) => { el.getBoundingClientRect = () => ({ left, top, right: left + 100, bottom: top + 100, width: 100, height: 100, x: left, y: top, toJSON() {} }) as DOMRect; };
    at(vp.querySelector('.viewcube')!, 1100, 160);
    at(vp.querySelector('.sel-strip-btn')!, 400, 300);
    expect(overControls(900, 200, 250, 34)).toBe(true);
    expect(overControls(700, 200, 250, 34)).toBe(false);
    expect(overControls(420, 320, 60, 34)).toBe(false);
    vp.remove();
  });
});
