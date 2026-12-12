// A part of sheets only (no solid): the editor's live preview shows its sheets, and Match surface / Patch are listed as surface makers.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { makesSurface } from '@kit/viewdata';
import { Controller, type KernelFactory, type ViewSink } from './controller';

type Wire = Record<string, unknown>;
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const rect = (id: string, x0: number, y0: number, x1: number, y1: number, plane: Wire = { kind: 'std', id: 'top' }): Wire => ({
  type: 'sketch', id, plane,
  points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y], i) => ({ id: 'p' + i, x, y })),
  entities: [0, 1, 2, 3].map((i) => ({ id: 'e' + i, type: 'line', p1: 'p' + i, p2: 'p' + ((i + 1) % 4) })), constraints: [],
});

describe('surface makers', () => {
  it('lists Surface patch and Match surface, so their sheets are not dropped', () => {
    expect(makesSurface({ type: 'surfacePatch' })).toBe(true);
    expect(makesSurface({ type: 'matchSurface' })).toBe(true);
    expect(makesSurface({ type: 'extrude' })).toBe(false);
  });
});

describe('the editor preview of a part with sheets and no solid', { skip: !process.env.CK_WASM }, () => {
  it('draws the sheets', async () => {
    const doc = { ...emptyPart('Sheets'), seq: 20, features: [rect('S1', 0, 0, 40, 30), { type: 'surfacePlanar', id: 'F2', sketch: 'S1' }, rect('S2', 50, 0, 90, 30), { type: 'surfacePlanar', id: 'F4', sketch: 'S2' }] } as unknown as PartDoc;
    let shown: { surfaces?: unknown[] } | null = null;
    const view: ViewSink = { setBody(b) { shown = b as never; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view, kernel });
    await c.load(doc);
    const r = await c.preview([{ op: 'set', id: 'S2', path: 'points.1.x', value: 91 }] as never, 0);
    expect(r.ok).toBe(true);
    expect((shown as { surfaces?: unknown[] } | null)?.surfaces?.length).toBe(2);
  });
});
