// First or third angle changes WHERE the projected views sit, never WHAT they show: the view labelled Top is the part seen from above
// in both. A stepped block tells the two apart: from above the step is a visible line, from below it is hidden.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { drawingQuery } from './kernel';
import { emptyDrawing } from './model';
import { standardViews, withProjection } from './layout';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

/** An L in the front plane (40 wide, 10 high, with a 20 x 10 step on the left), 15 deep: seen from above, the step is a visible line at x = 20. */
const stepped = (): PartDoc => ({
  ...emptyPart('Step'),
  features: [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
      points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 0, y: 0 }, { id: 'b', x: 40, y: 0 }, { id: 'c', x: 40, y: 10 }, { id: 'd', x: 20, y: 10 }, { id: 'e', x: 20, y: 20 }, { id: 'f', x: 0, y: 20 }],
      entities: [['l1', 'a', 'b'], ['l2', 'b', 'c'], ['l3', 'c', 'd'], ['l4', 'd', 'e'], ['l5', 'e', 'f'], ['l6', 'f', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] },
    { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 15 },
  ],
  seq: 3,
}) as unknown as PartDoc;

/** visible and hidden line counts of a view */
const counts = (g: { lines: Array<{ v: boolean }> }) => ({ visible: g.lines.filter((l) => l.v).length, hidden: g.lines.filter((l) => !l.v).length });

describe('drawing projection', { skip: !process.env.CK_WASM }, () => {
  it('the Top and Right views show the same lines in first angle as in third angle; only their side of the front view changes', async () => {
    const s = await Session.open(stepped()); sessions.push(s);
    const q = drawingQuery(s);
    const third = await standardViews(emptyDrawing('Step', ''), q, ['front', 'top', 'right']);
    const d0 = emptyDrawing('Step', '');
    const first = await standardViews({ ...d0, sheet: { ...d0.sheet, projection: 'first' } }, q, ['front', 'top', 'right']);
    const view = (r: typeof third, label: string) => r.doc.views.find((v) => v.label === label)!;
    for (const label of ['Top', 'Right']) {
      const a = view(third, label), b = view(first, label);
      expect(counts(first.data[b.id]!), label).toEqual(counts(third.data[a.id]!));
    }
    // and the sides: first angle puts Top below the front view and Right on its left (sheet y grows downwards)
    const f3 = view(third, 'Front'), f1 = view(first, 'Front');
    expect(view(third, 'Top').pos[1]).toBeLessThan(f3.pos[1]);
    expect(view(first, 'Top').pos[1]).toBeGreaterThan(f1.pos[1]);
    expect(view(third, 'Right').pos[0]).toBeGreaterThan(f3.pos[0]);
    expect(view(first, 'Right').pos[0]).toBeLessThan(f1.pos[0]);
  }, 60000);
  it('switching the sheet to first angle moves the projected views to the other side and keeps what they show', async () => {
    const s = await Session.open(stepped()); sessions.push(s);
    const third = await standardViews(emptyDrawing('Step', ''), drawingQuery(s), ['front', 'top', 'right']);
    const d = withProjection(third.doc, 'first');
    expect(d.sheet.projection).toBe('first');
    const by = (doc: typeof d, l: string) => doc.views.find((v) => v.label === l)!;
    const f = by(d, 'Front');
    expect(by(d, 'Top').side).toBe('down');
    expect(by(d, 'Top').pos[1]).toBeGreaterThan(f.pos[1]);
    expect(by(d, 'Top').pos[1] - f.pos[1]).toBeCloseTo(f.pos[1] - by(third.doc, 'Top').pos[1], 6);
    expect(by(d, 'Right').side).toBe('left');
    expect(by(d, 'Right').pos[0]).toBeLessThan(f.pos[0]);
    expect(by(d, 'Top').x).toEqual(by(third.doc, 'Top').x);   // the same view direction
    expect(withProjection(d, 'third').views.map((v) => v.pos)).toEqual(third.doc.views.map((v) => v.pos));
  }, 60000);
});
