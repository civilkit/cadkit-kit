/**
 * Redrawing a sketch gives its lines new ids, so a later fillet loses its edge. When exactly one edge fits, the edit
 * relinks it and keeps the part; one Undo takes both back.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';

const rect = (ids: string[], w: number, h: number) => ({
  type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: 0, y: 0 }, { id: 'p2', x: w, y: 0 }, { id: 'p3', x: w, y: h }, { id: 'p4', x: 0, y: h }],
  entities: [['p1', 'p2'], ['p2', 'p3'], ['p3', 'p4'], ['p4', 'p1']].map(([a, b], i) => ({ id: ids[i], type: 'line', p1: a, p2: b })),
  constraints: [],
});

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function world() {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
  const controller = new Controller({ store, view, kernel });
  await controller.load({
    ...emptyPart('Relink'),
    features: [rect(['e1', 'e2', 'e3', 'e4'], 30, 20), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }],
    seq: 3,
  } as unknown as PartDoc);
  return { store, controller };
}

describe('redrawing a sketch keeps the features that used it', { skip: !process.env.CK_WASM }, () => {
  it('relinks a fillet whose side face got a new line id, says so, and undoes in one step', async () => {
    const { store, controller } = await world();
    const side = controller.bodyEdges().find((e) => e.key!.includes('e1') && e.key!.includes('e2'))!;
    const added = await controller.edit([{ op: 'add', feature: { type: 'fillet', id: 'F3', edges: [{ faces: side.faces }], radius: 2 } } as never]);
    expect(added.ok).toBe(true);

    const messages: string[] = [];
    const notify = store.notify.bind(store);
    store.notify = ((text: string, ...rest: never[]) => { messages.push(text); return notify(text, ...rest); }) as typeof store.notify;

    const r = await controller.edit([{ op: 'replace', id: 'F1', feature: rect(['e11', 'e12', 'e13', 'e14'], 36, 24) } as never]);
    expect(r.ok).toBe(true);
    expect(JSON.stringify(controller.document()!.features.find((f) => f.id === 'F3'))).toContain('e11');
    expect(messages.join('\n')).toContain('Picked up');
    expect(messages.join('\n')).not.toContain('refDiff');

    await controller.undo();
    expect(JSON.stringify(controller.document()!.features.find((f) => f.id === 'F3'))).not.toContain('e11');
    expect(JSON.stringify(controller.document()!.features.find((f) => f.id === 'F1'))).not.toContain('e11');
  });
});
