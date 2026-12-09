import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/preact';
import { DEFAULT_DISPLAY } from '@kit/store';
import { isTap, TAP_PX } from './useViewportTap';
import { DisplayMenu } from './DisplayMenu';
import { ViewRail, type ViewRailProps } from './ViewRail';
import { displayPanel, railPopup, toggleDisplayPanel } from './displayPanelState';
import { reloadNavPrefs } from './viewNavPrefs';
import './i18n';

beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } reloadNavPrefs(); });
afterEach(() => { cleanup(); displayPanel.value = false; });

// jsdom has no PointerEvent: a mouse event named like one, with the pointer id the hook reads
const ptr = (el: Element, type: 'pointerdown' | 'pointerup', x: number, y: number) => act(() => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.assign(e, { pointerId: 1 });
  el.dispatchEvent(e);
});
const click = (el: Element, dx = 0, dy = 0) => { ptr(el, 'pointerdown', 100, 100); ptr(el, 'pointerup', 100 + dx, 100 + dy); };

describe('isTap', () => {
  it('is a press that moved less than the threshold', () => {
    expect(isTap({ x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    expect(isTap({ x: 0, y: 0 }, { x: TAP_PX - 1, y: 0 })).toBe(true);
    expect(isTap({ x: 0, y: 0 }, { x: TAP_PX, y: 0 })).toBe(false);
    expect(isTap({ x: 0, y: 0 }, { x: 30, y: 40 })).toBe(false);
  });
});

describe('Display panel: a click on empty viewport space closes it', () => {
  const mount = async () => {
    render(<div id="vp"><canvas data-testid="empty" /><DisplayMenu display={DEFAULT_DISPLAY} onToggle={() => {}}><span /></DisplayMenu></div>);
    displayPanel.value = true;
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  };
  it('a click closes it, and the last tab is remembered', async () => {
    await mount();
    fireEvent.click(document.querySelector('[role="tab"][data-tab="scene"]')!);
    click(screen.getByTestId('empty'));
    expect(displayPanel.value).toBe(false);
    displayPanel.value = true;
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-tab')).toBe('scene');
  });
  it('a drag (orbit or pan) leaves it open', async () => {
    await mount();
    click(screen.getByTestId('empty'), 30, 4);
    expect(displayPanel.value).toBe(true);
  });
  it('a click inside the panel leaves it open', async () => {
    await mount();
    click(document.querySelector('.display-pop .dm-title')!);
    expect(displayPanel.value).toBe(true);
  });
  it('Escape closes it', async () => {
    await mount();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(displayPanel.value).toBe(false);
  });
});

describe('the rail menu and the Layers flyout', () => {
  const props = (): ViewRailProps => ({
    viewLabel: 'Iso', layers: { edges: true, sketches: true, curves: false, planes: true, axes: false }, onLayers: vi.fn(), onHome: vi.fn(), onFit: vi.fn(), displayOpen: false, onDisplay: vi.fn(),
    menu: { stdNow: 'iso', onStd: vi.fn(), canPrev: false, onPrev: vi.fn(), named: [], activeId: null, editId: null, onEdit: vi.fn(), onEditDone: vi.fn(), showNamed: true, onApply: vi.fn(), onAdd: vi.fn(), onRename: vi.fn(), onUpdate: vi.fn(), onDelete: vi.fn(), onRestore: vi.fn(),
      ortho: false, onProjection: vi.fn(), style: 'shadedEdges', onStyle: vi.fn(), sectionOn: false, canSection: true, onSection: vi.fn(), onDisplayOptions: vi.fn(), onSettings: vi.fn() } as never,
  });
  const mount = () => render(<div id="vp"><canvas data-testid="empty" /><ViewRail {...props()} /></div>);
  it('a click on empty space closes the flyout and the menu; a drag does not; a click inside does not', () => {
    mount();
    fireEvent.click(document.querySelector('.rail-layers')!);
    expect(document.querySelector('.rail-fly')).not.toBeNull();
    click(screen.getByTestId('empty'), 40, 0);
    expect(document.querySelector('.rail-fly')).not.toBeNull();                 // a drag
    click(document.querySelector('.rail-fly')!);
    expect(document.querySelector('.rail-fly')).not.toBeNull();                 // inside
    click(screen.getByTestId('empty'));
    expect(document.querySelector('.rail-fly')).toBeNull();
    fireEvent.click(document.querySelector('.rail-view')!);
    expect(document.querySelector('.view-menu')).not.toBeNull();
    click(screen.getByTestId('empty'));
    expect(document.querySelector('.view-menu')).toBeNull();
  });
  it('Escape closes the flyout', () => {
    mount();
    fireEvent.click(document.querySelector('.rail-layers')!);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(document.querySelector('.rail-fly')).toBeNull();
  });
});

describe('one rail popup at a time', () => {
  const props = (): ViewRailProps => ({
    viewLabel: 'Iso', layers: { edges: true, sketches: true, curves: false, planes: true, axes: false }, onLayers: vi.fn(), onHome: vi.fn(), onFit: vi.fn(), displayOpen: false, onDisplay: () => toggleDisplayPanel(),
    menu: { stdNow: 'iso', onStd: vi.fn(), canPrev: false, onPrev: vi.fn(), named: [], activeId: null, editId: null, onEdit: vi.fn(), onEditDone: vi.fn(), showNamed: true, onApply: vi.fn(), onAdd: vi.fn(), onRename: vi.fn(), onUpdate: vi.fn(), onDelete: vi.fn(), onRestore: vi.fn(),
      ortho: false, onProjection: vi.fn(), style: 'shadedEdges', onStyle: vi.fn(), sectionOn: false, canSection: true, onSection: vi.fn(), onDisplayOptions: () => { displayPanel.value = true; }, onSettings: vi.fn() } as never,
  });
  const open = () => ({ menu: !!document.querySelector('.view-menu'), fly: !!document.querySelector('.rail-fly'), display: displayPanel.value });
  const mount = () => render(<div id="vp"><canvas data-testid="empty" /><ViewRail {...props()} /></div>);
  afterEach(() => { railPopup.value = null; });

  it('opening one closes the others, and the rail buttons follow the single state', () => {
    mount();
    const view = document.querySelector('.rail-view') as HTMLElement, lay = document.querySelector('.rail-layers') as HTMLElement;
    fireEvent.click(lay);
    expect(open()).toEqual({ menu: false, fly: true, display: false });
    fireEvent.click(view);
    expect(open()).toEqual({ menu: true, fly: false, display: false });
    expect(view.getAttribute('aria-expanded')).toBe('true'); expect(lay.getAttribute('aria-expanded')).toBe('false');
    act(() => { displayPanel.value = true; });
    expect(open()).toEqual({ menu: false, fly: false, display: true });
    expect(view.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(lay);
    expect(open()).toEqual({ menu: false, fly: true, display: false });
  });
  it('a button toggles its own popup, and Escape closes it', () => {
    mount();
    const view = document.querySelector('.rail-view') as HTMLElement;
    fireEvent.click(view); expect(open().menu).toBe(true);
    fireEvent.click(view); expect(open().menu).toBe(false);
    fireEvent.click(view); fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(open()).toEqual({ menu: false, fly: false, display: false });
  });
  it('Display options in the view menu opens the Display panel and closes the menu', () => {
    mount();
    fireEvent.click(document.querySelector('.rail-view')!);
    fireEvent.click(screen.getByText('Display options'));
    expect(open()).toEqual({ menu: false, fly: false, display: true });
  });
  it('a click on empty viewport space closes whichever one is open', () => {
    mount();
    act(() => { displayPanel.value = true; });
    click(screen.getByTestId('empty'));
    expect(railPopup.value).toBeNull();
  });
});
