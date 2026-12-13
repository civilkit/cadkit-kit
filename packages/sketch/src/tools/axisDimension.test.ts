import { describe, expect, it } from 'vitest';
import type { SketchDraft } from '../index';
import { withPickedEntity } from '../select';
import { dimensionTool } from './dimension';
import { perpendicularTool, parallelTool, coincidentTool } from './constraint-tools';
import { DEFAULT_SETTINGS, type SnapHit, type Tool, type ToolEvent, type ToolOutput } from './types';

const M = { shift: false, ctrl: false, alt: false };
// a slanted line from (0, 0) to (6, 30), a loose point at (20, 5)
const draft: SketchDraft = { id: 'F1', plane: { kind: 'std', id: 'right' }, temp: [], constraints: [],
  points: [{ id: 'p1', x: 5, y: 0 }, { id: 'p2', x: 8, y: 30 }, { id: 'p3', x: 20, y: 5 }],
  entities: [{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }] };
const run = <S,>(tool: Tool<S>, events: ToolEvent[], d = draft): ToolOutput<S> => {
  let out: ToolOutput<S> = { state: tool.start(), draft: d, preview: [], fields: [] };
  for (const ev of events) out = tool.step(out.state, ev, out.draft, DEFAULT_SETTINGS);
  return out;
};
const ent = (id: string): ToolEvent => { const snap: SnapHit = { kind: 'grid', at: { x: 6, y: 15 }, entityId: id }; return { type: 'click', at: snap.at, snap, mods: M }; };
const pt = (id: string): ToolEvent => { const snap: SnapHit = { kind: 'point', at: { x: 0, y: 0 }, pointId: id }; return { type: 'click', at: snap.at, snap, mods: M }; };
const axis = (name: 'x' | 'y', type: 'click' | 'move' = 'click'): ToolEvent => { const snap: SnapHit = { kind: 'axis', at: name === 'x' ? { x: 12, y: 0 } : { x: 0, y: 12 }, axisName: name }; return { type, at: snap.at, snap, mods: M }; };
const typed = (value: number): ToolEvent => ({ type: 'field', id: 'value', value, commit: true });
const key = (k: string): ToolEvent => ({ type: 'key', key: k });

describe('origin axes in the Dimension tool', () => {
  it('a slanted line then the vertical axis: its angle to the axis, kept with a fixed axis line', () => {
    const o = run(dimensionTool, [ent('e1'), axis('y')]);
    expect(o.state.pending?.spec.type).toBe('angle');
    expect(o.state.pending?.measured).toBeCloseTo(5.71, 1);   // atan(3 / 30)
    const done = dimensionTool.step(o.state, typed(10), o.draft, DEFAULT_SETTINGS);
    const c = done.draft.constraints.at(-1)!;
    expect(c.type).toBe('angle');
    expect(c.value).toBe(10);
    const axisId = c.refs!.find((r) => r !== 'e1')!;
    const line = done.draft.entities.find((e) => e.id === axisId)!;
    expect(line).toMatchObject({ type: 'line', construction: true });
    const ends = [line.p1, line.p2].map((i) => done.draft.points.find((p) => p.id === i)!);
    expect(ends.every((p) => p.fixed && Math.abs(p.x) < 1e-9)).toBe(true);   // on x = 0
  });
  it('a point then an axis: its distance to the axis', () => {
    const o = run(dimensionTool, [pt('p3'), axis('y')]);
    expect(o.state.pending).toMatchObject({ spec: { type: 'pldist' }, measured: 20 });
    const o2 = run(dimensionTool, [pt('p3'), axis('x')]);
    expect(o2.state.pending?.measured).toBeCloseTo(5, 9);
  });
  it('the axis line is not left behind when the dimension is cancelled', () => {
    const o = run(dimensionTool, [ent('e1'), axis('y'), key('Escape')]);
    expect(o.draft.entities).toHaveLength(1);
    expect(o.draft.points).toHaveLength(3);
  });
  it('the axis line already in the sketch is reused, and kept', () => {
    const once = run(dimensionTool, [ent('e1'), axis('y'), typed(10)]);
    const n = once.draft.entities.length;
    const again = run(dimensionTool, [pt('p3'), axis('y'), typed(20)], once.draft);
    expect(again.draft.entities).toHaveLength(n);
    expect(again.draft.constraints.at(-1)).toMatchObject({ type: 'pldist', value: 20 });
  });
  it('hovering an axis draws it as the target', () => {
    const o = run(dimensionTool, [axis('x', 'move')]);
    expect(o.preview.some((s) => s.kind === 'line' && s.a.y === 0 && s.b.y === 0)).toBe(true);
    expect(o.draft.entities).toHaveLength(1);   // hovering adds nothing
  });
});

describe('origin axes in the constraint tools', () => {
  it('Perpendicular: a line then the axis makes the constraint and keeps the axis line', () => {
    const o = run(perpendicularTool, [ent('e1'), axis('x')]);
    expect(o.draft.constraints.at(-1)?.type).toBe('perpendicular');
    expect(o.draft.entities.some((e) => e.type === 'line' && e.construction)).toBe(true);
  });
  it('Parallel to the axis, and cancelled halfway: nothing left behind', () => {
    const ok = run(parallelTool, [ent('e1'), axis('y')]);
    expect(ok.draft.constraints.at(-1)?.type).toBe('parallel');
    const half = run(parallelTool, [axis('y'), key('Escape')]);
    expect(half.draft.entities).toHaveLength(1);
  });
  it('Coincident: a point on the axis', () => {
    const o = run(coincidentTool, [pt('p3'), axis('y')]);
    expect(o.draft.constraints.at(-1)?.type).toBe('pointOnLine');
  });
});

describe('the snap handed to the tools on an axis', () => {
  it('Dimension and the constraint tools get the axis when nothing else is under the pointer; a point or line wins', () => {
    const on = { x: 0.2, y: 14 };
    expect(withPickedEntity('dimension', draft, on, 1, undefined)).toMatchObject({ kind: 'axis', axisName: 'y' });
    expect(withPickedEntity('perpendicular', draft, { x: 12, y: -0.3 }, 1, undefined)).toMatchObject({ kind: 'axis', axisName: 'x' });
    expect(withPickedEntity('dimension', draft, { x: 12, y: 12 }, 1, undefined)).toBeUndefined();
    expect(withPickedEntity('dimension', draft, { x: 6.5, y: 15 }, 1, undefined)).toMatchObject({ entityId: 'e1' });
    expect(withPickedEntity('line', draft, on, 1, undefined)).toBeUndefined();   // other tools are untouched
  });
});
