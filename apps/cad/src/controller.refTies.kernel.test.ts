/**
 * A hole redrawn somewhere else: the kernel will not give the shell's open face to it by itself. The edit is refused,
 * the candidate is offered, and taking it applies the redraw and the choice in one Undo step.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { tieOffer } from './refTieOffer';
import { tieOps } from './refTies';

const plate = (hole: string, x: number, y: number, r: number) => ({
  type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 40, y: 0 }, { id: 'p3', x: 40, y: 20 }, { id: 'p4', x: 0, y: 20 }, { id: `c${hole}`, x, y }],
  entities: [...[['p1', 'p2'], ['p2', 'p3'], ['p3', 'p4'], ['p4', 'p1']].map(([a, b], i) => ({ id: `e${i + 1}`, type: 'line', p1: a, p2: b })), { id: hole, type: 'circle', c: `c${hole}`, r }],
  constraints: [],
});

const sessions: Session[] = [];
afterEach(async () => { tieOffer.value = null; await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function world() {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
  const controller = new Controller({ store, view, kernel });
  await controller.load({
    ...emptyPart('Ties'),
    features: [plate('h1', 8, 8, 2), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }, { type: 'shell', id: 'F3', faces: ['F2.S.h1'], thickness: 1 }],
    seq: 4,
  } as unknown as PartDoc);
  const errors: string[] = [];
  const notify = store.notify.bind(store);
  store.notify = ((text: string, level?: string, ...rest: never[]) => { if (level === 'error') errors.push(text); return notify(text, level as never, ...rest); }) as typeof store.notify;
  return { controller, errors };
}

const faces = (c: Controller) => (c.document()!.features.find((f) => f.id === 'F3') as unknown as { faces: string[] }).faces;

describe('a redraw with a match the kernel will not take by itself', { skip: !process.env.CK_WASM }, () => {
  it('is offered, and taking it keeps the shell, in one Undo', async () => {
    const { controller, errors } = await world();
    const r = await controller.edit([{ op: 'replace', id: 'F1', feature: plate('h2', 30, 12, 4) } as never]);
    expect(r.ok).toBe(false);
    await expect.poll(() => tieOffer.value?.ties.map((t) => [t.feature, t.options.map((o) => o.id)])).toEqual([['F3', ['F2.S.h2']]]);
    expect(errors).toEqual([]);   // the question says it; a "change not applied" notice would outlive the answer

    const o = tieOffer.value!;
    const taken = await controller.edit([...o.ops, ...tieOps(o.candidate, o.ties, [0])]);
    expect(taken.ok).toBe(true);
    expect(faces(controller)).toEqual(['F2.S.h2']);
    expect(tieOffer.value).toBeNull();

    await controller.undo();
    expect(faces(controller)).toEqual(['F2.S.h1']);
    expect(JSON.stringify(controller.document()!.features[0])).not.toContain('h2');
  });

  it('offers nothing for an edit that redraws no sketch', async () => {
    const { controller, errors } = await world();
    const r = await controller.edit([{ op: 'set', id: 'F3', path: 'faces', value: ['F2.S.gone'] } as never]);
    expect(r.ok).toBe(false);
    await new Promise((done) => setTimeout(done, 100));
    expect(tieOffer.value).toBeNull();
    expect(errors).toHaveLength(1);
  });
});
