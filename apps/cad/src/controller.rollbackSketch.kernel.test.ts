import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';

const sketch = {
  type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 40, y: 0 }, { id: 'p3', x: 40, y: 25 }, { id: 'p4', x: 0, y: 25 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })),
  constraints: [],
};
const doc = { ...emptyPart('Slab'), features: [sketch, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }], seq: 3 } as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('rolled back to before there is any solid', () => {
  it('still shows the sketch that is left, and rolling forward brings the solid back', async () => {
    let shown: { mesh: { triFace: ArrayLike<number> }; sketches?: Array<{ id: string }> } | null = null;
    const view: ViewSink = { setBody(b) { shown = b as never; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const controller = new Controller({ store: createStore(), view, kernel });
    await controller.load(doc);
    await controller.setRollback(1);
    expect(shown!.sketches?.map((s) => s.id)).toEqual(['F1']);
    expect(shown!.mesh.triFace.length).toBe(0);
    await controller.setRollback(null);
    expect(shown!.mesh.triFace.length).toBeGreaterThan(0);
  });
});
