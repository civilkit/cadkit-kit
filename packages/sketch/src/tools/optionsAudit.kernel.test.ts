/** Panel options of the sketch tools that had only unit tests, checked on the real kernel (the UX audit of 24 Dec): each one
 *  is applied through the tool, the sketch is solved and extruded, and the solid is measured. */
import { afterEach, describe, expect, it } from 'vitest';
import type { SketchDraft } from '../index';
import { DEFAULT_SETTINGS, type Tool, type ToolEvent, type ToolOutput } from './types';
import { circularPatternTool, linearPatternTool } from './pattern';
import { scaleTool } from './transform';
import { rectDraft } from './edit-fixtures';
import { boxSize, closeSessions, solveDraft } from './kernel-fixtures';

afterEach(closeSessions);
const M = { shift: false, ctrl: false, alt: false };
const clickOn = (entityId: string): ToolEvent => ({ type: 'click', at: { x: 0, y: 0 }, snap: { kind: 'point', at: { x: 0, y: 0 }, entityId }, mods: M });
const clickAt = (x: number, y: number, pointId?: string): ToolEvent => ({ type: 'click', at: { x, y }, ...(pointId ? { snap: { kind: 'point' as const, at: { x, y }, pointId } } : {}), mods: M });
const move = (x: number, y: number): ToolEvent => ({ type: 'move', at: { x, y }, mods: M });
const field = (id: string, value: number): ToolEvent => ({ type: 'field', id, value, commit: true });
const key = (k: string): ToolEvent => ({ type: 'key', key: k });
function run<S>(tool: Tool<S>, draft: SketchDraft, events: ToolEvent[], env?: { entities: string[] }): ToolOutput<S> {
  let out: ToolOutput<S> = { state: tool.start(), draft, preview: [], fields: [] };
  for (const ev of events) out = tool.step(out.state, ev, out.draft, DEFAULT_SETTINGS, env);
  return out;
}
const disc = (): SketchDraft => ({ id: 'F1', plane: { kind: 'std', id: 'front' }, temp: [], points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 20, y: 0 }], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 3 }], constraints: [] });

describe('sketch tool panel options on the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('linear pattern, Total length: 5 discs spread over 40 mm extrude to 5 solids 40 + 6 mm long', async () => {
    const o = run(linearPatternTool, disc(), [clickOn('e1'), key('Enter'), field('n', 5), field('tot1', 1), field('d', 40), field('a', 0), key('Enter')]);
    const { r, facts, status } = await solveDraft(o.draft, 2, { solve: true });
    expect(r.ok).toBe(true);
    expect(status!.conflicts).toEqual([]);
    expect(facts.solids).toBe(5);
    expect(boxSize(r.body!.box)[0]).toBeCloseTo(46, 1);                // the box comes from the tessellated discs
    expect(facts.volume!).toBeCloseTo(5 * Math.PI * 9 * 2, 3);
  });

  it('circular pattern, Total angle: 4 discs over 90 degrees sit 30 degrees apart (the last on the y axis)', async () => {
    const o = run(circularPatternTool, disc(), [clickOn('e1'), key('Enter'), clickAt(0, 0, 'O'), field('n', 4), field('tot', 1), field('a', 90), key('Enter')]);
    const { r, facts, status } = await solveDraft(o.draft, 2, { solve: true });
    expect(r.ok).toBe(true);
    expect(status!.conflicts).toEqual([]);
    expect(facts.solids).toBe(4);
    const b = r.body!.box;
    expect(b.max[1]).toBeCloseTo(23, 4);                  // the 4th centre at (0, 20), radius 3
    expect(b.min[0]).toBeCloseTo(-3, 4);
  });

  it('scale, factor 2 with 1 copy about a point to the left: the original stays and a copy twice the size lands beside it (area 50 + 200)', async () => {
    const o = run(scaleTool, rectDraft(10, 5), [move(-20, 0), clickAt(-20, 0), move(-10, 0), field('f', 2), field('n', 1), key('Enter')], { entities: ['e1', 'e2', 'e3', 'e4'] });
    expect(o.draft.entities.filter((e) => e.type === 'line')).toHaveLength(8);
    const { r, facts, status } = await solveDraft(o.draft, 1, { solve: true });
    expect(r.ok).toBe(true);
    expect(status!.conflicts).toEqual([]);
    expect(facts.solids).toBe(2);
    expect(facts.volume!).toBeCloseTo(50 + 200, 3);
    expect(boxSize(r.body!.box)[0]).toBeCloseTo(40, 5);
  });
});
