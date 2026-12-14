import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type ToolEvent } from './types';
import { closeGapsTool } from './closeGaps';
import { blankDraft } from './edit-fixtures';
import { sketchShapes } from '../shapes';
import type { SketchDraft } from '../types';

const M = { shift: false, ctrl: false, alt: false };
const click = (x: number, y: number): ToolEvent => ({ type: 'click', at: { x, y }, mods: M });
const run = (d: SketchDraft, e: ToolEvent) => closeGapsTool.step({}, e, d, DEFAULT_SETTINGS);

/** A square drawn as four lines whose last corner misses by `miss` mm. */
function square(miss: number): SketchDraft {
  const d = blankDraft();
  const pts = [[0, 0], [20, 0], [20, 20], [0, 20], [0, miss]];
  return {
    ...d,
    points: pts.map(([x, y], i) => ({ id: 'p' + (i + 1), x, y })),
    entities: [
      { id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' },
      { id: 'e3', type: 'line', p1: 'p3', p2: 'p4' }, { id: 'e4', type: 'line', p1: 'p4', p2: 'p5' },
    ],
  } as SketchDraft;
}
const closedShapes = (d: SketchDraft) => sketchShapes(d as never).length;

describe('Close gaps', () => {
  it('joins two ends that nearly meet, without a new line', () => {
    const d = square(0.3);
    expect(closedShapes(d)).toBe(0);
    const r = run(d, click(5, 5));
    expect(r.draft.entities.length).toBe(4);
    expect(closedShapes(r.draft)).toBe(1);
    expect(r.hintArgs).toMatchObject({ joined: 1, closed: 0, left: 0 });
  });
  it('closes a chain with a large gap with one line', () => {
    const d = square(8);
    const r = run(d, click(5, 5));
    expect(r.draft.entities.length).toBe(5);
    expect(closedShapes(r.draft)).toBe(1);
    expect(r.hintArgs).toMatchObject({ joined: 0, closed: 1, left: 0 });
  });
  it('the pointer preview shows the gap as a line', () => {
    const r = run(square(8), { type: 'move', at: { x: 3, y: 3 }, mods: M });
    expect(r.preview).toEqual([{ kind: 'line', a: { x: 0, y: 0 }, b: { x: 0, y: 8 } }]);
    expect(r.draft.entities.length).toBe(4);
  });
  it('a closed sketch has nothing to do', () => {
    const r = run(run(square(0.3), click(5, 5)).draft, click(5, 5));
    expect(r.hint).toBe('app.sketch.hint.noGaps');
  });
  it('with two open chains a click on empty space asks for a pick, a click on a chain closes only it', () => {
    const a = square(8);
    const off = (id: string) => 'x' + id;
    const b: SketchDraft = {
      ...a,
      points: [...a.points, ...a.points.map((p) => ({ ...p, id: off(p.id), x: p.x + 50 }))],
      entities: [...a.entities, ...a.entities.map((e) => ({ ...e, id: off(e.id), p1: off(String(e.p1)), p2: off(String(e.p2)) }))],
    } as SketchDraft;
    expect(run(b, click(25, 25)).hint).toBe('app.sketch.hint.pickGap');
    const r = run(b, { type: 'click', at: { x: 10, y: 0 }, mods: M, snap: { kind: 'oncurve', at: { x: 10, y: 0 }, entityId: 'e1' } });
    expect(r.draft.entities.length).toBe(9);
    expect(r.hintArgs).toMatchObject({ closed: 1, left: 1 });
  });
});
