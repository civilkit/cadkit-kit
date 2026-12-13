import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { fitDerivatives, handlePointId, tangentsOf, type SketchDraft } from '@kit/sketch';
import { Controller, type KernelFactory, type SketchEditView, type ViewSink } from './controller';

// Spline tangent handles: the view carries a handle point per fit point, dragging one writes `tangents` on the spline (kept exactly), and the
// drop is one undo step. Needs a kernel that knows `tangents` / `fitTangents`.

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('spline tangent handles', { skip: !process.env.CK_WASM }, () => {
  it('draws handles, drags one into a tangent the kernel keeps, and the drop is one undo step', async () => {
    const edits: Array<SketchEditView | null> = [];
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit(v) { edits.push(v); } };
    const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view, kernel });
    await c.load({ ...emptyPart('Spl'), features: [], seq: 1 } as unknown as PartDoc);
    expect(await c.beginNewSketch('front')).not.toBeNull();
    const d0 = c.sketchDraft()!;
    const draft: SketchDraft = { ...d0, points: [...d0.points, { id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 6 }, { id: 'c', x: 20, y: 0 }], entities: [...d0.entities, { id: 's1', type: 'spline', pts: ['a', 'b', 'c'] } as never] };
    expect((await c.applySketchDraft(draft)).ok).toBe(true);
    const shown = edits.filter(Boolean).at(-1)!;
    const handleIds = shown.sketch.points.map((p) => p.id).filter((id) => id.startsWith('~tan:'));
    expect(handleIds).toEqual(['a', 'b', 'c'].map((p) => handlePointId('s1', p)));
    expect(c.sketchDraft()!.points.some((p) => p.id.startsWith('~tan:'))).toBe(false);   // never in the document
    // drag the handle of the middle point straight up: the curve must leave b going up
    const before = c.sketchDraft()!;
    for (const [u, v] of [[10, 8], [10, 10], [10, 12]] as Array<[number, number]>) await c.dragSketchTangent('s1', 'b', u, v, 0);
    const r = await c.endSketchDrag();
    expect(r.ok).toBe(true);
    const t = tangentsOf(c.sketchDraft()!.entities.find((e) => e.id === 's1'));
    expect(t).toHaveLength(1);
    expect(t[0].p).toBe('b');
    expect(Math.abs(t[0].d[0])).toBeLessThan(1e-9);
    expect(t[0].d[1]).toBeGreaterThan(0);
    // the kernel reports the tangent it holds, and the handle sits where it was dragged
    const after = edits.filter(Boolean).at(-1)!;
    const hb = after.sketch.points.find((p) => p.id === handlePointId('s1', 'b'))!;
    expect(hb.x).toBeCloseTo(10, 6);
    expect(hb.y).toBeCloseTo(12, 6);
    expect(after.fitTangents?.s1?.[1]?.[0]).toBeCloseTo(0, 6);
    // one undo step: back to no tangent
    expect(await c.undoSketch()).toBeTruthy();
    expect(tangentsOf(c.sketchDraft()!.entities.find((e) => e.id === 's1'))).toEqual([]);
    expect(c.sketchDraft()!.points.find((p) => p.id === 'b')).toEqual(before.points.find((p) => p.id === 'b'));
  }, 180_000);

  it('the curve drawn on screen is the kernel\'s: the derivatives it solves match the ones the kernel reports', async () => {
    const edits: Array<SketchEditView | null> = [];
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit(v) { edits.push(v); } };
    const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view, kernel });
    await c.load({ ...emptyPart('Spl2'), features: [], seq: 1 } as unknown as PartDoc);
    expect(await c.beginNewSketch('front')).not.toBeNull();
    const d0 = c.sketchDraft()!;
    const P = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 6 }, { id: 'c', x: 20, y: 0 }, { id: 'd', x: 30, y: 5 }, { id: 'e', x: 41, y: -3 }];
    const draft: SketchDraft = { ...d0, points: [...d0.points, ...P], entities: [...d0.entities, { id: 's1', type: 'spline', pts: ['a', 'b', 'c', 'd', 'e'], tangents: [{ p: 'b', d: [0.2, 1.4] }, { p: 'd', d: [1, -0.5] }] } as never] };
    expect((await c.applySketchDraft(draft)).ok).toBe(true);
    const shown = edits.filter(Boolean).at(-1)!;
    const kern = shown.fitTangents!.s1!;
    const mine = fitDerivatives(P, false, [null, [0.2, 1.4], null, [1, -0.5], null]);
    kern.forEach((k, i) => { expect(mine[i][0]).toBeCloseTo(k[0], 6); expect(mine[i][1]).toBeCloseTo(k[1], 6); });
  }, 180_000);
});
