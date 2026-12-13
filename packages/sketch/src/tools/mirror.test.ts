import { describe, expect, it } from 'vitest';
import type { SketchDraft } from '../index';
import { DEFAULT_SETTINGS, type ToolEvent } from './types';
import { mirrorEntities, mirrorTool } from './mirror';
import { rectDraft, resolves } from './edit-fixtures';

const M = { shift: false, ctrl: false, alt: false };
const clickOn = (entityId: string): ToolEvent => ({ type: 'click', at: { x: 0, y: 0 }, snap: { kind: 'point', at: { x: 0, y: 0 }, entityId }, mods: M });

describe('mirror: what the app needs from the tool', () => {
  it('a selection is drawn highlighted, so the app routes Enter to the tool instead of confirming the sketch', () => {
    const o = mirrorTool.step(mirrorTool.start(), clickOn('e1'), rectDraft(10, 10), DEFAULT_SETTINGS);
    expect(o.state.selected).toEqual(['e1']);
    expect(o.preview.length).toBeGreaterThan(0);
    const again = mirrorTool.step(o.state, clickOn('e1'), o.draft, DEFAULT_SETTINGS);   // unselect
    expect(again.preview).toEqual([]);
  });
});

describe('mirror: constraints that keep the copy symmetric without over-constraining', () => {
  const base = (): SketchDraft => ({
    id: 'F1', plane: {}, temp: [],
    points: [{ id: 'a1', x: 0, y: -5, fixed: true }, { id: 'a2', x: 0, y: 25, fixed: true }, { id: 'p1', x: 10, y: 0 }, { id: 'p2', x: 15, y: 5 }, { id: 'c', x: 10, y: 5 }, { id: 'q', x: 20, y: 20 }],
    entities: [{ id: 'axis', type: 'line', p1: 'a1', p2: 'a2' }, { id: 'e1', type: 'arc', c: 'c', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'circle', c: 'q', r: 3 }],
    constraints: [],
  });
  it('a quarter arc: the centre is not mirrored with symmetric; the copy has equal radius instead', () => {
    const r = mirrorEntities(base(), ['e1'], 'axis');
    if (!r.ok) throw new Error(r.hint);
    const sym = r.draft.constraints.filter((c) => c.type === 'symmetric');
    expect(sym).toHaveLength(2);                                  // the two ends
    expect(sym.some((c) => c.refs![0] === 'c')).toBe(false);
    expect(r.draft.constraints.find((c) => c.type === 'equal')).toMatchObject({ refs: ['e1', r.draft.entities[r.draft.entities.length - 1].id] });
    expect(resolves(r.draft)).toBe(true);
  });
  it('a circle copy gets equal radius with the original', () => {
    const r = mirrorEntities(base(), ['e2'], 'axis');
    if (!r.ok) throw new Error(r.hint);
    expect(r.draft.constraints.find((c) => c.type === 'equal')).toMatchObject({ refs: ['e2', expect.any(String)] });
    expect(r.draft.constraints.filter((c) => c.type === 'symmetric')).toHaveLength(1);
  });
  it('a half circle across a vertical axis: one end gets only "same row", not the full symmetric', () => {
    const d = base();
    const half: SketchDraft = { ...d, points: d.points.map((p) => (p.id === 'p1' ? { ...p, x: 7, y: 1 } : p.id === 'p2' ? { ...p, x: 13, y: 9 } : p)), entities: d.entities };
    const r = mirrorEntities(half, ['e1'], 'axis');
    if (!r.ok) throw new Error(r.hint);
    expect(r.draft.constraints.filter((c) => c.type === 'horizontal')).toHaveLength(1);
    expect(r.draft.constraints.filter((c) => c.type === 'symmetric')).toHaveLength(2);    // centre + the other end
  });
  it('the mirrored line and its end points keep their symmetric constraints (the plain case is unchanged)', () => {
    const d0 = rectDraft(10, 10);
    const r = mirrorEntities(d0, ['e1', 'e2', 'e3'], 'e4');
    if (!r.ok) throw new Error(r.hint);
    expect(r.draft.constraints.filter((c) => c.type === 'symmetric')).toHaveLength(2);
  });
});

describe('mirror: hints and a selection made before the tool', () => {
  it('each step says what to do; entities selected in Select mode go straight to the mirror line', () => {
    const d = rectDraft(10, 10);
    let o = mirrorTool.step(mirrorTool.start(), { type: 'move', at: { x: 0, y: 0 }, mods: M }, d, DEFAULT_SETTINGS);
    expect(o.hint).toBe('app.sketch.hint.mirrorPick');
    o = mirrorTool.step(mirrorTool.start(), { type: 'move', at: { x: 0, y: 0 }, mods: M }, d, DEFAULT_SETTINGS, { entities: ['e1', 'e2'] });
    expect(o.state).toMatchObject({ phase: 'line', selected: ['e1', 'e2'] });
    expect(o.hint).toBe('app.sketch.hint.mirrorLine');
  });
});

describe('mirror about an origin axis and entities on the axis', () => {
  const sc = (): SketchDraft => ({ id: 'F1', plane: {}, temp: [], points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 0, y: 10 }, { id: 'c', x: 20, y: 5 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'circle', c: 'c', r: 3 }], constraints: [] });
  it('key Y in the line step adds one fixed construction axis line (reused the second time) and mirrors', () => {
    let o = mirrorTool.step(mirrorTool.start(), clickOn('e2'), sc(), DEFAULT_SETTINGS);
    o = mirrorTool.step(o.state, { type: 'key', key: 'Enter' }, o.draft, DEFAULT_SETTINGS);
    o = mirrorTool.step(o.state, { type: 'key', key: 'y' }, o.draft, DEFAULT_SETTINGS);
    expect(o.draft.entities.filter((e) => e.construction)).toHaveLength(1);
    expect(o.draft.points.filter((p) => p.fixed)).toHaveLength(2);
    expect(o.draft.points.find((p) => p.x === -20 && p.y === 5)).toBeTruthy();
    let o2 = mirrorTool.step(mirrorTool.start(), clickOn('e2'), o.draft, DEFAULT_SETTINGS);
    o2 = mirrorTool.step(o2.state, { type: 'key', key: 'Enter' }, o2.draft, DEFAULT_SETTINGS);
    o2 = mirrorTool.step(o2.state, { type: 'key', key: 'y' }, o2.draft, DEFAULT_SETTINGS);
    expect(o2.draft.entities.filter((e) => e.construction)).toHaveLength(1);
  });
  it('a line lying on the mirror line is not duplicated', () => {
    const d = { ...sc(), points: [...sc().points, { id: 'x1', x: 0, y: -5, fixed: true }, { id: 'x2', x: 0, y: 30, fixed: true }], entities: [...sc().entities, { id: 'ax', type: 'line', p1: 'x1', p2: 'x2' }] };
    const r = mirrorEntities(d, ['e1', 'e2'], 'ax');
    if (!r.ok) throw new Error(r.hint);
    expect(r.draft.entities.filter((e) => e.type === 'line')).toHaveLength(2);        // e1 and ax only
    expect(r.draft.entities.filter((e) => e.type === 'circle')).toHaveLength(2);
  });
});

describe('mirror: the origin axis is a mirror line you can click', () => {
  const axisClick = (axisName: 'x' | 'y'): ToolEvent => ({ type: 'click', at: { x: 0, y: 3 }, snap: { kind: 'axis', at: { x: 0, y: 3 }, axisName }, mods: M });
  const draft = (): SketchDraft => ({ id: 'F1', plane: {}, temp: [], points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 5, y: 1 }, { id: 'b', x: 9, y: 3 }],
    entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }], constraints: [] });
  it('picking the line step and clicking the vertical axis mirrors about it (the axis line is a fixed construction line, reused)', () => {
    let o = mirrorTool.step(mirrorTool.start(), clickOn('e1'), draft(), DEFAULT_SETTINGS);
    o = mirrorTool.step(o.state, { type: 'key', key: 'Enter', mods: M } as ToolEvent, o.draft, DEFAULT_SETTINGS);
    expect(o.state.phase).toBe('line');
    const hover = mirrorTool.step(o.state, { type: 'move', at: { x: 0, y: 3 }, snap: { kind: 'axis', at: { x: 0, y: 3 }, axisName: 'y' }, mods: M }, o.draft, DEFAULT_SETTINGS);
    expect(hover.preview.length).toBeGreaterThan(1);   // the axis and the copy
    const done = mirrorTool.step(o.state, axisClick('y'), o.draft, DEFAULT_SETTINGS);
    expect(done.state).toMatchObject({ phase: 'select', selected: [] });
    const axis = done.draft.entities.find((e) => e.type === 'line' && e.construction);
    expect(axis).toBeTruthy();
    const ends = [axis!.p1, axis!.p2].map((id) => done.draft.points.find((p) => p.id === id)!);
    for (const p of ends) { expect(p.fixed).toBe(true); expect(p.x).toBe(0); }
    // the copy is the original reflected across x = 0
    const copies = done.draft.points.filter((p) => p.x < 0 && !ends.includes(p));
    expect(copies.map((p) => [p.x, p.y]).sort((a, b) => a[0] - b[0])).toEqual([[-9, 3], [-5, 1]]);
    expect(done.draft.constraints.some((c) => c.type === 'symmetric')).toBe(true);
  });
});
