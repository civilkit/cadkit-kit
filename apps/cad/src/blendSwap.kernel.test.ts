// Fillet <-> chamfer, unit and on the real kernel.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { swapBlend } from './blendSwap';

const edge = { faces: ['F2.C1', 'F2.S.e1'], at: [20, 0, 10] };

describe('swapBlend', () => {
  it('turns the radius into an equal distance and keeps the edges, id and name', () => {
    expect(swapBlend({ type: 'fillet', id: 'F3', name: 'Lip', radius: '=r', edges: [edge] })).toEqual({ feature: { type: 'chamfer', id: 'F3', name: 'Lip', edges: [edge], chamferType: 'equal', distance: '=r' }, dropped: [] });
  });
  it('says what has no place in the new one', () => {
    expect(swapBlend({ type: 'chamfer', id: 'F3', chamferType: 'distanceDistance', distance: 2, distance2: 3, edges: [edge] })!.dropped).toEqual(['chamferShape', 'distance2']);
    expect(swapBlend({ type: 'fillet', id: 'F3', filletType: 'variable', radii: [1, 3], edges: [{ ...edge, radius: 2 }] })!.dropped).toEqual(['variableRadius', 'radii', 'perEdge']);
  });
  it('is not offered for a vertex chamfer, a full round or another feature', () => {
    expect(swapBlend({ type: 'chamfer', id: 'F3', chamferType: 'vertex', distance: 2, edges: [edge] })).toBeNull();
    expect(swapBlend({ type: 'fillet', id: 'F3', filletType: 'fullRound' })).toBeNull();
    expect(swapBlend({ type: 'extrude', id: 'F2' })).toBeNull();
  });
});

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const plate = (radius: number, after: unknown[] = []): PartDoc => ({ format: 'ck-part', version: 1, features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 40, y: 0 }, { id: 'c', x: 40, y: 20 }, { id: 'd', x: 0, y: 20 }],
    entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
  { type: 'fillet', id: 'F3', radius, edges: [edge] }, ...after,
] }) as unknown as PartDoc;
async function swap(doc: PartDoc) {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(doc);
  const before = (await c.massProps())!.volume!;
  const f = c.document()!.features.find((x) => x.id === 'F3') as unknown as Record<string, unknown>;
  const r = await c.edit([{ op: 'replace', id: 'F3', feature: swapBlend(f)!.feature } as never]);
  return { c, r, before, after: (await c.massProps())!.volume!, type: c.document()!.features.find((x) => x.id === 'F3')!.type };
}

describe.skipIf(!process.env.CK_WASM)('fillet to chamfer on the real kernel', () => {
  it('replaces it as one undo step', async () => {
    const { c, r, after, type } = await swap(plate(2));
    expect(r.ok).toBe(true);
    expect(type).toBe('chamfer');
    expect(after).toBeCloseTo(40 * 20 * 10 - 40 * 2, 3);   // an equal 2 mm chamfer takes d²/2 x the length
    await c.undo();
    expect(c.document()!.features.find((x) => x.id === 'F3')!.type).toBe('fillet');
  }, 600_000);
  it('keeps the original when a later feature cannot stand on the result', async () => {
    // a sketch on the flat chamfer face: a round in its place is not flat
    const chamfered = plate(2, [{ type: 'sketch', id: 'F4', plane: { kind: 'face', id: 'F3.B0' }, points: [{ id: 'c', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r: 0.5 }], constraints: [] },
      { type: 'extrude', id: 'F5', op: 'add', sketch: 'F4', end: 'blind', depth: 1 }]);
    chamfered.features[2] = { type: 'chamfer', id: 'F3', chamferType: 'equal', distance: 2, edges: [edge] } as never;
    const { r, before, after, type } = await swap(chamfered);
    expect(r.ok).toBe(false);
    expect(type).toBe('chamfer');
    expect(after).toBeCloseTo(before, 6);
  }, 600_000);
});
