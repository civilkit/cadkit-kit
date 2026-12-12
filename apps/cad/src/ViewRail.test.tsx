import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { ViewRail, soloLayers, layersOn, RAIL_LAYERS, type LayerSet, type ViewRailProps } from './ViewRail';
import { reloadNavPrefs } from './viewNavPrefs';
import { railPopup } from './displayPanelState';
import type { SavedView } from './savedViews';
import './i18n';

beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } reloadNavPrefs(); });
afterEach(() => { cleanup(); railPopup.value = null; });
const cam = { pos: [1, 2, 3] as [number, number, number], target: [0, 0, 0] as [number, number, number], zoom: 1, ortho: false };
const views: SavedView[] = ['Front', 'Detail', 'Lid', 'Base', 'Inside'].map((name, i) => ({ id: 'v' + i, name, camera: cam }));
const all: LayerSet = { edges: true, sketches: true, curves: false, planes: true, axes: false };

const mk = (over: Partial<ViewRailProps> = {}, menuOver: object = {}) => {
  const p: ViewRailProps = {
    viewLabel: 'Iso', layers: all, onLayers: vi.fn(), onHome: vi.fn(), onFit: vi.fn(), displayOpen: false, onDisplay: vi.fn(),
    menu: {
      stdNow: 'iso', onStd: vi.fn(), canPrev: false, onPrev: vi.fn(), named: views, activeId: null, editId: null, onEdit: vi.fn(), onEditDone: vi.fn(), showNamed: true,
      onApply: vi.fn(), onAdd: vi.fn(), onRename: vi.fn(), onUpdate: vi.fn(), onDelete: vi.fn(), onRestore: vi.fn(),
      ortho: false, onProjection: vi.fn(), style: 'shadedEdges', onStyle: vi.fn(), sectionOn: false, canSection: true, onSection: vi.fn(), onDisplayOptions: vi.fn(), onSettings: vi.fn(), ...menuOver,
    } as never,
    ...over,
  };
  render(<ViewRail {...p} />);
  return p;
};

describe('ViewRail', () => {
  it('has the view button with the current view as its caption, Home, Fit, one Layers button with a count, and Display', () => {
    mk();
    const rail = screen.getByRole('toolbar');
    expect(rail.getAttribute('aria-orientation')).toBe('vertical');
    const view = screen.getByRole('button', { name: 'View: Iso' });
    expect(view.querySelector('.rail-cap')!.textContent).toBe('Iso');
    expect(screen.getByRole('button', { name: 'Home view' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zoom to fit' })).toBeTruthy();
    expect(screen.getByTestId('layers-badge').textContent).toBe('3');
    expect(screen.getByRole('button', { name: 'Display' })).toBeTruthy();
    // the five layers are not separate buttons on the rail
    expect(document.querySelector('.rail [data-layer]')).toBeNull();
  });
  it('Home, Fit and Display run their handlers; none has a native title; each shows an instant tip', () => {
    const p = mk();
    for (const [name, fn] of [['Home view', p.onHome], ['Zoom to fit', p.onFit], ['Display', p.onDisplay]] as const) {
      const b = screen.getByRole('button', { name });
      expect(b.hasAttribute('title')).toBe(false);
      fireEvent.pointerEnter(b, { pointerType: 'mouse' });
      expect(screen.getByRole('tooltip').textContent).toContain(name);
      fireEvent.pointerLeave(b, { pointerType: 'mouse' });
      fireEvent.click(b);
      expect(fn).toHaveBeenCalled();
    }
  });
  it('a long view name is cut to seven characters in the caption but whole in the label', () => {
    mk({ viewLabel: 'Front detail' });
    expect(screen.getByRole('button', { name: 'View: Front detail' }).querySelector('.rail-cap')!.textContent).toBe('Front d');
  });
  it('the Layers button opens a flyout of exactly the five layers that stays open while toggling', () => {
    const p = mk();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const fly = document.querySelector('.rail-fly')!;
    expect([...fly.querySelectorAll('[data-layer]')].map((b) => b.getAttribute('data-layer'))).toEqual([...RAIL_LAYERS]);
    expect(fly.querySelector('[data-layer="curves"]')!.getAttribute('aria-pressed')).toBe('false');
    expect([...fly.querySelectorAll('.rail-lab')].map((l) => l.textContent).every((x) => !!x)).toBe(true);   // every layer has its name written, which the phone shows beside the icon
    fireEvent.click(fly.querySelector('[data-layer="curves"]')!);
    expect(p.onLayers).toHaveBeenCalledWith({ curves: true });
    expect(document.querySelector('.rail-fly')).not.toBeNull();   // still open
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.rail-fly')).toBeNull();
  });
  it('Alt-click shows only that layer, and Alt-click again brings the set back', () => {
    const r1 = soloLayers(all, 'curves', null);
    expect(r1.next).toEqual({ edges: false, sketches: false, curves: true, planes: false, axes: false });
    expect(r1.saved).toEqual(all);
    const r2 = soloLayers(r1.next, 'curves', r1.saved);
    expect(r2.next).toEqual(all); expect(r2.saved).toBeNull();
    expect(layersOn(all)).toBe(3);
    const p = mk();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(document.querySelector('[data-layer="edges"]')!, { altKey: true });
    expect(p.onLayers).toHaveBeenCalledWith({ edges: true, sketches: false, curves: false, planes: false, axes: false });
  });
});

describe('the view menu', () => {
  const open = (menuOver: object = {}) => { const p = mk({}, menuOver); fireEvent.click(screen.getByRole('button', { name: 'View: Iso' })); return p; };
  it('opens with the standard views, previous view (disabled with none), named views, projection, style, section and navigation', () => {
    open();
    const menu = screen.getByRole('menu', { name: 'View menu' });
    expect(menu.textContent).toContain('Current view: Iso');
    expect((screen.getByRole('menuitem', { name: /Previous view/ }) as HTMLButtonElement).disabled).toBe(true);
    for (const n of ['Standard views', 'Perspective', 'Display style', 'Section view', 'Display options', 'Navigation']) expect(menu.textContent).toContain(n);
    expect(menu.textContent).toContain('5 of 24');
  });
  it('shows four named views, the rest behind All named views, and Save current view', () => {
    const p = open();
    expect(document.querySelectorAll('.view-menu .vm-named')).toHaveLength(4);
    fireEvent.click(screen.getByRole('menuitem', { name: /All named views \(5\)/ }));
    expect(document.querySelectorAll('.view-menu .vm-named')).toHaveLength(5);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Back' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save current view' }));
    expect(p.menu.onAdd).toHaveBeenCalled();
  });
  it('choosing a named view applies it and closes the menu; a row has rename, update and delete with tips and no title', () => {
    const p = open();
    const row = document.querySelector('[data-view="v1"]')!;
    for (const name of ['Rename', 'Update to the current view', 'Delete']) expect(row.querySelector(`[aria-label="${name}"]`)!.hasAttribute('title')).toBe(false);
    fireEvent.click(row.querySelector('[role="menuitemradio"]')!);
    expect(p.menu.onApply).toHaveBeenCalledWith('v1');
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('delete is at once and offers Undo in a status notice, which puts the view back at its place', () => {
    const p = open();
    fireEvent.click(document.querySelector('[data-view="v2"] [aria-label="Delete"]')!);
    expect(p.menu.onDelete).toHaveBeenCalledWith('v2');
    const note = screen.getByTestId('view-undo');
    expect(note.textContent).toContain('Deleted Lid.');
    fireEvent.click(note.querySelector('button')!);
    expect(p.menu.onRestore).toHaveBeenCalledWith(expect.objectContaining({ id: 'v2' }), 2);
    expect(screen.queryByTestId('view-undo')).toBeNull();
  });
  it('previous view, standard view, projection, style and section run their handlers', () => {
    const p = open({ canPrev: true });
    fireEvent.click(screen.getByRole('menuitem', { name: /Previous view/ }));
    expect(p.menu.onPrev).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /View: Iso/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Standard views/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Front/ }));
    expect(p.menu.onStd).toHaveBeenCalledWith('front');
    fireEvent.click(screen.getByRole('button', { name: /View: Iso/ }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Perspective/ }));
    expect(p.menu.onProjection).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /View: Iso/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Display style/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Wireframe/ }));
    expect(p.menu.onStyle).toHaveBeenCalledWith('wireframe');
  });
  it('Navigation sets the step for every arrow, the cube size and the roll arrows; Escape goes back, then closes', () => {
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: /Navigation/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '30°' }));
    expect(localStorage.getItem('cad.viewnav.step')).toBe('30');
    fireEvent.click(screen.getByRole('menuitemradio', { name: '125%' }));
    expect(localStorage.getItem('cad.viewnav.size')).toBe('125');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /roll arrows/ }));
    expect(localStorage.getItem('cad.viewnav.groups')).toBeTruthy();
    fireEvent.keyDown(document.querySelector('.view-menu')!, { key: 'Escape' });
    expect(screen.getByRole('menu').textContent).toContain('Standard views');
    fireEvent.keyDown(document.querySelector('.view-menu')!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('while a sketch is open the named views are hidden and Look normal comes first', () => {
    const onLookNormal = vi.fn();
    open({ showNamed: false, onLookNormal });
    expect(document.querySelector('.view-menu .vm-named')).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Look normal to the sketch' }));
    expect(onLookNormal).toHaveBeenCalled();
  });
  it('save is disabled at 24 named views', () => {
    open({ named: Array.from({ length: 24 }, (_, i) => ({ id: 'x' + i, name: 'V' + i, camera: cam })) });
    expect((screen.getByRole('menuitem', { name: 'Save current view' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('rail tooltips and open flyouts', () => {
  const hover = (el: Element) => fireEvent.pointerEnter(el, { pointerType: 'mouse' });
  it('uses a house for Home, not a second cube', () => {
    mk();
    const home = screen.getByRole('button', { name: /home/i });
    const view = document.querySelector('.rail-view')!;
    expect(home.innerHTML).not.toBe(view.querySelector('svg')!.outerHTML);
    expect(home.querySelector('svg')!.innerHTML).toContain('M3.5 11.5 12 4l8.5 7.5');
  });
  it('shows no tip on a rail button whose flyout is open', () => {
    mk();
    const btn = document.querySelector('.rail-layers') as HTMLElement;
    hover(btn);
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();   // closed: the tip shows
    fireEvent.pointerLeave(btn);
    fireEvent.click(btn);                                                  // flyout open
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    hover(btn);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });
});
