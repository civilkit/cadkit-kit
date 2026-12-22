import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import type { PartDoc } from '@ck/part-model';
import { FeatureEditor } from '@kit/ui';
import { optionsFor } from './FeatureOptions';
import { quietMatePosition } from './controller';
import { creatorCommands } from './featureCreators';
import { previewRefused } from './previewState';
import { cellDefaultSize, cellGridOps } from './featureCreators';
import { previewRefusal } from './previewState';
import { areaPatch, fillPatch, markerOf, newCellGrid, shapePatch, sizePatch, spacingPatch } from './cellGrid';
import { reasonOf, adviceOf } from '@kit/viewdata';
import './i18n';

afterEach(cleanup);
type Wire = Record<string, unknown>;
const doc = (...f: Wire[]): PartDoc => ({ format: 'ck-part', version: 1, name: 't', features: f, seq: 9 }) as unknown as PartDoc;

describe('cell grid helpers', () => {
  it('a new grid is a honeycomb of through holes sized from the body', () => {
    const g = newCellGrid('F2.C1', 6);
    expect(g).toMatchObject({ type: 'cellGrid', face: 'F2.C1', shape: 'hex', size: 6, web: 1.8, stagger: true, depth: 'through', keepPartial: false, rows: 4, columns: 6 });
  });
  it('rect and slot cells have two sizes, circle and hex one', () => {
    expect(shapePatch({ shape: 'hex', size: 6 }, 'rect')).toEqual({ shape: 'rect', size: [6, 6] });
    expect(shapePatch({ shape: 'hex', size: 6 }, 'slot')).toEqual({ shape: 'slot', size: [6, 12] });
    expect(shapePatch({ shape: 'rect', size: [4, 9] }, 'circle')).toEqual({ shape: 'circle', size: 4 });
    expect(sizePatch({ shape: 'rect', size: [4, 9] }, 1, 7)).toEqual({ size: [4, 7] });
    expect(sizePatch({ shape: 'hex', size: 4 }, 0, 7)).toEqual({ size: 7 });
  });
  it('spacing switches between the wall and the centre pitch without changing the picture', () => {
    expect(spacingPatch({ web: 2 }, 'pitch', [6, 6])).toEqual({ web: null, pitch: [8, 8] });
    expect(spacingPatch({ pitch: [8, 8] }, 'web', [6, 6])).toEqual({ pitch: null, web: 2 });
  });
  it('a filled area replaces the count; an empty width means all the way round', () => {
    expect(fillPatch('area', 5)).toMatchObject({ rows: null, columns: null, area: { width: 40, height: 25 } });
    expect(fillPatch('count', 5)).toEqual({ area: null, rows: 4, columns: 6 });
    expect(areaPatch({ area: { width: 40, height: 25, offset: [0, 0] } }, 'width', '')).toEqual({ area: { height: 25, offset: [0, 0] } });
    expect(areaPatch({ area: { height: 25, offset: [0, 0] } }, 'dx', 3)).toEqual({ area: { height: 25, offset: [3, 0] } });
  });
  it('reads the kernel marker', () => {
    expect(markerOf({ cells: 39, columns: 7, rows: 6, pitch: [8, 7], shape: 'hex', surface: 'plane' })).toMatchObject({ cells: 39, columns: 7, rows: 6 });
    expect(markerOf(null)).toBeNull();
  });
});

describe('the Cell grid command', () => {
  const box = { min: [0, 0, 0], max: [100, 60, 10] };
  const ctx = (selection: string[], mode = 'face') => ({ doc: doc(), selection, mode, box, selectedId: null }) as never;
  it('takes exactly one picked face of a body', () => {
    expect(cellGridOps(ctx(['F1.C1']))).toHaveLength(1);
    expect(cellGridOps(ctx([]))).toBeNull();
    expect(cellGridOps(ctx(['F1.C1', 'F1.C2']))).toBeNull();
  });
});

describe('Cell grid form', () => {
  const feature = (): Wire => ({ ...newCellGrid('F1.C1', 6), id: 'F3' });
  const mount = (f: Wire, marker: Wire | null) => {
    const drafts: Wire[] = [];
    const r = render(<FeatureEditor feature={f} onDraft={(x) => drafts.push(x)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc(f), { closeWithLine() {}, joinGaps() {}, asSurface() {}, marker: () => marker })} />);
    return { ...r, drafts, q: (s: string) => r.container.querySelector(s) as HTMLElement | null };
  };
  it('shows the live cell count from the kernel marker, and a wait line before it', () => {
    expect(mount(feature(), { cells: 39, columns: 7, rows: 6, shape: 'hex', surface: 'plane' }).q('[data-testid="cell-grid-count"]')!.textContent).toContain('39 (7 across, 6 along)');
    expect(mount(feature(), null).q('[data-testid="cell-grid-count"]')!.textContent).toContain('Counting');
  });
  it('rect shows a height field, hex does not; Fill an area swaps rows and columns for the area', () => {
    const m = mount(feature(), null);
    expect(m.q('[data-path="size.1"]')).toBeNull();
    expect(m.q('[data-path="rows"]')).toBeTruthy();
    const sel = m.q('[data-path="fill"] select') as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: 'area' } });
    const last = m.drafts[m.drafts.length - 1];
    expect(last.rows == null && last.columns == null).toBe(true);
    expect(last.area).toBeTruthy();
  });
  it('Fit to the area: choosing it works out the size and wall, the rim and counts re-work them, the size and spacing fields go', () => {
    const f = { ...feature(), size: 6, web: 2, margin: 2 };
    const m = mount(f, null);
    fireEvent.change(m.q('[data-path="fill"] select') as HTMLSelectElement, { target: { value: 'fit' } });
    const last = m.drafts[m.drafts.length - 1];
    expect(last.area).toBeTruthy();
    expect(last.rows).toBe(4);
    expect(last.columns).toBe(6);
    expect(Number(last.size)).toBeCloseTo(6, 1);
    // the same feature opened in Fit mode, on the 80 x 50 plate of the design note
    const fit = mount({ ...f, margin: 2, rows: 5, columns: 10, area: { width: 80, height: 50, offset: [0, 0] } }, { cells: 50, columns: 10, rows: 5, shape: 'hex', surface: 'plane' });
    expect(fit.q('[data-path="size"]')).toBeNull();
    expect(fit.q('[data-path="spacing"]')).toBeNull();
    expect(fit.q('[data-path="keepPartial"]')).toBeNull();
    expect(fit.q('[data-testid="cell-grid-fit"]')!.textContent).toMatch(/Cell size6\.35\d* mmWall2\.45\d* mm/);
    fireEvent.change(fit.q('[data-path="columns"] input') as HTMLInputElement, { target: { value: '9' } });
    fireEvent.blur(fit.q('[data-path="columns"] input') as HTMLInputElement);
    const d = fit.drafts[fit.drafts.length - 1];
    expect(d.columns).toBe(9);
    expect(Number(d.size)).not.toBeCloseTo(6.35, 1);
  });
  it('a flat face has the Allow partial holes box (keepPartial); a round wall does not', () => {
    const flat = mount(feature(), { cells: 39, columns: 7, rows: 6, shape: 'hex', surface: 'plane' });
    const box = flat.q('[data-path="keepPartial"] input') as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(flat.drafts[flat.drafts.length - 1].keepPartial).toBe(true);
    expect(mount(feature(), { cells: 20, columns: 20, rows: 1, shape: 'hex', surface: 'cylinder' }).q('[data-path="keepPartial"]')).toBeNull();
  });
  it('with keepPartial on, the form says how many edge cells were trimmed and how many slivers were left out; off, it says nothing', () => {
    const marker = { cells: 38, columns: 9, rows: 5, shape: 'hex', surface: 'plane', partialCells: 17, droppedSlivers: 7 };
    expect(mount({ ...feature(), keepPartial: true }, marker).q('[data-testid="cell-grid-trimmed"]')!.textContent).toContain('17 edge cells trimmed, 7 too small to cut left out');
    expect(mount({ ...feature(), keepPartial: true }, { ...marker, partialCells: 1 }).q('[data-testid="cell-grid-trimmed"]')!.textContent).toContain('1 edge cell trimmed');
    expect(mount({ ...feature(), keepPartial: true }, { ...marker, partialCells: 0, droppedSlivers: 0 }).q('[data-testid="cell-grid-trimmed"]')).toBeNull();
    expect(mount(feature(), marker).q('[data-testid="cell-grid-trimmed"]')).toBeNull();
  });
  it('after a refused preview the count line says there is none, not the older count', () => {
    previewRefused.value = true;
    try {
      const txt = mount(feature(), { cells: 39, columns: 7, rows: 6, shape: 'hex', surface: 'plane' }).q('[data-testid="cell-grid-count"]')!.textContent;
      expect(txt).toContain('No count');
      expect(txt).not.toContain('39');
    } finally { previewRefused.value = false; }
  });
  it('an area width or height of 0 is never sent', () => {
    const base = { area: { width: 40, height: 25, offset: [0, 0] } };
    expect(areaPatch(base, 'width', 0)).toEqual({ area: { height: 25, offset: [0, 0] } });
    expect(areaPatch(base, 'height', 0)).toEqual({ area: { width: 40, height: 25, offset: [0, 0] } });
  });
  it('a refusal shows the kernel\'s own sentence, not the generic line', () => {
    previewRefused.value = true; previewRefusal.value = 'This step took longer than the time allowed and was stopped.';
    try { expect(mount(feature(), null).q('[data-testid="cell-grid-count"]')!.textContent).toContain('took longer than the time allowed'); }
    finally { previewRefused.value = false; previewRefusal.value = ''; }
  });
  it('a refused count names the cause: no rows, or more cells than one grid can cut', () => {
    previewRefused.value = true;
    try {
      const say = (rows: number, columns: number) => mount({ ...feature(), rows, columns }, null).q('[data-testid="cell-grid-count"]')!.textContent;
      expect(say(0, 5)).toContain('at least 1');
      expect(say(-3, 5)).toContain('at least 1');
      expect(say(4000, 2)).toContain('up to 1000');
    } finally { previewRefused.value = false; }
  });
  it('an emptied area width is applied (all the way round), and typing the size after switching keeps the wall', () => {
    const m = mount(feature(), null);
    fireEvent.change(m.q('[data-path="fill"] select') as HTMLSelectElement, { target: { value: 'area' } });
    const size = m.q('[data-path="size"] input') as HTMLInputElement;
    fireEvent.input(size, { target: { value: '9' } });
    const last = m.drafts[m.drafts.length - 1];
    expect(last.size).toBe(9);
    expect('web' in last).toBe(false);   // the draft is a patch: the wall is left as it was
    const w = m.q('[data-path="area.width"] input') as HTMLInputElement;
    expect(w.value).not.toBe('');
    fireEvent.input(w, { target: { value: '' } });
    const area = m.drafts[m.drafts.length - 1].area as Wire;
    expect(area.width).toBeUndefined();
    expect(area.height).toBeGreaterThan(0);
  });
  it('a first Cell grid is a visible size on a thin plate and a tube', () => {
    expect(cellDefaultSize({ min: [0, 0, 0], max: [100, 60, 4] })).toBeGreaterThanOrEqual(5);
    expect(cellDefaultSize({ min: [0, 0, 0], max: [20, 20, 40] })).toBeGreaterThanOrEqual(2);
    expect(cellDefaultSize({ min: [0, 0, 0], max: [5, 5, 5] })).toBe(1);
  });
  it('the cell grid errors have plain words with one cause and one action', () => {
    for (const code of ['cellGridCellsOverlap', 'cellGridWebTooThin', 'cellGridEmpty', 'cellGridOutsideFace', 'cellGridTooMany', 'cellGridFaceUnsupported', 'cellGridSolid', 'cellGridFailed', 'mateCenterNotPlanar', 'mateCenterSameFace', 'mateCenterNotParallel', 'mateCenterSplit']) {
      const r = { code, params: {} } as never;
      expect(reasonOf(r), code).not.toMatch(/diag\./);
      expect(adviceOf(r), code).not.toMatch(/diag\./);
      expect(reasonOf(r).length, code).toBeGreaterThan(15);
      expect(adviceOf(r).length, code).toBeGreaterThan(15);
    }
  });
});

describe('quiet and open states', () => {
  it('a position-only reference change on a mate is quiet; on another feature it is not', () => {
    const fs = [{ id: 'F4', type: 'mate' }, { id: 'F5', type: 'extrude' }];
    expect(quietMatePosition(fs, 'F4')).toBe(true);
    expect(quietMatePosition(fs, 'F5')).toBe(false);
    expect(quietMatePosition(fs, undefined)).toBe(false);
  });
  it('the command whose own panel is open says it is open, not "not available"', () => {
    const base = { doc: null, selection: [], mode: 'face', box: null, edges: [] };
    const cmds = (editing: string | null) => creatorCommands({ context: () => ({ ...base, editing }) } as never);
    const del = (editing: string | null) => cmds(editing).find((c) => c.id === 'add-delete-face')!;
    expect(del('deleteFace').why?.()).toBe('Delete face is open');
    expect(del(null).why?.()).toMatch(/part first/i);   // no part open: it says so
    expect(del('fillet').why?.()).toMatch(/part first/i);
  });
});
