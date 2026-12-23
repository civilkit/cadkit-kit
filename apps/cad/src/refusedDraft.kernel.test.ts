import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { revolveOps } from './featureCommands';
import { draftOps } from './refusedDraft';

const DRAFTABLE = new Set(['revolve', 'extrude']);
// two joined lines, open, no construction line: what the revolve has to add an axis to
const sketch = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 10, y: 0 }, { id: 'b', x: 20, y: 0 }, { id: 'c', x: 20, y: 15 }],
  entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }], constraints: [] };

describe('draftOps', () => {
  it('keeps the sketch edit and adds the feature suppressed', () => {
    const ops = revolveOps(sketch as never)!;
    const d = draftOps(ops, DRAFTABLE)!;
    expect(d.map((o) => o.op)).toEqual(['replace', 'add']);
    expect((d[1] as { feature: Record<string, unknown> }).feature).toMatchObject({ type: 'revolve', suppressed: true, draftNew: true });
  });
  it('is not for kinds without an editor, or other edit shapes', () => {
    expect(draftOps([{ op: 'add', feature: { type: 'thread' } as never }], DRAFTABLE)).toBeNull();
    expect(draftOps([{ op: 'add', feature: { type: 'revolve' } as never }, { op: 'add', feature: { type: 'revolve' } as never }], DRAFTABLE)).toBeNull();
    expect(draftOps([], DRAFTABLE)).toBeNull();
  });
});

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe.skipIf(!process.env.CK_WASM)('a refused revolve of an open sketch, on the real kernel', () => {
  it('is refused as it is, and kept with its axis line as a draft', async () => {
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view, kernel });
    await c.load({ format: 'ck-part', version: 1, features: [sketch] } as unknown as PartDoc);
    const ops = revolveOps(sketch as never)!;
    expect((await c.edit(ops)).ok).toBe(false);
    expect((await c.edit(draftOps(ops, DRAFTABLE)!)).ok).toBe(true);
    const doc = c.document()!;
    expect(doc.features.map((f) => f.type)).toEqual(['sketch', 'revolve']);
    expect((doc.features[0] as unknown as { entities: Array<{ construction?: boolean }> }).entities.filter((e) => e.construction)).toHaveLength(1);
  });
});
