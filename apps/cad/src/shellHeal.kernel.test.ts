// Per-face shell walls and Delete face with heal, against the real kernel: what builds, and the plain words when it is refused.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { adviceOf, maxSizeOf, reasonOf } from './diagnosticsText';
import { editorFixes } from './editorFixes';
import './i18n';

type Wire = Record<string, unknown>;
const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: x0, y: y0 }, { id: 'p2', x: x1, y: y0 }, { id: 'p3', x: x1, y: y1 }, { id: 'p4', x: x0, y: y1 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })),
  constraints: [],
});
/** A 40 x 25 x 10 box (on the top plane: F2.C1 is its top face), then `extra`. */
const boxDoc = (extra: Wire[]): PartDoc => ({
  ...emptyPart('Box'),
  features: [{ ...rect('F1', 0, 0, 40, 25), plane: { kind: 'std', id: 'top' } }, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }, ...extra],
  seq: 20,
}) as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function controllerOf(doc: PartDoc) {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(doc);
  return c;
}


describe('per-face shell walls and heal, end to end', { skip: !process.env.CK_WASM }, () => {
  it('a face with its own wall builds (it shells, and the thicker wall previews clean)', async () => {
    const box = await controllerOf(boxDoc([]));
    const side = box.bodyFaces()!.faceIds.find((f) => f.startsWith('F2.S.'))!;
    const plain = await controllerOf(boxDoc([{ type: 'shell', id: 'F9', faces: ['F2.C1'], thickness: 1 }]));
    const own = await controllerOf(boxDoc([{ type: 'shell', id: 'F9', faces: ['F2.C1'], thickness: 1, faceThickness: [{ face: side, thickness: 3 }] }]));
    const count = (c: Controller) => c.bodyFaces()!.faceIds.length;
    expect(count(plain)).toBeGreaterThan(6);
    expect(count(own)).toBeGreaterThan(6);   // it shelled (a refusal leaves the plain 6-face box)
    expect(count(own)).toBe(count(plain));
    const r = await own.preview([{ op: 'set', id: 'F9', path: 'faceThickness', value: [{ face: side, thickness: 3.5 }] } as never], 0);
    expect(r.ok, r.hint).toBe(true);
  }, 120000);

  it('an open face given its own wall is refused in plain words (a cause and an action)', async () => {
    const c = await controllerOf(boxDoc([{ type: 'shell', id: 'F9', faces: ['F2.C1'], thickness: 1 }]));
    const bad = await c.preview([{ op: 'set', id: 'F9', path: 'faceThickness', value: [{ face: 'F2.C1', thickness: 3 }] } as never], 0);
    expect(bad.ok).toBe(false);
    const root = bad.diagnosis!.roots[0];
    expect(reasonOf(root)).toMatch(/open/i);
    expect(adviceOf(root)).toMatch(/thickness list|leave open/i);
  }, 120000);

  it('Delete face with heal on a box top that has nothing to close over is refused in plain words', async () => {
    const c = await controllerOf(boxDoc([]));
    const bad = await c.preview([{ op: 'add', feature: { type: 'deleteFace', id: 'F9', mode: 'heal', faces: ['F2.C1'], edges: [] } } as never], 0);
    expect(bad.ok, bad.hint).toBe(false);
    const root = bad.diagnosis!.roots[0];
    expect(reasonOf(root)).toMatch(/gap|heal/i);
    expect(adviceOf(root)).toMatch(/\w+/);
  }, 120000);

  it('a per-face wall that is too thick offers the largest that builds, written into that row, and it builds', async () => {
    const box = await controllerOf(boxDoc([]));
    const side = box.bodyFaces()!.faceIds.find((f) => f.startsWith('F2.S.'))!;
    const doc = boxDoc([{ type: 'shell', id: 'F9', faces: ['F2.C1'], thickness: 1, faceThickness: [{ face: side, thickness: 2 }] }]);
    const c = await controllerOf(doc);
    const feature = (c.document()!.features as unknown as Array<Record<string, unknown>>).find((f) => f.id === 'F9')!;
    const bad = await c.preview([{ op: 'set', id: 'F9', path: 'faceThickness', value: [{ face: side, thickness: 30 }] } as never], 0);
    expect(bad.ok).toBe(false);
    const root = bad.diagnosis!.roots[0];
    if (!maxSizeOf(root.params)) return;   // a kernel older than the per-face maxSize (e686fcd3) refuses without a number: nothing to offer yet
    const fix = editorFixes(root, feature, { faceThickness: [{ face: side, thickness: 30 }] }).fixes.find((f) => f.key === 'maxSize');
    expect(fix, JSON.stringify(root.params)).toBeTruthy();
    expect(fix!.path).toBe('faceThickness');
    expect(adviceOf(root)).toMatch(/^Set the [a-z ]+ to \d+(\.\d+)? mm or less\./);
    const good = await c.preview([{ op: 'set', id: 'F9', path: fix!.path, value: fix!.value } as never], 0);
    expect(good.ok, good.hint).toBe(true);
  }, 120000);
});
