// An inserted part that fails to build keeps its place (kernel: components[].partial, insertPartErrors with shownFaces or
// notPlaced): the three cases the kernel's own test takes, read through the Controller and worded by the app.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { registerCatalog } from '@kit/i18n';
import { composeMessage, diagStrings } from '@kit/viewdata';
import { Controller, type KernelFactory } from '../controller';
import { partialNames } from './model';

registerCatalog('en', diagStrings);
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
async function load(doc: PartDoc) {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(doc);
  return c;
}

const TOP = { kind: 'std', id: 'top' };
const rect = (sk: string, ext: string, x: number, y: number, w: number, h: number, sketch = sk) => [
  { type: 'sketch', id: sk, plane: TOP, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b], i) => ({ id: 'p' + i, x: a, y: b })),
    entities: [0, 1, 2, 3].map((i) => ({ type: 'line', id: 'e' + i, p1: 'p' + i, p2: 'p' + ((i + 1) % 4) })), constraints: [] },
  { type: 'extrude', id: ext, op: 'add', sketch, end: 'blind', depth: 10 },
];
const missing = (id: string) => ({ type: 'extrude', id, op: 'add', sketch: 'NOPE', end: 'blind', depth: 5 });
const part = (features: unknown[]) => ({ format: 'ck-part', version: 1, name: 'Bracket', features });
const asm = (p: unknown) => ({ format: 'ck-part', version: 1, kind: 'assembly', name: 'Asm', features: [{ type: 'insertPart', id: 'F1', name: 'Bracket', part: p, fixed: true }] }) as unknown as PartDoc;
const cause = (c: Controller) => composeMessage(c.diagnosis(), 'failed').cause;

describe('a failing inserted part against the kernel', () => {
  it('is placed as far as it builds, marked partial, and says so', async () => {
    const c = await load(asm(part([...rect('F1', 'F2', 0, 0, 40, 30), missing('F3')])));
    expect(c.components().map((x) => [x.id, x.partial])).toEqual([['F1', true]]);
    expect(partialNames(c.document() as never, c.components())).toEqual(['Bracket']);
    expect(c.diagnosis().roots[0]).toMatchObject({ id: 'F1', code: 'insertPartErrors' });
    expect(c.diagnosis().roots[0].params?.shownFaces).toBe(6);
    expect(cause(c)).toBe("The inserted part has features that don't build; it is shown as far as it builds.");
  });

  it('is not placed when its first solid feature fails, and says why', async () => {
    const c = await load(asm(part([...rect('F1', 'F2', 0, 0, 40, 30, 'NOPE'), ...rect('F3', 'F4', 50, 0, 5, 5)])));
    expect(c.components()).toEqual([]);
    expect(cause(c)).toBe("The inserted part has features that don't build, and it is not shown: its first solid feature did not build.");
  });

  it('uses the plain sentence when nothing builds', async () => {
    const c = await load(asm(part([missing('F2')])));
    expect(c.components()).toEqual([]);
    expect(c.diagnosis().roots[0].params?.notPlaced).toBeUndefined();
    expect(cause(c)).toBe("The inserted part has features that don't build.");
  });
});
