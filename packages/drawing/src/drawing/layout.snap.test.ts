import { describe, expect, it } from 'vitest';
import { emptyDrawing, type DView, type ViewData } from './model';
import { clampView, moveView, snapView } from './layout';
import { distToPrim, hitAnnotation } from './hit';
import type { Prim } from './render';

const g: ViewData = { min: [0, 0], max: [40, 20], lines: [], edges: [] };
const view = (id: string, pos: [number, number], extra: Partial<DView> = {}): DView => ({ id, kind: 'std', label: id, x: [1, 0, 0], y: [0, 1, 0], pos, scale: '1:1', hidden: true, tangent: false, centerlines: true, showLabel: true, ...extra });
const docOf = (...vs: DView[]) => ({ ...emptyDrawing('P'), views: vs });
const data = { A: g, B: g, C: g };

describe('snapView', () => {
  it('snaps a dragged view to the edge and centre of another and reports the guide lines', () => {
    const d = docOf(view('A', [100, 100]), view('B', [200, 160]));
    const r = snapView(d, data, 'B', [101.2, 150], 2);
    expect(r.pos[0]).toBeCloseTo(100);            // centres line up
    expect(r.guides.some((x) => x.axis === 'x')).toBe(true);
    expect(r.pos[1]).toBe(150);                   // nothing within reach vertically
  });
  it('does nothing when no line is near', () => {
    const d = docOf(view('A', [100, 100]), view('B', [200, 160]));
    expect(snapView(d, data, 'B', [180, 140], 1).guides).toEqual([]);
  });
});

describe('clampView', () => {
  it('keeps the view inside the border', () => {
    const d = docOf(view('A', [100, 100]));
    const m = d.sheet.margin;
    const p = clampView(d, data, 'A', [-50, 100]);
    expect(p[0] - 20).toBeCloseTo(m);
  });
});

describe('moveView with a freed view', () => {
  const parent = view('A', [100, 100]);
  const kid = (extra: Partial<DView> = {}) => view('B', [200, 100], { kind: 'proj', parent: 'A', side: 'right', ...extra });
  it('a tied child keeps the parent height', () => {
    const d = moveView(docOf(parent, kid()), data, 'B', [220, 130]);
    expect(d.views[1].pos[1]).toBe(100);
  });
  it('a freed child goes where it is put', () => {
    const d = moveView(docOf(parent, kid({ free: true })), data, 'B', [220, 130]);
    expect(d.views[1].pos).toEqual([220, 130]);
  });
});

describe('hitAnnotation: small text is easy to hit', () => {
  const txt: Prim = { t: 'text', x: 50, y: 50, s: '60', size: 3.5, anchor: 'middle', tag: { kind: 'dim', id: 'D1' } } as Prim;
  it('a click a little outside the glyphs still picks the dimension', () => {
    expect(distToPrim([50, 53.2], txt)).toBeLessThan(1.5);
    expect(hitAnnotation([txt], [50, 53.2], 1.2)?.id).toBe('D1');
  });
});
