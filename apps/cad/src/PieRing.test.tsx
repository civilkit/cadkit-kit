import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import { render, fireEvent, cleanup, screen, act } from '@testing-library/preact';
import type { Command } from '@kit/ui';
import { PieHost } from './PieRing';
import { closePie, openPie, pieOpen, setPiesEnabled } from './pieState';
import { SettingsDialog } from './SettingsDialog';
import { DEFAULT_PIE_PREFS } from './piePrefs';
import './i18n';

const ran: string[] = [];
const cmds = (): Command[] => ['sketch-here', 'add-helix', 'add-project-curve', 'add-edit-curve', 'add-offset-curve', 'add-composite-curve', 'add-pipe', 'sketch-pick-plane']
  .map((id) => ({ id, label: id, tab: 'Features', group: 'x', enabled: () => id !== 'add-pipe', run: () => { ran.push(id); } }));

beforeEach(() => { ran.length = 0; setPiesEnabled(true); });
afterEach(() => { cleanup(); closePie(); setPiesEnabled(false); });

const open = () => { render(<PieHost commands={cmds} />); act(() => openPie('pie-curves')); };
const move = (x: number, y: number) => act(() => { fireEvent.mouseMove(window, { clientX: x, clientY: y }); });

describe('PieHost', () => {
  it('draws nothing until a pie is opened, then a labelled ring of its commands', () => {
    render(<PieHost commands={cmds} />);
    expect(screen.queryByRole('menu')).toBeNull();
    act(() => openPie('pie-curves'));
    expect(screen.getByRole('menu').getAttribute('aria-label')).toBe('Curves');
    expect(screen.getAllByRole('menuitem')).toHaveLength(8);
  });
  it('a click on a slice runs that command and closes the pie', () => {
    open();
    fireEvent.click(screen.getAllByRole('menuitem')[1]);
    expect(ran).toEqual(['add-helix']);
    expect(pieOpen()).toBeNull();
  });
  it('a greyed slice is marked, and clicking it runs nothing (but does close)', () => {
    open();
    const pipe = screen.getAllByRole('menuitem')[6];
    expect(pipe.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(pipe);
    expect(ran).toEqual([]);
    expect(pieOpen()).toBeNull();
  });
  it('Escape cancels without running anything', () => {
    open();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(pieOpen()).toBeNull();
    expect(ran).toEqual([]);
  });
  it('the number keys pick a slice', () => {
    open();
    fireEvent.keyDown(window, { key: '3' });
    expect(ran).toEqual(['add-project-curve']);
  });
  it('arrows move the highlight and Enter picks it', () => {
    open();
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getAllByRole('menuitem')[1].className).toContain('hot');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(ran).toEqual(['add-helix']);
  });
  it('hold the key, flick right, release: the right-hand slice runs', () => {
    render(<PieHost commands={cmds} />);
    move(400, 300);
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });
    act(() => openPie('pie-curves'));
    move(500, 300);   // straight right = slice 2
    expect(screen.getAllByRole('menuitem')[2].className).toContain('hot');
    fireEvent.keyUp(window, { key: 'a', code: 'KeyA' });
    expect(ran).toEqual(['add-project-curve']);
    expect(pieOpen()).toBeNull();
  });
  it('a quick tap leaves it open for a click; a long hold released over the middle cancels', () => {
    render(<PieHost commands={cmds} />);
    move(400, 300);
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });
    act(() => openPie('pie-curves'));
    fireEvent.keyUp(window, { key: 'a', code: 'KeyA' });
    expect(pieOpen()).toBe('pie-curves');
    act(() => closePie());
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(1000);
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });
    act(() => openPie('pie-curves'));
    now.mockReturnValue(2500);
    fireEvent.keyUp(window, { key: 'a', code: 'KeyA' });
    expect(pieOpen()).toBeNull();
    expect(ran).toEqual([]);
    now.mockRestore();
  });
  it('a click on the backdrop closes it', () => {
    open();
    fireEvent.pointerDown(screen.getByTestId('pie-backdrop'));
    expect(pieOpen()).toBeNull();
  });
});

describe('Settings', () => {
  const dlg = (on: boolean, change = vi.fn()) => render(<SettingsDialog workspace={{} as never} onChange={() => {}} onPreset={() => {}} onClose={() => {}} navPrefs={{ upAxis: 'z', orbitMode: 'turntable', orbitPivot: 'centre', zoomSpeed: 1 }} onNavPrefs={() => {}} piePrefs={{ enabled: on }} onPiePrefs={change} />);
  it('offers a pie menu switch on the Navigation tab, ticked by default, and a help button', () => {
    localStorage.setItem('cad.settingsTab', 'navigation');
    const change = vi.fn();
    dlg(DEFAULT_PIE_PREFS.enabled, change);
    fireEvent.click(screen.getByRole('tab', { name: 'Navigation' }));
    const box = screen.getByTestId('pie-enabled') as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(change).toHaveBeenCalledWith({ enabled: false });
    expect(document.querySelector('[data-help-topic="pie"]')).not.toBeNull();
    expect(document.body.textContent).toMatch(/Curves: A/);
  });
});

describe('PieHost hub and wedges', () => {
  const hub = () => document.querySelector('.pie-hub') as HTMLElement;
  it('wedges carry the full command name and an icon, and no visible label text', () => {
    open();
    const items = screen.getAllByRole('menuitem');
    expect(items[0].getAttribute('aria-label')).toBe('sketch-here');
    expect(items[0].querySelector('svg.icon')).not.toBeNull();
    expect(items[0].textContent).toBe('1');   // only the small number hint
  });
  it('the hub shows the title and a hint, then the name of the highlighted slice with its number', () => {
    open();
    expect(hub().textContent).toContain('Curves'); expect(hub().textContent).toContain('Flick to choose');
    expect(hub().querySelector('.pie-hl-def')?.className).not.toContain('gone');
    fireEvent.keyDown(window, { key: 'ArrowUp' }); fireEvent.keyDown(window, { key: 'ArrowRight' });
    const cur = hub().querySelector('.pie-hl-cur') as HTMLElement;
    expect(cur.className).not.toContain('gone');
    expect(cur.textContent).toContain('add-helix'); expect(cur.textContent).toContain('2');
    expect(hub().querySelector('.pie-hl-def')?.className).toContain('gone');
    expect(hub().getAttribute('aria-live')).toBe('polite');
  });
  it('shows the shortcut chip when the command has one, and the reason for a disabled slice', () => {
    const withKeys = (): Command[] => cmds().map((c) => (c.id === 'add-helix' ? { ...c, keys: 'Ctrl+H' } : c.id === 'add-pipe' ? { ...c, why: () => 'Needs a curve first.' } : c));
    render(<PieHost commands={withKeys} />); act(() => openPie('pie-curves'));
    fireEvent.keyDown(window, { key: 'ArrowUp' }); fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(hub().querySelector('kbd')?.textContent).toBe('Ctrl+H');
    for (let i = 0; i < 5; i++) fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(hub().textContent).toContain('Needs a curve first.');
  });
  it('a disabled slice is dimmed, never runs, even by number key or Enter', () => {
    open();
    expect(screen.getAllByRole('menuitem')[6].className).toContain('off');
    fireEvent.keyDown(window, { key: '7' });
    expect(ran).toEqual([]);
    expect(pieOpen()).toBeNull();
  });
  it('goes back to the title when the highlight leaves (pointer to the dead zone)', () => {
    render(<PieHost commands={cmds} />);
    move(400, 300); act(() => openPie('pie-curves'));
    move(500, 300);
    expect(hub().querySelector('.pie-hl-cur')?.className).not.toContain('gone');
    move(402, 301);
    expect(hub().querySelector('.pie-hl-def')?.className).not.toContain('gone');
  });
  it('has a blurred glass disc cut by a mask, with the -webkit- mask as well', () => {
    open();
    const g = document.querySelector('.pie-glass') as HTMLElement;
    expect(g).not.toBeNull();
    expect(g.getAttribute('style') ?? '').toContain('mask-image');
  });
});
