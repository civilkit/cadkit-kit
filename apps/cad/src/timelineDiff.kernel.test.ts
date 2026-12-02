// The History panel's "Later features" after a real edit on the kernel: a fillet that follows a taller box is listed, an unrelated sketch is not.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { editSummaries } from './timelineDiff';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('later features after an edit', { skip: !process.env.CK_WASM }, () => {
  it('box depth 20 -> 30: the fillet is listed as affected, the sketch (no faces) is not claimed unchanged', async () => {
    const store = createStore();
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(emptyPart('Box') as unknown as PartDoc);
    const sq = (id: string, plane: string) => ({ type: 'sketch', id, plane: { kind: 'std', id: plane }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 40, y: 0 }, { id: 'c', x: 40, y: 40 }, { id: 'd', x: 0, y: 40 }], entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] });
    await c.edit([{ op: 'add', feature: sq('F1', 'top') }, { op: 'add', feature: { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 20 } }] as never);
    const edges = c.bodyEdges().filter((e) => e.faces?.length === 2 && e.faces.every((f) => f.startsWith('F2.S.')));
    const picked = edges.map((e) => ({ faces: [...e.faces!], at: [...e.mid!] }));
    const r = await c.edit([{ op: 'add', feature: { type: 'fillet', id: 'F3', radius: 2, edges: picked } }, { op: 'add', feature: sq('F4', 'front') }] as never);
    expect((r as { ok?: boolean }).ok, JSON.stringify(r).slice(0, 200)).toBe(true);
    const e = await c.edit([{ op: 'set', id: 'F2', path: 'depth', value: 30 }] as never);
    expect((e as { ok?: boolean }).ok).toBe(true);
    const rec = (e as { record?: { id: string } }).record!;
    // the reference check may report a moment after the edit
    for (let i = 0; i < 50 && !editSummaries.value[rec.id]?.some((x) => x.id === 'F3' && x.state !== 'unchanged'); i++) await new Promise((r2) => setTimeout(r2, 100));
    const s = editSummaries.value[rec.id] ?? [];
    expect(s.map((x) => x.id)).toEqual(['F3']);   // the unrelated sketch has no faces of its own: nothing is claimed about it
    expect(s.find((x) => x.id === 'F3')!.state).not.toBe('unchanged');
  });

  it('a label-only edit leaves no summary', async () => {
    const store = createStore();
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(emptyPart('Box') as unknown as PartDoc);
    const before = Object.keys(editSummaries.value).length;
    await c.edit([{ op: 'add', feature: { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [], entities: [], constraints: [] } }] as never);
    expect(Object.keys(editSummaries.value).length).toBe(before);
  });
});
