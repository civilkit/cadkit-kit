// A marked overlap on the real kernel: the pair the check reports, kept in the part through save, reload and undo.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';
import { isIntended, MARKS_KEY, readMarks, withMark } from './overlaps';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const box = (id: string, x: number) => ({ type: 'sketch', id, plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x, y: 0 }, { id: 'b', x: x + 10, y: 0 }, { id: 'c', x: x + 10, y: 10 }, { id: 'd', x, y: 10 }],
  entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] });
const two = (): PartDoc => ({ format: 'ck-part', version: 1, features: [box('F1', 0), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }, box('F3', 8), { type: 'extrude', id: 'F4', op: 'newBody', body: 'Pin', sketch: 'F3', end: 'blind', depth: 10 }] }) as unknown as PartDoc;
async function open(doc: PartDoc) {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(doc);
  return c;
}

describe.skipIf(!process.env.CK_WASM)('intended overlaps on the real kernel', () => {
  it('keeps the mark with the part, and undo takes it away', async () => {
    const c = await open(two());
    const [pair] = (await c.interference())!.pairs;
    expect(pair!.volume).toBeCloseTo(200, 3);
    c.setUndoableExtra(MARKS_KEY, withMark([], pair!.a, pair!.b, pair!.volume!));
    const saved = structuredClone(c.document()!);
    const again = await open(saved);
    expect(again.buildErrors()).toEqual([]);
    const [same] = (await again.interference())!.pairs;
    expect(isIntended(readMarks(again.document()), same!.a, same!.b, same!.volume!)).toBe(true);
    await c.undo();
    expect(readMarks(c.document())).toEqual([]);
  }, 600_000);
});
