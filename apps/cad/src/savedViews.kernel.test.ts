import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from './controller';
import { listBodies, readBodyFields } from './bodies';

const sq = (id: string, x: number, y: number, w: number) => ({ type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x, y }, { id: 'p2', x: x + w, y }, { id: 'p3', x: x + w, y: y + w }, { id: 'p4', x, y: y + w }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] });
const ext = (id: string, sketch: string, depth: number) => ({ type: 'extrude', id, op: 'add', sketch, end: 'blind', depth });
// two separate cubes, F2 (at the origin) and F4 (apart): two lumps of one part
const doc = (extra: Record<string, unknown> = {}): PartDoc => ({ ...emptyPart('Two'), features: [sq('F1', 0, 0, 10), ext('F2', 'F1', 10), sq('F3', 40, 0, 10), ext('F4', 'F3', 10)], seq: 5, ...extra }) as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
async function world(d: PartDoc) {
  const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(d);
  return c;
}

const rowsOf = (c: Controller) => listBodies(c.selModel()!.bodies(), readBodyFields(c.document()), {});
const saved = [{ id: 'v1', name: 'Front', camera: { pos: [1, 2, 3], target: [0, 0, 0], zoom: 1, ortho: false }, up: 'y', look: { style: 'wireframe' }, shader: { body: 'zebra', sky: null }, hiddenBodies: ['@body:F4.S1'] }];

describe('saved views on the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('view.saved survives loading, an edit, and a save and load again (no kernel or part-model change needed)', async () => {
    const c = await world(doc({ view: { hiddenBodies: ['@body:nope'], saved } } as never));
    const d = c.document() as unknown as { view?: { saved?: unknown; hiddenBodies?: unknown } };
    expect(d.view?.saved).toEqual(saved); expect(d.view?.hiddenBodies).toEqual(['@body:nope']);
    const r = await c.edit([{ op: 'set', id: 'F4', path: 'depth', value: 25 }]);
    expect(r.ok).toBe(true);
    expect((c.document() as unknown as { view?: { saved?: unknown } }).view?.saved).toEqual(saved);
    const text = JSON.stringify(c.document());
    const c2 = await world(JSON.parse(text) as PartDoc);
    expect((c2.document() as unknown as { view?: { saved?: unknown } }).view?.saved).toEqual(saved);
  });
  it('setDocExtra writes the saved list without touching the body fields', async () => {
    const c = await world(doc());
    c.setDocExtra('view', { saved, hiddenBodies: ['@body:x'] });
    const d = c.document() as unknown as { view?: { saved?: unknown } };
    expect(d.view?.saved).toEqual(saved);
    expect(rowsOf(c)).toHaveLength(2);
  });
});
