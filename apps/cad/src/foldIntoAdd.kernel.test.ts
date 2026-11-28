// One Undo takes back a feature made and then edited in its panel: the panel edits are folded into the add step (L1). Against the real kernel; skipped without CK_WASM.
import { afterEach, describe, expect, it } from 'vitest';
import { Session, type EditOp } from '@ck/session';
import { emptyPart } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from './controller';
import './locales/en';

const opened: Session[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.close().catch(() => {}))); });

async function rig() {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); opened.push(s); return s; } };
  const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(emptyPart('t'));
  const hist = () => (c as unknown as { session: Session }).session.history().length;
  const sketch = { op: 'add', feature: {
    type: 'sketch', plane: { kind: 'std', id: 'front' },
    points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -10, y: -10 }, { id: 'p2', x: 10, y: -10 }, { id: 'p3', x: 10, y: 10 }, { id: 'p4', x: -10, y: 10 }],
    entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([id, a, b]) => ({ id, type: 'line', p1: a, p2: b })), constraints: [],
  } } as unknown as EditOp;
  return { c, hist, sketch };
}
// as the app adds it: no id, the session gives the feature one
const extrude = { op: 'add', feature: { type: 'extrude', sketch: 'F1', op: 'add', end: 'blind', depth: 10 } } as unknown as EditOp;

describe('panel edits of a new feature fold into its add step', { skip: !process.env.CK_WASM }, () => {
  it('a field edit after the add is still ONE step: one Undo removes the feature', async () => {
    const { c, hist, sketch } = await rig();
    expect((await c.commit([sketch])).ok).toBe(true);
    expect((await c.commit([extrude])).ok).toBe(true);
    const h = hist();
    const f2 = c.document()!.features.at(-1)!.id as string;
    expect(f2).toBe('F2');
    expect(c.canFoldIntoAdd('F2')).toBe(true);
    const r = await c.commitFoldedIntoAdd('F2', [{ op: 'set', id: 'F2', path: 'depth', value: 25 } as unknown as EditOp]);
    expect(r.ok).toBe(true);
    expect(hist()).toBe(h);                                              // no extra step
    expect((c.document()!.features.find((f) => f.id === 'F2') as unknown as { depth: number }).depth).toBe(25);
    await c.undo();
    expect(c.document()!.features.map((f) => f.id)).toEqual(['F1']);    // one Undo took the extrude back
  });
  it('Cut + flip typed in the panel of a just-added extrude (as the app adds it, with no id) still folds', async () => {
    const { c, hist, sketch } = await rig();
    await c.commit([sketch]); await c.commit([extrude]);   // a body to cut
    await c.commit([sketch]);                               // a second sketch (F3)
    await c.commit([{ op: 'add', feature: { type: 'extrude', sketch: 'F3', op: 'add', end: 'blind', depth: 4 } } as unknown as EditOp]);   // the new feature
    const id = c.document()!.features.at(-1)!.id as string;
    const h = hist();
    expect(c.canFoldIntoAdd(id)).toBe(true);
    const ops = [{ op: 'set', id, path: 'op', value: 'cut' }, { op: 'set', id, path: 'flip', value: true }] as unknown as EditOp[];
    expect((await c.commitFoldedIntoAdd(id, ops)).ok).toBe(true);
    expect(hist()).toBe(h);
    expect((c.document()!.features.at(-1) as unknown as { op: string }).op).toBe('cut');
    await c.undo();
    expect(c.document()!.features.map((f) => f.type)).toEqual(['sketch', 'extrude', 'sketch']);
  });
  it('it does nothing special when the add is not the newest step', async () => {
    const { c, sketch } = await rig();
    await c.commit([sketch]); await c.commit([extrude]);
    await c.commit([{ op: 'set', id: 'F1', path: 'name', value: 'S' } as unknown as EditOp]);
    expect(c.canFoldIntoAdd('F2')).toBe(false);
  });
  it('refused edits leave the plain add in place and report the refusal', async () => {
    const { c, hist, sketch } = await rig();
    await c.commit([sketch]); await c.commit([extrude]);
    const h = hist();
    const r = await c.commitFoldedIntoAdd('F2', [{ op: 'set', id: 'F2', path: 'sketch', value: 'F99' } as unknown as EditOp]);
    expect(r.ok).toBe(false);
    expect(hist()).toBe(h);
    expect(c.document()!.features.map((f) => f.id)).toEqual(['F1', 'F2']);
    expect((c.document()!.features[1] as unknown as { depth: number }).depth).toBe(10);
  });

  it('opening a sketch and finishing it without a change is no history step (the pencil round trip leaves no phantom Undo)', async () => {
    const { c, hist, sketch } = await rig();
    await c.commit([sketch]); await c.commit([extrude]);
    const h = hist();
    const view = await c.beginSketch('F1');
    expect(view).not.toBeNull();
    const r = await c.commitSketch();
    expect(r?.ok).toBe(true);
    expect(hist()).toBe(h);
    expect(c.document()!.features.map((f) => f.id)).toEqual(['F1', 'F2']);
  });
});
