import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import { DEFAULT_DISPLAY } from '@kit/store';
import { t } from './i18n';
import { DisplayMenu, DISPLAY_LAYERS, DISPLAY_TABS } from './DisplayMenu';
import { displayPanel } from './displayPanelState';

beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } });
afterEach(() => { cleanup(); displayPanel.value = false; });

const tab = (id: string) => fireEvent.click(document.querySelector(`[role="tab"][data-tab="${id}"]`)!);
const base = { style: 'shadedEdges', ghostOpacity: 0.35, light: 'studio', background: 'theme', intensity: 1, reflections: true, edgeWidth: 'thin', silhouette: true, appearance: { color: '#c3ccd8', material: 'default' }, anyHidden: false } as const;
const mk = (over = {}, extra: object = {}, tabId = 'layers') => {
  const look = { ...base, ...over, onLook: vi.fn(), onAppearance: vi.fn(), onShowAll: vi.fn() };
  displayPanel.value = true;
  render(<DisplayMenu display={DEFAULT_DISPLAY} onToggle={() => {}} look={look as never} {...extra} />);
  if (tabId !== 'layers') tab(tabId);
  return look;
};

describe('DisplayMenu panel', () => {
  it('has no button of its own (the rail opens it) and is closed until the signal is set', () => {
    const { container } = render(<DisplayMenu display={DEFAULT_DISPLAY} onToggle={() => {}}><div data-testid="chip" /></DisplayMenu>);
    expect(container.querySelector('.display-btn')).toBeNull();
    expect(container.querySelector('.display-pop')).toBeNull();
    expect(screen.getByTestId('chip')).toBeTruthy();
  });
  it('shows five tabs in order and starts on Layers', () => {
    mk();
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    expect(tabs.map((x) => x.getAttribute('data-tab'))).toEqual([...DISPLAY_TABS]);
    expect(tabs.map((x) => x.textContent)).toEqual(['Layers', 'Style', 'Scene', 'Appearance', 'Analysis']);
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-tab')).toBe('layers');
  });
  it('lists every layer with its state and reports a toggle', () => {
    const onToggle = vi.fn();
    displayPanel.value = true;
    render(<DisplayMenu display={{ ...DEFAULT_DISPLAY, planes: false }} onToggle={onToggle} />);
    for (const l of DISPLAY_LAYERS) expect(screen.getByLabelText(t('layer.' + l))).toBeTruthy();
    expect((screen.getByLabelText('Planes') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText('Sketches'));
    expect(onToggle).toHaveBeenCalledWith('sketches', false);
    fireEvent.click(screen.getByText('All off'));
    expect(onToggle).toHaveBeenCalledWith('edges', false);
  });
  it('remembers the last tab, and switches with the number keys', () => {
    mk({}, {}, 'scene');
    expect(localStorage.getItem('cad.display.tab')).toBe('scene');
    cleanup();
    mk();
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-tab')).toBe('scene');
    fireEvent.keyDown(document.querySelector('.display-pop')!, { key: '2' });
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.getAttribute('data-tab')).toBe('style');
  });
  it('closes on Escape and its close button; a click on something that is not the viewport leaves it open', async () => {
    render(<div><DisplayMenu display={DEFAULT_DISPLAY} onToggle={() => {}} /><p>elsewhere</p></div>);
    displayPanel.value = true;
    await screen.findByRole('button', { name: t('display.close') });
    fireEvent.mouseDown(screen.getByText('elsewhere')); fireEvent.click(screen.getByText('elsewhere'));
    expect(displayPanel.value).toBe(true);
    // the key listener is added after the panel is drawn, later on a busy machine: press until it is heard
    await waitFor(() => { fireEvent.keyDown(document.body, { key: 'Escape' }); expect(displayPanel.value).toBe(false); });
    await waitFor(() => expect(screen.queryByRole('button', { name: t('display.close') })).toBeNull());
    displayPanel.value = true;
    fireEvent.click(await screen.findByRole('button', { name: t('display.close') }));
    expect(displayPanel.value).toBe(false);
  });
  it('shows the analysis tab content only on that tab', () => {
    mk({}, { analysis: { opts: { mode: 'off', zebraDensity: 10, pull: [0, 0, 1], draftMin: 3, comb: false, combScale: 1 }, onChange: vi.fn() } }, 'analysis');
    expect(document.querySelector('[data-section="analysis"]')).toBeTruthy();
  });
});

describe('Style tab', () => {
  it('changes the style and edge width, and greys the rows that do nothing with the reason', () => {
    const look = mk({}, {}, 'style');
    const seg = document.querySelector('[data-kind="style"]')!;
    expect(seg.querySelectorAll('[role="radio"]').length).toBe(5);
    expect(seg.querySelector('[aria-checked="true"]')!.getAttribute('data-v')).toBe('shadedEdges');
    fireEvent.click(seg.querySelector('[data-v="wireframe"]')!);
    expect(look.onLook).toHaveBeenCalledWith({ style: 'wireframe' });
    fireEvent.click(document.querySelector('[data-kind="edge"] [data-v="bold"]')!);
    expect(look.onLook).toHaveBeenCalledWith({ edgeWidth: 'bold' });
    const ghostRow = screen.getByText('Ghost style only').closest('.dm-row')!;
    expect(ghostRow.getAttribute('data-off')).toBe('1');
    expect(ghostRow.querySelector('input, button, select')).toBeNull();   // a muted line, not a greyed dead control
  });
  it('the opacity slider works for the ghost style', () => {
    const look = mk({ style: 'ghost' }, {}, 'style');
    fireEvent.input(screen.getByLabelText('Opacity'), { target: { value: '0.6' } });
    expect(look.onLook).toHaveBeenCalledWith({ ghostOpacity: 0.6 });
  });
  it('switches the projection', () => {
    const onChange = vi.fn();
    mk({}, { projection: { ortho: false, onChange } }, 'style');
    fireEvent.click(document.querySelector('[data-kind="projection"] [aria-checked="false"]')!);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('Scene tab', () => {
  it('changes the background, lighting, strength and reflections with labelled rows', () => {
    const look = mk({}, {}, 'scene');
    fireEvent.click(document.querySelector('[data-kind="background"] [data-v="gradient"]')!);
    expect(look.onLook).toHaveBeenCalledWith({ background: 'gradient' });
    expect(screen.getByRole('radiogroup', { name: 'Lighting' })).toBeTruthy();
    fireEvent.click(document.querySelector('[data-kind="lighting"] [data-v="flat"]')!);
    expect(look.onLook).toHaveBeenCalledWith({ light: 'flat' });
    fireEvent.input(screen.getByLabelText('Light strength'), { target: { value: '1.5' } });
    expect(look.onLook).toHaveBeenCalledWith({ intensity: 1.5 });
    fireEvent.click(screen.getByRole('switch', { name: 'Reflections' }));
    expect(look.onLook).toHaveBeenCalledWith({ reflections: false });
  });
  it('sky swatches include None, and the background row says the sky replaces it', () => {
    const onSky = vi.fn();
    mk({}, {}, 'scene'); cleanup();
    mk({ shader: { body: 'standard', sky: 'dusk', onBody: vi.fn(), onSky } }, {}, 'scene');
    expect(document.querySelector('[data-kind="background"]')).toBeNull();   // collapsed to one muted line
    expect(document.querySelector('.dm-row[data-off="1"]')!.textContent).toContain('Background');
    fireEvent.click(document.querySelector('[data-kind="sky"] [data-v="none"]')!);
    expect(onSky).toHaveBeenCalledWith('dusk');   // toggling the active sky turns it off
  });
});

describe('Appearance tab', () => {
  it('picks a colour from the palette and a material', () => {
    const look = mk({}, {}, 'appearance');
    fireEvent.click(screen.getByLabelText('#e8730c'));
    expect(look.onAppearance).toHaveBeenCalledWith({ color: '#e8730c' });
    expect((screen.getByLabelText('#c3ccd8') as HTMLElement).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('Material'), { target: { value: 'brushed' } });
    expect(look.onAppearance).toHaveBeenCalledWith({ material: 'brushed' });
  });
  it('picks any colour for the whole part, and marks the picker when the colour is not one of the dots', () => {
    const look = mk({ appearance: { color: '#123456', material: 'default' } }, {}, 'appearance');
    const input = document.querySelector('[data-part-look="color"] input[type="color"]') as HTMLInputElement;
    expect(input.value).toBe('#123456');
    expect(input.classList.contains('on')).toBe(true);
    fireEvent.input(input, { target: { value: '#abcdef' } });
    expect(look.onAppearance).toHaveBeenCalledWith({ color: '#abcdef' });
  });
  it('says what the appearance applies to: the whole part by default', () => {
    mk({}, {}, 'appearance');
    expect(document.querySelector('.applies-to')!.textContent).toBe('Applies to: Whole part (default)');
  });
  it('writes per-body appearance for the selected bodies, and shows a mixed state', () => {
    const onBodyLook = vi.fn();
    const target = { keys: ['@body:F1.S1', '@body:F2.S1'], count: 2, color: 'mixed', finish: undefined, opacity: 0.5, roughness: undefined };
    mk({ target, onBodyLook }, {}, 'appearance');
    expect(document.querySelector('.applies-to')!.textContent).toBe('Applies to: 2 selected bodies');
    expect(document.querySelector('[data-mixed="color"]')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('#e8730c'));
    expect(onBodyLook).toHaveBeenCalledWith(['@body:F1.S1', '@body:F2.S1'], { color: '#e8730c' });
    fireEvent.input(document.querySelector('[data-body-look="opacity"]')!, { target: { value: '40' } });
    expect(onBodyLook).toHaveBeenCalledWith(['@body:F1.S1', '@body:F2.S1'], { opacity: 0.4 });
    fireEvent.click(screen.getByText('Reset to part default'));
    expect(onBodyLook.mock.calls.at(-1)![1]).toMatchObject({ color: undefined, finish: undefined, opacity: undefined });
  });
  it('shader swatches are on this tab', () => {
    const onBody = vi.fn();
    mk({ shader: { body: 'standard', sky: null, onBody, onSky: vi.fn() } }, {}, 'appearance');
    fireEvent.click(document.querySelector('[data-kind="shader"] [data-v="zebra"]')!);
    expect(onBody).toHaveBeenCalledWith('zebra');
  });
});

describe('Layers tab extras', () => {
  it('Show all is always present and greyed with a reason when nothing is hidden', () => {
    const look = mk();
    const row = screen.getByText('Nothing is hidden').closest('.dm-row')!;
    expect((row.querySelector('.display-showall') as HTMLButtonElement).disabled).toBe(true);   // same label-left, control-right row as the others
    cleanup();
    const l2 = mk({ anyHidden: true });
    fireEvent.click(screen.getByText('Show all'));
    expect(l2.onShowAll).toHaveBeenCalled();
    expect(look).toBeTruthy();
  });
  it('has the sketch toggles only while sketching, and reports a change', () => {
    const show = { dimensions: true, relations: false, reference: true, colours: true, panel: false } as never;
    mk();
    expect(document.querySelector('[data-sketch-show]')).toBeNull();
    cleanup();
    const onToggle = vi.fn();
    mk({}, { sketch: { show, onToggle } });
    expect([...document.querySelectorAll('[data-sketch-show]')].map((x) => x.getAttribute('data-sketch-show'))).toEqual(['dimensions', 'relations', 'reference', 'colours']);
    fireEvent.click(document.querySelector('[data-sketch-show="relations"]')!);
    expect(onToggle).toHaveBeenCalledWith('relations', true);
  });
});

describe('Display panel tooltips', () => {
  it('the tabs, Style segments and Background swatches show an instant tip and keep no native title', () => {
    mk({}, {}, 'style');
    const targets = [document.querySelector('[role="tab"][data-tab="scene"]')!, document.querySelector('[data-kind="style"] [data-v="wireframe"]')!];
    for (const el of targets) {
      expect(el.hasAttribute('title')).toBe(false);
      fireEvent.pointerEnter(el, { pointerType: 'mouse' });
      expect(screen.getAllByRole('tooltip')).toHaveLength(1);
      fireEvent.pointerLeave(el, { pointerType: 'mouse' });
      expect(screen.queryByRole('tooltip')).toBeNull();
    }
    const seg = targets[1];
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));   // a focus tip is for the keyboard
    fireEvent.focus(seg);
    expect(screen.getByRole('tooltip').textContent).toContain(t('style.wireframe'));
    fireEvent.blur(seg);
    tab('scene');
    const sw = document.querySelectorAll('[data-kind="background"] [role="radio"]');
    fireEvent.pointerEnter(sw[0], { pointerType: 'mouse' }); fireEvent.pointerLeave(sw[0], { pointerType: 'mouse' }); fireEvent.pointerEnter(sw[1], { pointerType: 'mouse' });
    expect(screen.getAllByRole('tooltip')).toHaveLength(1);
    const tip = screen.getByRole('tooltip');
    expect(document.querySelector('.display-pop')!.contains(tip)).toBe(false);
  });
});

describe('Display panel placement', () => {
  // jsdom does no layout: give the three numbers the measure reads (the panel's natural height, the room in the host, the panel's top)
  const geo = (natural: number, host: number) => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('display-pop') ? natural : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('display-menu') ? host : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('display-pop') ? 200 : 0; });
  };
  afterEach(() => vi.restoreAllMocks());
  it('stays under the rail when the tab fits there', () => {
    geo(250, 476); mk();
    expect(document.querySelector('.display-pop')!.getAttribute('data-place')).toBe('below');
  });
  it('moves up beside the cube when the window is too short for the tab under the rail', () => {
    geo(430, 476); mk();
    expect(document.querySelector('.display-pop')!.getAttribute('data-place')).toBe('beside');
  });
});

describe('Display panel copy and layout rules', () => {
  it('unchecked layer boxes are drawn empty with a border; checked ones are filled (not the browser default)', () => {
    const css2 = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
    const box = css2.match(/\.dm-toggle input\[type="checkbox"\] \{[^}]*\}/)![0];
    expect(box).toContain('appearance: none');
    expect(box).toMatch(/border: 1\.5px solid var\(--g-text-2\)/);
    expect(box).toContain('background: transparent');
    expect(css2).toMatch(/\.dm-toggle input\[type="checkbox"\]:checked \{[^}]*background-color: var\(--g-accent\)/);
  });
  it('the Appearance tab label is not clipped', () => {
    const css2 = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
    expect(css2.match(/\.dm-tabs button \{[^}]*\}/g)!.join(' ')).not.toMatch(/overflow: hidden/);
  });
  const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
  it('every segmented option reads short: no tooltip sentence as a label', () => {
    for (const tabId of DISPLAY_TABS) {
      cleanup(); mk({}, { projection: { ortho: false, onChange: vi.fn() } }, tabId);
      for (const b of document.querySelectorAll('.dm-seg button')) {
        const txt = (b.textContent ?? '').trim();
        expect(txt.length, `${tabId}: "${txt}"`).toBeLessThanOrEqual(16);
        expect(txt, tabId).not.toMatch(/click for|\(/);
      }
    }
    cleanup(); mk({}, { projection: { ortho: false, onChange: vi.fn() } }, 'style');
    expect([...document.querySelectorAll('[data-kind="projection"] button')].map((b) => b.textContent)).toEqual(['Perspective', 'Parallel']);
  });
  it('helper lines wrap instead of ending in an ellipsis, and the body never scrolls on its own', () => {
    const small = css.match(/\.dm-lab small \{[^}]*\}/g)!.join(' ');
    expect(small).not.toMatch(/text-overflow: ellipsis/);
    expect(css.match(/\.dm-body \{[^}]*\}/g)!.join(' ')).not.toMatch(/overflow/);
    expect(css).toMatch(/\.display-pop::-webkit-scrollbar \{ display: none; \}/);
  });
  it('the five tabs are equal columns', () => {
    expect(css).toMatch(/\.dm-tabs \{ display: grid; grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
  });
});

describe('leaving ghost and see-through bodies', () => {
  it('the Style tab offers Make opaque while any body is see-through, and not otherwise', () => {
    const onClear = vi.fn();
    mk({ seeThrough: { count: 3, onClear } }, {}, 'style');
    expect(screen.getByText('3 bodies')).toBeTruthy();
    fireEvent.click(screen.getByText('Make opaque'));
    expect(onClear).toHaveBeenCalled();
    cleanup(); mk({ seeThrough: { count: 0, onClear } }, {}, 'style');
    expect(screen.queryByText('Make opaque')).toBeNull();
  });
  it('the body Opacity row has a Reset while it is under 100 percent, and double-click resets too', () => {
    const onBodyLook = vi.fn();
    const target = { keys: ['b1'], count: 1, color: undefined, finish: undefined, opacity: 0.3, roughness: undefined };
    mk({ target, onBodyLook }, {}, 'appearance');
    fireEvent.click(document.querySelector('[data-reset="opacity"]')!);
    expect(onBodyLook).toHaveBeenLastCalledWith(['b1'], { opacity: undefined });
    onBodyLook.mockClear();
    fireEvent.dblClick(document.querySelector('[data-body-look="opacity"]')!);
    expect(onBodyLook).toHaveBeenLastCalledWith(['b1'], { opacity: undefined });
    cleanup(); mk({ target: { ...target, opacity: undefined }, onBodyLook }, {}, 'appearance');
    expect(document.querySelector('[data-reset="opacity"]')).toBeNull();
  });
});
