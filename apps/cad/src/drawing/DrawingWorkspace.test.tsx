import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import { readFileSync, readdirSync } from 'node:fs';
import '../i18n';
import { drawingStrings } from '../locales/drawing';
import { DrawingWorkspace, type DrawingHost } from './DrawingWorkspace';
import { drawingHistory } from './history';
import { emptyDrawing, type DrawingDoc } from './model';
import type { DrawingQuery } from './layout';

afterEach(cleanup);

const box = (w: number, h: number) => ({
  min: [0, 0] as [number, number], max: [w, h] as [number, number],
  lines: [[0, 0, w, 0], [w, 0, w, h], [w, h, 0, h], [0, h, 0, 0]].map((p, i) => ({ k: 'e' as const, v: true, p, e: i })),
  edges: [0, 1, 2, 3].map((i) => ({ faces: [`F2.A${i}`, `F2.B${i}`], at: [i, i, 0], mid: [0, 0], ends: [[0, 0], [1, 1]] })),
});
const host = (over: Partial<DrawingHost> = {}): DrawingHost => ({
  partName: 'Plate', material: 'steel', upAxis: 'y', stored: undefined, features: [], revision: 'r1', hasBody: true,
  query: async (views) => views.map(() => box(60, 40)),
  pitches: async () => ({}), mass: async () => 142.6, bom: async () => [],
  onChange: () => {}, save: async () => {}, notify: () => {}, close: () => {}, ...over,
});

describe('DrawingWorkspace', () => {
  it('starts from the part: title and material in the title block, no views, the sheet panel', () => {
    render(<DrawingWorkspace host={host()} />);
    expect((document.querySelector('input[data-field=title]') as HTMLInputElement).value).toBe('Plate');
    expect((document.querySelector('input[data-field=material]') as HTMLInputElement).value).toBe('steel');
    expect(screen.getByText('The sheet has no views yet.')).toBeTruthy();
  });
  it('Standard views fills the sheet and reports the drawing to the host', async () => {
    const onChange = vi.fn();
    render(<DrawingWorkspace host={host({ onChange })} />);
    fireEvent.click(screen.getByTestId('cmd-dwg-standard'));
    await waitFor(() => expect(document.querySelector('.dwg-sheet svg')?.innerHTML).toContain('FRONT'));
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as DrawingDoc;
    expect(last.views.map((v) => v.label)).toEqual(['Front', 'Top', 'Right', 'Isometric']);
    expect(last.dims.length).toBeGreaterThan(0);
  });
  it('Undo and Redo step through sheet edits; typing in one field is one step', async () => {
    const onChange = vi.fn();
    render(<DrawingWorkspace host={host({ onChange })} />);
    const f = document.querySelector('input[data-field=author]') as HTMLInputElement;
    fireEvent.input(f, { target: { value: 'K' } }); fireEvent.input(f, { target: { value: 'Ki' } }); fireEvent.input(f, { target: { value: 'Kit' } });
    fireEvent.click(screen.getByTestId('cmd-dwg-undo'));
    expect((document.querySelector('input[data-field=author]') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByTestId('cmd-dwg-redo'));
    expect((document.querySelector('input[data-field=author]') as HTMLInputElement).value).toBe('Kit');
    expect((onChange.mock.calls[onChange.mock.calls.length - 1][0] as DrawingDoc).title.author).toBe('Kit');
  });
  it("the app's Undo and Redo (drawingHistory) act on the sheet while it is open, and let go when it closes", async () => {
    const { unmount } = render(<DrawingWorkspace host={host()} />);
    const h = () => drawingHistory.current!;
    expect(h().canUndo()).toBe(false);
    fireEvent.input(document.querySelector('input[data-field=author]') as HTMLInputElement, { target: { value: 'Kit' } });
    expect(h().canUndo()).toBe(true);
    h().undo();
    await waitFor(() => expect((document.querySelector('input[data-field=author]') as HTMLInputElement).value).toBe(''));
    expect(h().canRedo()).toBe(true);
    unmount();
    expect(drawingHistory.current).toBeNull();
  });
  it('a section the kernel could not cut is explained to the user (detail and hint), not dropped silently', async () => {
    const notify = vi.fn();
    const base = emptyDrawing('Plate');
    const mk = (id: string, extra: object) => ({ id, kind: 'std', label: id, x: [1, 0, 0], y: [0, 1, 0], pos: [100, 100], scale: null, hidden: true, tangent: false, centerlines: true, showLabel: true, ...extra });
    const stored = { ...base, views: [mk('V1', {}), mk('V2', { kind: 'section', parent: 'V1', side: 'right', cut: { dir: 'v', at: 5, letter: 'A' } })] };
    const query: DrawingQuery = async (views) => views.map((r) => (r.section ? { error: 'cutNoEffect', detail: 'boolean failed at the counterbore', hint: 'move the cut line' } : box(60, 40)));
    render(<DrawingWorkspace host={host({ notify, stored, query })} />);
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const [text, level] = notify.mock.calls[0];
    expect(text).toContain('boolean failed at the counterbore');
    expect(text).toContain('move the cut line');
    expect(level).toBe('error');
  });
  it('a stored drawing is shown again, and an edited title block field is saved', async () => {
    const onChange = vi.fn();
    const stored = { ...emptyDrawing('Plate'), title: { ...emptyDrawing('Plate').title, partNo: 'MP-1' } };
    render(<DrawingWorkspace host={host({ onChange, stored })} />);
    const f = document.querySelector('input[data-field=partNo]') as HTMLInputElement;
    expect(f.value).toBe('MP-1');
    fireEvent.input(f, { target: { value: 'MP-2' } });
    expect((onChange.mock.calls[onChange.mock.calls.length - 1][0] as DrawingDoc).title.partNo).toBe('MP-2');
    fireEvent.change(document.querySelector('.dwg-props select') as HTMLSelectElement, { target: { value: 'A4' } });
    const d = onChange.mock.calls[onChange.mock.calls.length - 1][0] as DrawingDoc;
    expect(d.sheet.size).toBe('A4');
    await waitFor(() => expect(document.querySelector('.dwg-sheet svg')?.getAttribute('viewBox')).toBe('0 0 297 210'));
  });
  it('the tools are a ribbon like the Part one: icons with names in Views / Annotate / Output / Edit groups; greyed buttons say why', async () => {
    const onChange = vi.fn();
    render(<DrawingWorkspace host={host({ onChange })} />);
    const bar = document.querySelector('.dwg-ribbon')!;
    expect([...bar.querySelectorAll('.rb-gtitle')].map((g) => g.textContent)).toEqual(['Sheet', 'Views', 'Annotate', 'Output', 'Edit']);
    const buttons = [...bar.querySelectorAll('.rb-groups button.slot-btn')];
    expect(buttons.length).toBeGreaterThan(15);
    expect(buttons.filter((b) => !b.querySelector('svg.icon') || b.querySelector('svg.icon')!.getAttribute('data-icon') === 'placeholder').map((b) => b.getAttribute('aria-label'))).toEqual([]);
    // an empty sheet: nothing to tidy, dimension or save yet, and the tooltip says why
    for (const id of ['dwg-tidy', 'dwg-auto-dim', 'dwg-pdf', 'dwg-svg', 'dwg-dxf', 'dwg-print', 'dwg-delete']) expect((screen.getByTestId('cmd-' + id) as HTMLButtonElement).disabled, id).toBe(true);
    // Add view is a menu of the seven standard views; picking one puts that view on the sheet
    fireEvent.click(screen.getByTestId('slot-dwg-add-view'));
    expect([...document.querySelectorAll('.slot-flyout .slot-name')].map((e) => e.textContent)).toEqual(['Front', 'Back', 'Right', 'Left', 'Top', 'Bottom', 'Isometric']);
    fireEvent.click(screen.getByTestId('cmd-dwg-add-left'));
    await waitFor(() => expect((onChange.mock.calls.at(-1)?.[0] as DrawingDoc | undefined)?.views.map((v) => v.label)).toEqual(['Left']));
    await waitFor(() => expect((screen.getByTestId('cmd-dwg-pdf') as HTMLButtonElement).disabled).toBe(false));
    // a tool button shows it is on, as on the Part ribbon
    fireEvent.click(screen.getByTestId('cmd-dwg-note'));
    expect(screen.getByTestId('cmd-dwg-note').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('cmd-dwg-select').getAttribute('aria-pressed')).toBe('false');
  });
  it('with no body the view tools say so instead of calling the kernel', async () => {
    const notify = vi.fn(); const query = vi.fn();
    render(<DrawingWorkspace host={host({ hasBody: false, notify, query })} />);
    expect((screen.getByTestId('cmd-dwg-standard') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('cmd-dwg-auto-dim'));
    expect(query).not.toHaveBeenCalled();
  });
});

describe('drawing strings', () => {
  it('every literal key used by the drawing code exists, and the dynamic families are complete', () => {
    const dir = `${process.cwd()}/apps/cad/src/drawing`;
    const bad: string[] = [];
    for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
      const text = readFileSync(`${dir}/${f}`, 'utf8');
      for (const m of text.matchAll(/\bt\('([A-Za-z0-9_.-]+)'/g)) if (!(m[1] in drawingStrings) && !m[1].endsWith('.')) bad.push(`${f}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
    for (const k of ['title', 'partNo', 'material', 'author', 'date', 'revision', 'mass', 'company']) expect(drawingStrings['drawing.field.' + k]).toBeTruthy();
    for (const k of ['std', 'proj', 'section', 'detail', 'aux']) expect(drawingStrings['drawing.kind.' + k]).toBeTruthy();
  });

  describe('two fingers on the sheet', () => {
    // jsdom has no PointerEvent and no layout: the events are mouse events carrying the pointer fields, and every box is 1000 x 700 at the origin
    const fire = (el: Element, type: string, id: number, x: number, y: number) => {
      for (const name of [type.toLowerCase(), type]) {
        const ev = new MouseEvent(name, { bubbles: true, clientX: x, clientY: y });
        Object.defineProperty(ev, 'pointerId', { value: id }); Object.defineProperty(ev, 'pointerType', { value: 'touch' });
        el.dispatchEvent(ev);
      }
    };
    const setup = async (onChange = vi.fn()) => {
      const rect = { left: 0, top: 0, width: 1000, height: 700, right: 1000, bottom: 700, x: 0, y: 0, toJSON: () => ({}) };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
      (Element.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
      render(<DrawingWorkspace host={host({ onChange })} />);
      fireEvent.click(screen.getByTestId('cmd-dwg-standard'));
      await waitFor(() => expect(document.querySelector('.dwg-sheet svg')?.innerHTML).toContain('FRONT'));
      return document.querySelector('.dwg-stage') as HTMLElement;
    };
    const tick = () => new Promise((r) => setTimeout(r, 30));
    const scaleOf = () => Number(/scale\(([\d.]+)\)/.exec((document.querySelector('.dwg-sheet') as HTMLElement).style.transform)?.[1]);

    it('spreading two fingers zooms the sheet and edits nothing', async () => {
      const onChange = vi.fn();
      const stage = await setup(onChange);
      const calls = onChange.mock.calls.length;
      const k0 = scaleOf();
      fire(stage, 'PointerDown', 1, 400, 300); fire(stage, 'PointerDown', 2, 500, 300);
      fire(stage, 'PointerMove', 1, 300, 300); fire(stage, 'PointerMove', 2, 600, 300);
      await tick();
      expect(scaleOf()).toBeGreaterThan(k0 * 2.5);
      fire(stage, 'PointerUp', 1, 300, 300); fire(stage, 'PointerUp', 2, 600, 300);
      expect(onChange.mock.calls.length).toBe(calls);
    });

    it('a second finger puts back a view the first one had started to drag', async () => {
      const stage = await setup();
      // find a spot that grabs a view: the one whose drag changes the drawing
      let moved = false, grabbed = '', start = '';
      for (const [x, y] of [[250, 250], [500, 350], [300, 400], [650, 300], [400, 200]]) {
        start = document.querySelector('.dwg-sheet svg')!.innerHTML;   // before the finger: nothing selected, nothing moved
        fire(stage, 'PointerDown', 1, x, y); await tick();
        grabbed = document.querySelector('.dwg-sheet svg')!.innerHTML;   // selected, not moved yet
        fire(stage, 'PointerMove', 1, x + 80, y + 40); await tick();
        if (document.querySelector('.dwg-sheet svg')!.innerHTML !== grabbed) { moved = true; break; }
        fire(stage, 'PointerUp', 1, x + 80, y + 40);
      }
      expect(moved).toBe(true);
      fire(stage, 'PointerDown', 2, 800, 600); await tick();
      expect(document.querySelector('.dwg-sheet svg')!.innerHTML).toBe(start);   // the view is back, and the second finger leaves it unselected too
    });

    it('a pinch that starts on a view does not select it', async () => {
      const stage = await setup();
      for (const [x, y] of [[250, 250], [500, 350], [300, 400], [650, 300], [400, 200]]) {
        fire(stage, 'PointerDown', 1, x, y); await tick();
        const picked = !!document.querySelector('.dwg-sel-block h4');
        fire(stage, 'PointerDown', 2, x + 100, y); await tick();
        fire(stage, 'PointerMove', 2, x + 200, y); fire(stage, 'PointerUp', 2, x + 200, y); fire(stage, 'PointerUp', 1, x, y); await tick();
        if (picked) { expect(document.querySelector('.dwg-sel-block h4')).toBeNull(); return; }
      }
      throw new Error('no spot grabbed a view');
    });

    it('selecting a view puts its editor first and folds Sheet and Title block away; nothing selected leaves them open', async () => {
      const stage = await setup();
      const fold = () => document.querySelector('details.dwg-fold') as HTMLDetailsElement;
      expect(fold().open).toBe(true);
      let picked = false;
      for (const [x, y] of [[250, 250], [500, 350], [300, 400], [650, 300], [400, 200]]) {
        fire(stage, 'PointerDown', 1, x, y); await tick(); fire(stage, 'PointerUp', 1, x, y); await tick();
        if (document.querySelector('.dwg-sel-block h4')) { picked = true; break; }
      }
      expect(picked).toBe(true);
      expect(fold().open).toBe(false);
      const block = document.querySelector('.dwg-sel-block')!;
      expect(block.compareDocumentPosition(fold()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('the panel handle (shown on narrow screens) is shut with nothing selected, opens by itself on a selection, and toggles', async () => {
      const stage = await setup();
      const handle = () => document.querySelector('.dwg-props-handle') as HTMLButtonElement;
      expect(handle().getAttribute('aria-expanded')).toBe('false');
      for (const [x, y] of [[250, 250], [500, 350], [300, 400], [650, 300], [400, 200]]) {
        fire(stage, 'PointerDown', 1, x, y); await tick(); fire(stage, 'PointerUp', 1, x, y); await tick();
        if (document.querySelector('.dwg-sel-block h4')) break;
      }
      expect(handle().getAttribute('aria-expanded')).toBe('false');   // opens after the finger is lifted, not under it (the layout shift would put the handle under the tap's click)
      await new Promise((r) => setTimeout(r, 450)); await tick();
      expect(handle().getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(handle()); await tick();
      expect(handle().getAttribute('aria-expanded')).toBe('false');
    });

    it('the + and - buttons zoom without a wheel', async () => {
      await setup();
      const k0 = scaleOf();
      fireEvent.click(screen.getByLabelText('Zoom in')); await tick();
      expect(scaleOf()).toBeCloseTo(k0 * 1.5, 2);
      fireEvent.click(screen.getByLabelText('Zoom out')); await tick();
      expect(scaleOf()).toBeCloseTo(k0, 2);
    });
  });

  describe('tool chips (the keys a touch screen lacks)', () => {
    it('a tool shows Stop tool and the option chip; Stop tool goes back to Select', () => {
      render(<DrawingWorkspace host={host()} />);
      expect(document.querySelector('.dwg-chips')).toBeNull();
      fireEvent.click(screen.getByTestId('cmd-dwg-dim'));
      expect(screen.getByRole('toolbar', { name: 'Tool options' })).toBeTruthy();
      const radius = screen.getByText('Radius');
      expect(radius.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(radius);
      expect(screen.getByText('Radius').getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByText('Stop tool'));
      expect(document.querySelector('.dwg-chips')).toBeNull();
    });
    it('Standard views over a sheet that has views asks first: Keep leaves it, Replace goes on', async () => {
      const onChange = vi.fn();
      render(<DrawingWorkspace host={host({ onChange })} />);
      fireEvent.click(screen.getByTestId('cmd-dwg-standard'));
      await waitFor(() => expect(document.querySelector('.dwg-sheet svg')?.innerHTML).toContain('FRONT'));
      const n = onChange.mock.calls.length;
      fireEvent.click(screen.getByTestId('cmd-dwg-standard'));
      expect(screen.getByText('Replace all views and dimensions?')).toBeTruthy();
      fireEvent.click(screen.getByText('Keep'));
      expect(onChange.mock.calls.length).toBe(n);
      expect(document.querySelector('.dwg-chips')).toBeNull();
      fireEvent.click(screen.getByTestId('cmd-dwg-standard'));
      fireEvent.click(screen.getByText('Replace'));
      await waitFor(() => expect(onChange.mock.calls.length).toBeGreaterThan(n));
    });
  });
});

describe('an empty sheet', () => {
  it('has the button that fills it', async () => {
    const onChange = vi.fn();
    render(<DrawingWorkspace host={host({ onChange })} />);
    const b = document.querySelector('.dwg-empty button') as HTMLButtonElement;
    expect(b.textContent).toBe('Add standard views');
    fireEvent.click(b);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
  });
  it('has none when there is no solid to draw', () => {
    render(<DrawingWorkspace host={host({ hasBody: false })} />);
    expect(document.querySelector('.dwg-empty button')).toBeNull();
  });
});
