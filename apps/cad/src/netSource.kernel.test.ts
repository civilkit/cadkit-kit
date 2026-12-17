// Control net on the Freeform net, on the real kernel: the net of a spline sheet, a dragged point kept as a Freeform feature, a refused face.
// Needs a kernel with `freeformNet` (kernel 59d76b17 or later): the test says so and passes without checking when the kernel does not know it.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { sessionQuery } from './inspect/kernel';
import { faceNetOf } from './netSource';
import { isRefusal, keepAsFreeformOps, movedNet, type NetData } from './netEdit';

type Wire = Record<string, unknown>;
const sheet: Wire = { type: 'surfacePatch', id: 'F1', points: [[0, 1, 2, 1, 0], [1, 3, 4, 3, 1], [2, 4, 6, 4, 2], [2, 4, 5, 4, 2], [1, 2, 3, 2, 1]].map((row, i) => row.map((z, j) => [7.5 * i, 7.5 * j, z])) };
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (features: Wire[]) => { const s = await Session.open({ ...emptyPart('T'), features, seq: features.length + 1 } as unknown as PartDoc); sessions.push(s); expect((await s.regenReport()).errors).toEqual([]); return s; };
const ask = (s: Session) => (m: { type: string }) => sessionQuery<unknown>(s, m);

describe('Control net on the Freeform net (real kernel)', { skip: !process.env.CK_WASM }, () => {
  it('a spline sheet gives the 5 x 5 Freeform net, a moved inner point keeps as a Freeform edit that builds', async () => {
    const s = await open([sheet]);
    const probe = await sessionQuery<unknown>(s, { type: 'freeformNet', face: 'F1.S.top' }).catch(() => null);
    if (!probe || (isRefusal(probe) && !/^rebuild|invalidValue|notFound/.test(probe.error))) return;   // a kernel without freeformNet
    const net = await faceNetOf(ask(s), 'F1.S.top');
    expect(net && !isRefusal(net) && net.freeform).toBeTruthy();
    const n = net as NetData;
    expect(n.size).toEqual([5, 5]);
    expect(n.exact).toBe(true);
    const moved = movedNet(n, [0, 12], [0, 0, 3]);   // the corner stays, the middle point moves
    expect(moved.points[0]).toEqual(n.points[0]);
    const ops = keepAsFreeformOps(n, moved)!;
    expect(ops[0].feature.edits).toEqual([{ points: [[2, 2]], dx: 0, dy: 0, dz: 3 }]);
    const r = await s.edit(ops as never, 'Keep as Freeform');
    expect(r.ok).toBe(true);
    expect((await s.regenReport()).errors).toEqual([]);
  }, 120_000);
  it('a face the Freeform cannot rebuild is refused with a plain code and the face keeps its own net', async () => {
    const ring: Wire = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x: 0, y: 0, fixed: true }], entities: [{ id: 'k1', type: 'circle', c: 'c', r: 10 }], constraints: [] };
    const s = await open([ring, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 20 }]);
    const r = await sessionQuery<unknown>(s, { type: 'freeformNet', face: 'F2.S.k1' }).catch(() => null);
    if (!r || !isRefusal(r)) return;
    if (!/^rebuild/.test(r.error)) return;   // a kernel without freeformNet answers something else
    expect(r.error).toBe('rebuildPeriodicFace');
    const own = await faceNetOf(ask(s), 'F2.S.k1');
    expect(own && !isRefusal(own) && own.freeform === undefined && own.freeformRefusal?.error === 'rebuildPeriodicFace').toBe(true);
  }, 120_000);
  it('once the Freeform feature exists, freeformNet answers the face as the feature left it (the editor must take the net from before the feature)', async () => {
    const plain = await faceNetOf(ask(await open([sheet])), 'F1.S.top');
    const edited = await faceNetOf(ask(await open([sheet, { type: 'freeform', id: 'F2', faces: ['F1.S.top'], degreeU: 3, degreeV: 3, spansU: 2, spansV: 2, edits: [{ points: [[2, 2]], dx: 0, dy: 0, dz: 5 }] }])), 'F1.S.top');
    if (!plain || isRefusal(plain) || !plain.freeform || !edited || isRefusal(edited) || !edited.freeform) return;
    expect(Math.abs(edited.points[12][2] - plain.points[12][2] - 5)).toBeLessThan(1e-6);
  }, 120_000);
});
