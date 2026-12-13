// A part with a failing feature: it keeps its history, the tree marks the bad feature (and what it blocks), the model still shows what built, and a fix edit works.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('part with a failing feature', { skip: !process.env.CK_WASM }, () => {
  it('loads with the history intact, shows red, shows what built, and can be fixed', async () => {
    const doc = JSON.parse(readFileSync(`${process.cwd()}/apps/cad/public/samples/large-sample.ckpart`, 'utf8')) as PartDoc;
    const n = doc.features.length;
    const orig = (doc.features.find((f) => f.id === 'F2') as unknown as { angle: number }).angle;
    (doc.features.find((f) => f.id === 'F2') as unknown as { angle: number }).angle = 120;
    const bodies: unknown[] = [];
    const view: ViewSink = { setBody(b: unknown) { bodies.push(b); }, setHighlight() {}, setSketchEdit() {}, setThreads() {} } as never;
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const store = createStore();
    const c = new Controller({ store, view, kernel });
    await c.load(doc);
    // history intact
    expect(c.document()).not.toBeNull();
    expect(store.featureStatus.value.length).toBe(n);
    expect(store.featureStatus.value.some((x) => !x.ok)).toBe(true);
    expect(bodies.length).toBeGreaterThan(0);   // the viewer got a body: what built still shows
    // editable: set the angle back
    const fix = await c.commit([{ op: 'set', id: 'F2', path: 'angle', value: orig }]);
    expect(fix.ok).toBe(true);
    expect(store.featureStatus.value.filter((x) => !x.ok).length).toBe(0);
  }, 300000);

  it('an older file whose Combine would build differently under the current body rules is flagged; a current file or one without a Combine is not', async () => {
    const cube = (id: number, x0: number, name: string) => [
      { type: 'sketch', id: `S${id}`, plane: { kind: 'std', id: 'top' }, points: [{ id: 'p1', x: x0, y: 0 }, { id: 'p2', x: x0 + 10, y: 0 }, { id: 'p3', x: x0 + 10, y: 10 }, { id: 'p4', x: x0, y: 10 }],
        entities: [{ type: 'line', id: 'e1', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e2', p1: 'p2', p2: 'p3' }, { type: 'line', id: 'e3', p1: 'p3', p2: 'p4' }, { type: 'line', id: 'e4', p1: 'p4', p2: 'p1' }], constraints: [] },
      { type: 'extrude', id: `F${id}`, op: 'newBody', body: name, sketch: `S${id}`, end: 'blind', depth: 10 },
    ];
    const features = [...cube(2, 0, 'D'), ...cube(4, 20, '__tool4'), { type: 'combine', id: 'U', op: 'union', target: { body: 'D' }, tools: [{ body: '__tool4' }] }];
    const base = { format: 'ck-part', version: 1, name: 'p', features, seq: 10, rollback: null, material: 'steel', counters: {} };
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} } as never;
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view, kernel });
    await c.load({ ...base } as unknown as PartDoc, { quiet: true });
    expect(await c.bodyRulesWouldChange({ ...base } as unknown as PartDoc)).toBe(true);
    expect(await c.bodyRulesWouldChange({ ...base, bodyRules: 2 } as unknown as PartDoc)).toBe(false);
    expect(await c.bodyRulesWouldChange({ ...base, features: features.slice(0, 2) } as unknown as PartDoc)).toBe(false);
  }, 300000);
});
