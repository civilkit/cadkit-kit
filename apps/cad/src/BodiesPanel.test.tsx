import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/preact';
import { BodiesPanel, rowWindow, VIRTUAL_MIN, type BodiesPanelProps } from './BodiesPanel';
import type { BodyRow } from './bodies';

afterEach(cleanup);

const row = (key: string, name: string, extra: Partial<BodyRow> = {}): BodyRow => ({ key, name, named: true, faces: [key], edges: [], origin: null, volume: 1500, look: {}, hidden: false, ...extra });
function setup(over: Partial<BodiesPanelProps> = {}) {
  const p = { rows: [row('@body:a', 'Panel'), row('@body:b', 'Tach lens', { look: { opacity: 0.18, color: '#b9c7d6' } }), row('@body:c', 'Needle', { hidden: true })], selected: [] as string[],
    onSelect: vi.fn(), onToggleHidden: vi.fn(), onSolo: vi.fn(), onShowAll: vi.fn(), onHideOthers: vi.fn(), onRename: vi.fn(), onLook: vi.fn(), ...over };
  const r = render(<BodiesPanel {...p} />);
  const li = (k: string) => r.container.querySelector(`li[data-key="${k}"]`) as HTMLElement;
  return { p, r, li };
}

describe('BodiesPanel made-by line', () => {
  it('shows the feature that made each body under its name, when the app can name it', () => {
    const rows = [row('@body:a', 'History', { origin: 'F2' }), row('@body:b', 'Original (STEP)', { origin: 'F9' }), row('@body:c', 'Loose', { origin: null })];
    const { li } = setup({ rows, madeBy: (o) => (o === 'F2' ? 'Boss-Extrude1' : null) });
    expect(li('@body:a').querySelector('.body-origin')!.textContent).toBe('made by Boss-Extrude1');
    expect(li('@body:b').querySelector('.body-origin')).toBeNull();
    expect(li('@body:c').querySelector('.body-origin')).toBeNull();
    expect(li('@body:a').querySelector('.body-name')!.textContent).toBe('History');
  });
});

describe('BodiesPanel kind line', () => {
  it('says solid or surface and the face count under each name when asked (a view-only import)', () => {
    const rows = [row('@body:a', 'Housing-solid1', { faces: ['a', 'b', 'c'] }), row('@body:b', 'Skin', { faces: ['d'], surface: true })];
    const { li } = setup({ rows, kindLine: true });
    expect(li('@body:a').querySelector('.body-origin')!.textContent).toBe('solid, 3 faces');
    expect(li('@body:b').querySelector('.body-origin')!.textContent).toBe('surface, 1 faces');
  });
});

describe('BodiesPanel slow second click', () => {
  it('renames the only selected body after a slow second click', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(10_000);
      const { r, li } = setup({ selected: ['@body:a'] });
      fireEvent.click(li('@body:a'));
      vi.advanceTimersByTime(900);
      fireEvent.click(li('@body:a'));
      act(() => { vi.advanceTimersByTime(400); });
      expect(r.container.querySelector('input.body-name-edit')).not.toBeNull();
    } finally { vi.useRealTimers(); }
  });
});

describe('BodiesPanel', () => {
  it('lists each body with its name, volume, eye and solo button, and counts bodies and hidden ones', () => {
    const { r, li } = setup();
    expect(r.container.querySelectorAll('li.body-row')).toHaveLength(3);
    expect(li('@body:a').textContent).toContain('Panel');
    expect(li('@body:a').textContent).toContain('1.5 cm³');
    expect(r.container.querySelector('.bodies-count')!.textContent).toBe('3 bodies · 1 hidden');
    expect(li('@body:c').classList.contains('off')).toBe(true);
    expect(li('@body:c').querySelector('.body-eye svg')!.getAttribute('data-icon')).toBe('eye-off');
    expect(li('@body:a').querySelector('.body-eye')!.getAttribute('aria-label')).toBe('Hide body: Panel');
    expect(li('@body:a').querySelector('.body-solo')!.getAttribute('aria-label')).toBe('Show only this body: Panel');
  });
  it('the eye, solo and row clicks each call their own handler', () => {
    const { p, li } = setup();
    fireEvent.click(li('@body:a').querySelector('.body-eye')!);
    expect(p.onToggleHidden).toHaveBeenCalledWith('@body:a');
    expect(p.onSelect).not.toHaveBeenCalled();
    fireEvent.click(li('@body:b').querySelector('.body-solo')!);
    expect(p.onSolo).toHaveBeenCalledWith('@body:b');
    fireEvent.click(li('@body:b'));
    expect(p.onSelect).toHaveBeenCalledWith('@body:b', false);
    fireEvent.click(li('@body:a'), { shiftKey: true });
    expect(p.onSelect).toHaveBeenLastCalledWith('@body:a', true);
  });
  it('Space on a focused row toggles its eye; Enter selects; arrows move focus; F2 renames', () => {
    const { p, li } = setup();
    li('@body:a').focus();
    fireEvent.keyDown(li('@body:a'), { key: ' ' });
    expect(p.onToggleHidden).toHaveBeenCalledWith('@body:a');
    fireEvent.keyDown(li('@body:a'), { key: 'Enter' });
    expect(p.onSelect).toHaveBeenCalledWith('@body:a', false);
    fireEvent.keyDown(li('@body:a'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(li('@body:b'));
    fireEvent.keyDown(li('@body:b'), { key: 'F2' });
    const input = li('@body:b').querySelector('input.body-name-edit') as HTMLInputElement;
    expect(input.value).toBe('Tach lens');
    fireEvent.input(input, { target: { value: 'Glass lens' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(p.onRename).toHaveBeenCalledWith('@body:b', 'Glass lens');
  });
  it('Space on the eye button itself is the button\'s own click, not a second toggle', () => {
    const { p, li } = setup();
    fireEvent.keyDown(li('@body:a').querySelector('.body-eye')!, { key: ' ' });
    expect(p.onToggleHidden).not.toHaveBeenCalled();
  });
  it('Show all and Hide others', () => {
    const { p, r } = setup({ selected: ['@body:a'] });
    const [showAll, hideOthers] = Array.from(r.container.querySelectorAll<HTMLButtonElement>('.bodies-actions button'));
    fireEvent.click(showAll); fireEvent.click(hideOthers);
    expect(p.onShowAll).toHaveBeenCalled();
    expect(p.onHideOthers).toHaveBeenCalled();
  });
  it('Hide others needs a selection and Show all needs something hidden', () => {
    const { r } = setup({ rows: [row('@body:a', 'A'), row('@body:b', 'B')] });
    const [showAll, hideOthers] = Array.from(r.container.querySelectorAll<HTMLButtonElement>('.bodies-actions button'));
    expect(showAll.disabled).toBe(true);
    expect(hideOthers.disabled).toBe(true);
  });
  it('a body has a clear coat slider, and a texture choice when the app has the online library', () => {
    const { p, r } = setup({ selected: ['@body:a'] });
    const group = r.container.querySelector('.body-look')!;
    const coat = group.querySelector('input[id$="-cc"]') as HTMLInputElement;
    expect(coat.value).toBe('0');
    fireEvent.input(coat, { target: { value: '40' } });
    expect(p.onLook).toHaveBeenLastCalledWith('@body:a', { clearcoat: 0.4 });
    fireEvent.input(coat, { target: { value: '0' } });
    expect(p.onLook).toHaveBeenLastCalledWith('@body:a', { clearcoat: undefined });
    expect(r.container.querySelector('[data-testid=body-texture]')).toBeNull();   // no library: no half-working picker
    cleanup();
    const lib = { enabled: false, onEnable: vi.fn(), list: async () => [] };
    const t2 = setup({ selected: ['@body:a'], rows: [row('@body:a', 'Panel', { look: { texture: { source: 'polyhaven', id: 'oak_plank', name: 'Oak Plank' } } })], library: lib });
    const box = t2.r.container.querySelector('[data-testid=body-texture]')!;
    expect(box.textContent).toContain('Oak Plank');
    fireEvent.click(Array.from(box.querySelectorAll('button')).find((b) => b.textContent === 'Remove texture')!);
    expect(t2.p.onLook).toHaveBeenLastCalledWith('@body:a', { texture: undefined });
  });
  it('says that a texture shows only on a body that is not see-through', () => {
    const { r } = setup({ selected: ['@body:a'], rows: [row('@body:a', 'Panel', { look: { opacity: 0.5, texture: { source: 'polyhaven', id: 'oak_plank' } } })], library: { enabled: false, onEnable: () => {}, list: async () => [] } });
    expect(r.container.querySelector('[data-testid=body-texture]')!.textContent).toContain('not see-through');
  });
  it('the selected body shows its appearance: colour, opacity and finish go to onLook; Glass sets all three', () => {
    const { p, r } = setup({ selected: ['@body:b'] });
    const group = r.container.querySelector('.body-look')!;
    expect(group.getAttribute('aria-label')).toBe('Appearance: Tach lens');
    const range = group.querySelector('input[type=range]') as HTMLInputElement;
    expect(range.value).toBe('18');
    expect(group.textContent).toContain('Very clear bodies are not picked');
    fireEvent.input(range, { target: { value: '60' } });
    expect(p.onLook).toHaveBeenLastCalledWith('@body:b', { opacity: 0.6 });
    fireEvent.input(range, { target: { value: '100' } });
    expect(p.onLook).toHaveBeenLastCalledWith('@body:b', { opacity: undefined });
    fireEvent.change(group.querySelector('select')!, { target: { value: 'chrome' } });
    expect(p.onLook).toHaveBeenLastCalledWith('@body:b', { finish: 'chrome' });
    fireEvent.click(Array.from(group.querySelectorAll('button')).find((b) => b.textContent === 'Glass')!);
    expect(p.onLook).toHaveBeenLastCalledWith('@body:b', { color: '#b9c7d6', opacity: 0.18, finish: 'glass' });
  });
  it('says so when there is no solid', () => {
    const { r } = setup({ rows: [] });
    expect(r.container.textContent).toContain('No solid yet.');
  });
  it('the edit buttons follow the selection: copy needs one body, combine at least two, delete at least one', () => {
    const edits = { onCopy: vi.fn(), onRemove: vi.fn(), onCombine: vi.fn() };
    const btn = (r: ReturnType<typeof setup>['r'], label: string) => [...r.container.querySelectorAll<HTMLButtonElement>('.bodies-edit button')].find((b) => b.textContent === label)!;
    const none = setup(edits);
    for (const l of ['Copy', 'Delete', 'Join', 'Cut', 'Intersect', 'Split']) expect(btn(none.r, l).disabled, l).toBe(true);
    cleanup();
    const one = setup({ ...edits, selected: ['@body:a'] });
    expect([btn(one.r, 'Copy').disabled, btn(one.r, 'Delete').disabled, btn(one.r, 'Join').disabled]).toEqual([false, false, true]);
    fireEvent.click(btn(one.r, 'Copy'));
    expect(edits.onCopy).toHaveBeenCalledWith('@body:a');
    cleanup();
    const two = setup({ ...edits, selected: ['@body:b', '@body:a'] });
    expect([btn(two.r, 'Copy').disabled, btn(two.r, 'Join').disabled, btn(two.r, 'Cut').disabled, btn(two.r, 'Intersect').disabled, btn(two.r, 'Split').disabled]).toEqual([true, false, false, false, false]);
    fireEvent.click(btn(two.r, 'Cut'));
    expect(edits.onCombine).toHaveBeenCalledWith('cut', ['@body:b', '@body:a']);   // the first selected keeps the result
    fireEvent.click(btn(two.r, 'Split'));
    expect(edits.onCombine).toHaveBeenLastCalledWith('split', ['@body:b', '@body:a']);   // the first selected is split by the others
    fireEvent.click(btn(two.r, 'Delete'));
    expect(edits.onRemove).toHaveBeenCalledWith(['@body:b', '@body:a']);
  });
  it('without the edit handlers the panel shows no edit buttons', () => {
    expect(setup().r.container.querySelector('.bodies-edit')).toBeNull();
  });
});

describe('BodiesPanel Isolate', () => {
  it('the Isolate button runs the isolate action; while isolating a pill says how many stay solid and Exit runs the exit', () => {
    const onIsolate = vi.fn(), onExitIsolate = vi.fn();
    const { r } = setup({ onIsolate, onExitIsolate });
    expect(r.container.querySelector('[data-testid="isolated-pill"]')).toBeNull();
    fireEvent.click(r.container.querySelector('[data-action="isolate"]')!);
    expect(onIsolate).toHaveBeenCalledTimes(1);
    r.rerender(<BodiesPanel {...setup({ onIsolate, onExitIsolate }).p} isolated={2} />);
    const pill = r.container.querySelector('[data-testid="isolated-pill"]')!;
    expect(pill.textContent).toContain('Isolated: 2 kept solid');
    fireEvent.click(pill.querySelector('[data-action="exit-isolate"]')!);
    expect(onExitIsolate).toHaveBeenCalledTimes(1);
  });
});

describe('BodiesPanel rows drawn again only when they change', () => {
  it('a row keeps its element when nothing it shows changed, follows a change of its own, and its buttons call the latest handlers', () => {
    const { p, r, li } = setup();
    const a = li('@body:a'), b = li('@body:b');
    const onToggleHidden = vi.fn();
    const rows = [p.rows[0], { ...p.rows[1], hidden: true }, p.rows[2]].map((x) => ({ ...x }));   // new objects, as every list rebuild makes
    r.rerender(<BodiesPanel {...p} rows={rows} onToggleHidden={onToggleHidden} />);
    expect(li('@body:a')).toBe(a);
    expect(li('@body:b')).toBe(b);
    expect(li('@body:b').classList.contains('off')).toBe(true);
    expect(li('@body:a').classList.contains('off')).toBe(false);
    fireEvent.click(li('@body:a').querySelector('.body-eye')!);
    expect(onToggleHidden).toHaveBeenCalledWith('@body:a');
    expect(p.onToggleHidden).not.toHaveBeenCalled();
    r.rerender(<BodiesPanel {...p} rows={rows} selected={['@body:a']} onToggleHidden={onToggleHidden} />);
    expect(li('@body:a').classList.contains('sel')).toBe(true);
  });
});

describe('BodiesPanel long lists draw only the rows in and near view', () => {
  it('rowWindow: the rows overlapping the view and the margin around it', () => {
    const tops = Array.from({ length: 101 }, (_, i) => i * 10);   // 100 rows of 10 px
    expect(rowWindow(tops, 100, { top: 200, bottom: 300 }, 50)).toEqual({ from: 15, to: 35 });
    expect(rowWindow(tops, 100, { top: 0, bottom: 100 }, 0)).toEqual({ from: 0, to: 10 });
    expect(rowWindow(tops, 100, { top: 5000, bottom: 5100 }, 0)).toEqual({ from: 99, to: 100 });   // past the end: still the last row
    expect(rowWindow([0], 0, { top: 0, bottom: 100 })).toEqual({ from: 0, to: 0 });
  });

  // a 300 px panel that scrolls; jsdom lays nothing out, so the scroller's height and the list's position are given here (rows count 27 px + 1 px gap)
  const N = 1000;
  const many = (): BodyRow[] => Array.from({ length: N }, (_, i) => row(`@body:${i}`, `Body ${i}`));
  function setupLong(over: Partial<BodiesPanelProps> = {}) {
    let sc: HTMLElement | null = null;
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = this.tagName === 'UL' ? -(sc?.scrollTop ?? 0) : 0;
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    const scRef = (el: HTMLDivElement | null) => {
      if (!el || sc) return;
      sc = el;
      Object.defineProperty(el, 'clientHeight', { configurable: true, value: 300 });
      Object.defineProperty(el, 'scrollTop', { configurable: true, writable: true, value: 0 });
    };
    const p = { rows: many(), selected: [] as string[], onSelect: vi.fn(), onToggleHidden: vi.fn(), onSolo: vi.fn(), onShowAll: vi.fn(), onHideOthers: vi.fn(), onRename: vi.fn(), onLook: vi.fn(), ...over };
    const r = render(<div ref={scRef} style={{ overflowY: 'auto', height: '300px' }}><BodiesPanel {...p} /></div>);
    const keys = () => [...r.container.querySelectorAll<HTMLElement>('li.body-row')].map((li) => Number(li.dataset.key!.split(':')[1]));
    const scrollTo = async (y: number) => { sc!.scrollTop = y; await act(async () => { sc!.dispatchEvent(new Event('scroll')); await new Promise((ok) => setTimeout(ok, 40)); }); };
    return { p, r, keys, scrollTo, sc: () => sc!, done: () => spy.mockRestore() };
  }

  it('a list this long draws a window of rows with spacers for the rest, and the window follows the scroll', async () => {
    expect(N).toBeGreaterThanOrEqual(VIRTUAL_MIN);
    const t = setupLong();
    try {
      let k = t.keys();
      expect(k[0]).toBe(0);
      expect(k.length).toBeLessThan(60);                    // 300 px of view and 500 px of margin: ~29 rows, not 1000
      expect(k.length).toBeGreaterThan(10);
      const spacer = t.r.container.querySelector<HTMLElement>('li.body-spacer')!;
      expect(parseFloat(spacer.style.height)).toBeCloseTo((N - k.length) * 28 - 1, 0);   // the list keeps its full height
      await t.scrollTo(500 * 28);
      k = t.keys();
      expect(k).toContain(500);
      expect(k).toContain(510);
      expect(k).not.toContain(0);
      expect(k.length).toBeLessThan(60);
      expect(t.r.container.querySelectorAll('li.body-spacer')).toHaveLength(2);
      expect(t.r.container.querySelector('li[data-key="@body:500"]')!.getAttribute('aria-posinset')).toBe('501');
      expect(t.r.container.querySelector('li[data-key="@body:500"]')!.getAttribute('aria-setsize')).toBe(String(N));
    } finally { t.done(); }
  });

  it('arrow keys move focus past the drawn rows: the next row is drawn and focused', async () => {
    const t = setupLong();
    try {
      const last = Math.max(...t.keys());
      const li = t.r.container.querySelector<HTMLElement>(`li[data-key="@body:${last}"]`)!;
      li.focus();
      await act(async () => { fireEvent.keyDown(li, { key: 'ArrowDown' }); await new Promise((ok) => setTimeout(ok, 40)); });
      expect((document.activeElement as HTMLElement).dataset.key).toBe(`@body:${last + 1}`);
      expect(t.sc().scrollTop).toBeGreaterThan(0);          // scrolled so the focused row is in view
      // Space and Enter still act on the focused row
      fireEvent.keyDown(document.activeElement!, { key: ' ' });
      expect(t.p.onToggleHidden).toHaveBeenCalledWith(`@body:${last + 1}`);
    } finally { t.done(); }
  });

  it('a body selected elsewhere whose row is out of sight is scrolled into view and drawn', async () => {
    const t = setupLong();
    try {
      await act(async () => { t.r.rerender(<div style={{ overflowY: 'auto', height: '300px' }}><BodiesPanel {...t.p} selected={['@body:800']} /></div>); await new Promise((ok) => setTimeout(ok, 40)); });
      expect(t.keys()).toContain(800);
      expect(t.r.container.querySelector('li[data-key="@body:800"]')!.classList.contains('sel')).toBe(true);
      const y = t.sc().scrollTop;
      expect(y).toBeGreaterThan(800 * 28 - 300);
      expect(y).toBeLessThan(800 * 28);
      // a selection of a row already in view does not move the list
      await act(async () => { t.r.rerender(<div style={{ overflowY: 'auto', height: '300px' }}><BodiesPanel {...t.p} selected={['@body:801']} /></div>); await new Promise((ok) => setTimeout(ok, 40)); });
      expect(t.sc().scrollTop).toBe(y);
    } finally { t.done(); }
  });

  it('a long list that is not laid out (no scroller height) draws every row', () => {
    const p = { rows: many(), selected: [] as string[], onSelect: vi.fn(), onToggleHidden: vi.fn(), onSolo: vi.fn(), onShowAll: vi.fn(), onHideOthers: vi.fn(), onRename: vi.fn(), onLook: vi.fn() };
    const r = render(<BodiesPanel {...p} />);
    expect(r.container.querySelectorAll('li.body-row')).toHaveLength(N);
  });
});

describe('BodiesPanel groups', () => {
  it('splits solids and surfaces into two collapsible groups with counts, and remembers a closed one', () => {
    localStorage.clear();
    const rows = [row('@body:a', 'Block'), row('@body:b', 'Skin', { surface: true }), row('@body:c', 'Skin 2', { surface: true })];
    const { r, li } = setup({ rows });
    const heads = [...r.container.querySelectorAll('.lc-group')] as HTMLElement[];
    expect(heads.map((h) => h.textContent)).toEqual(['Solids1', 'Surfaces2']);
    fireEvent.click(heads[1]);
    expect(li('@body:b')).toBeNull();
    expect(li('@body:a')).not.toBeNull();
    expect(localStorage.getItem('cad.left.groups')).toContain('bodies.surfaces');
    localStorage.clear();
  });
  it('draws no groups while every body is of one kind', () => {
    const { r } = setup();
    expect(r.container.querySelector('.lc-group')).toBeNull();
  });
  it('gives the eye and the solo button an instant tooltip instead of a native title', () => {
    const { li } = setup();
    const eye = li('@body:a').querySelector('.body-eye') as HTMLElement;
    expect(eye.getAttribute('title')).toBeNull();
    fireEvent.pointerEnter(eye);
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Hide');
  });
});
