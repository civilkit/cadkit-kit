import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { dimensionTool } from '@kit/sketch';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

const P = (id: string, x: number, y: number, fixed = false) => ({ id, x, y, ...(fixed ? { fixed: true } : {}) });
const L = (id: string, p1: string, p2: string) => ({ id, type: 'line', p1, p2 });
const K = (id: string, type: string, refs: string[], value?: number) => ({ id, type, refs, ...(value !== undefined ? { value } : {}) });
// bottom edge, vertical left side on the Y axis, horizontal top 10 wide, slanted right side 27.25 long: stored with rough coordinates that do not satisfy the dimensions
const doc = (): PartDoc => ({ ...emptyPart('Slant'), seq: 2, features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'right' },
  points: [P('A', 0, 0, true), P('B', 7, 0), P('C', 10, 71.79), P('D', 0, 71.79)],
  entities: [L('bot', 'A', 'B'), L('right', 'B', 'C'), L('top', 'C', 'D'), L('left', 'D', 'A')],
  constraints: [K('k1', 'horizontal', ['bot']), K('k2', 'horizontal', ['top']), K('k3', 'vertical', ['left']), K('k4', 'distance', ['C', 'D'], 10), K('k5', 'distance', ['B', 'C'], 27.25)] }] }) as unknown as PartDoc;

describe('opening a sketch', { skip: !process.env.CK_WASM }, () => {
  it('the tools work on the solved shape that is on screen, so a click on a line picks it and the slanted side takes an angle to the bottom edge', async () => {
    const store = createStore();
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(doc());
    const shown = await c.beginSketch('F1');
    expect(shown).not.toBeNull();
    const draft = c.sketchDraft()!;
    const at = (id: string) => draft.points.find((p) => p.id === id)!;
    const shownAt = (id: string) => shown!.sketch.points.find((p) => p.id === id)!;
    for (const id of ['B', 'C', 'D']) { expect(at(id).x).toBeCloseTo(shownAt(id).x, 9); expect(at(id).y).toBeCloseTo(shownAt(id).y, 9); }
    expect(Math.hypot(at('C').x - at('B').x, at('C').y - at('B').y)).toBeCloseTo(27.25, 6);
    // the Dimension tool: slanted line, then the bottom edge, then the value
    const M = { shift: false, ctrl: false, alt: false };
    const ent = (id: string) => ({ type: 'click' as const, at: { x: 0, y: 0 }, snap: { kind: 'grid' as const, at: { x: 0, y: 0 }, entityId: id }, mods: M });
    let out = { state: dimensionTool.start(), draft, preview: [], fields: [] } as ReturnType<typeof dimensionTool.step>;
    for (const ev of [ent('right'), ent('bot'), { type: 'field' as const, id: 'value', value: 80, commit: true }]) out = dimensionTool.step(out.state, ev, out.draft, { autoConstraints: true, arcSwitch: 'hover', onViewValues: 'dimensions', typedAngleDims: true });
    expect(out.draft.constraints.at(-1)).toMatchObject({ type: 'angle', value: 80 });
  });
});
