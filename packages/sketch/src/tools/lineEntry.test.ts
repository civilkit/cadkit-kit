import { describe, expect, it } from 'vitest';
import type { SketchDraft } from '../index';
import { DEFAULT_SETTINGS, type Modifiers, type ToolEvent, type ToolOutput } from './types';
import { isRelativeAngle, lineTool, type LineState } from './line';

const M: Modifiers = { shift: false, ctrl: false, alt: false };
const empty = (): SketchDraft => ({ id: 'F1', plane: { kind: 'std', id: 'front' }, points: [], entities: [], constraints: [], temp: [] });
const click = (x: number, y: number): ToolEvent => ({ type: 'click', at: { x, y }, mods: M });
const move = (x: number, y: number): ToolEvent => ({ type: 'move', at: { x, y }, mods: M });
const field = (id: string, value: number, commit = true): ToolEvent => ({ type: 'field', id, value, commit });
function run(events: ToolEvent[]): ToolOutput<LineState> {
  let out: ToolOutput<LineState> = { state: lineTool.start(), draft: empty(), preview: [], fields: [] };
  for (const ev of events) out = lineTool.step(out.state, ev, out.draft, DEFAULT_SETTINGS);
  return out;
}
const ang = (o: ToolOutput<LineState>) => o.fields.find((f) => f.id === 'ang');
const len = (o: ToolOutput<LineState>) => o.fields.find((f) => f.id === 'len');

describe('line tool entry: length, Enter and Tab, angle reference', () => {
  it('the angle is relative to the previous line by default', () => {
    expect(isRelativeAngle()).toBe(true);
  });

  it('typing 15 then Enter gives exactly 15 mm, whatever length the pointer showed', () => {
    const o = run([click(0, 0), move(12, 0.3), field('len', 15)]);
    expect(o.state.locked.len).toBe(15);
    expect(len(o)?.value).toBeCloseTo(15, 9);
    const done = lineTool.step(o.state, click(12, 0.3), o.draft, DEFAULT_SETTINGS);
    expect(done.draft.points[1].x).toBeCloseTo(15, 9);
    expect(Math.hypot(done.draft.points[1].x, done.draft.points[1].y)).toBeCloseTo(15, 9);
  });

  it('a length alone (Enter, or Tab) places nothing: the angle still follows the pointer, and committing the angle finishes the line', () => {
    const o = run([click(0, 0), move(10, 10), field('len', 15)]);
    expect(o.draft.entities).toHaveLength(0);
    expect(ang(o)?.locked).toBe(false);
    const moved = lineTool.step(o.state, move(0, 10), o.draft, DEFAULT_SETTINGS);
    expect(ang(moved)?.value).toBeCloseTo(90, 6);
    expect(len(moved)?.value).toBeCloseTo(15, 9);
    const end = lineTool.step(moved.state, field('ang', 30), moved.draft, DEFAULT_SETTINGS);
    expect(end.draft.entities.filter((e) => !e.construction)).toHaveLength(1);
    expect(end.draft.points[1].x).toBeCloseTo(15 * Math.cos(Math.PI / 6), 9);
    expect(end.draft.points[1].y).toBeCloseTo(7.5, 9);
  });

  it('a chained line: the typed angle is a turn from the previous line, in the box and in the preview', () => {
    // first line along +y, then a turn of 90 degrees to the left goes along -x
    const first = run([click(0, 0), move(1, 1), field('len', 10), field('ang', 90)]);
    expect(first.draft.points[1].y).toBeCloseTo(10, 9);
    const next = lineTool.step(first.state, move(-3, 12), first.draft, DEFAULT_SETTINGS);
    // pointer straight on from the end of the first line would read 0
    const straight = lineTool.step(next.state, move(0, 20), next.draft, DEFAULT_SETTINGS);
    expect(ang(straight)?.value).toBeCloseTo(0, 6);
    const typedLen = lineTool.step(next.state, field('len', 5), next.draft, DEFAULT_SETTINGS);
    const typedAng = lineTool.step(typedLen.state, field('ang', 90, false), typedLen.draft, DEFAULT_SETTINGS);
    expect(typedAng.preview[0]).toMatchObject({ kind: 'line' });
    const b = (typedAng.preview[0] as { b: { x: number; y: number } }).b;
    expect(b.x).toBeCloseTo(-5, 9); expect(b.y).toBeCloseTo(10, 9);
    const done = lineTool.step(typedAng.state, field('ang', 90), typedAng.draft, DEFAULT_SETTINGS);
    expect(done.draft.points[2].x).toBeCloseTo(-5, 9); expect(done.draft.points[2].y).toBeCloseTo(10, 9);
  });

  it('the first line of a chain has no line to turn from: its angle is from the x axis and the box has no turn toggle', () => {
    const o = run([click(0, 0), move(0, 10)]);
    expect(ang(o)?.value).toBeCloseTo(90, 6);
    expect(ang(o)?.toggle).toBeUndefined();
  });
});
