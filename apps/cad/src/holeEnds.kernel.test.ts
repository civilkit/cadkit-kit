// The hole ends the editor now offers (up to a face, and a distance from one) build what they say on the real kernel.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { patchEnd } from './holeData';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close())); });
/** A 40 x 40 x 10 block on top of nothing, with a pocket floor 6 below its top, and a d6 hole from the top. */
const rect = (id: string, x: number, y: number, w: number, h: number, plane: unknown) => ({ type: 'sketch', id, plane, points: [{ id: 'a', x, y }, { id: 'b', x: x + w, y }, { id: 'c', x: x + w, y: y + h }, { id: 'd', x, y: y + h }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'c', p2: 'd' }, { id: 'e4', type: 'line', p1: 'd', p2: 'a' }], constraints: [] });
const top = { kind: 'std', id: 'top' };
const doc = (hole: Record<string, unknown>) => ({ format: 'ck-part', version: 1, name: 'h', features: [rect('F1', 0, 0, 40, 40, top), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }, { type: 'sketch', id: 'F3', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'p', x: 20, y: 20 }], entities: [{ id: 'e1', type: 'point', p: 'p' }], constraints: [] }, { type: 'hole', id: 'F4', sketch: 'F3', kind: 'simple', diameter: 6, ...hole }] }) as unknown as PartDoc;
const volume = async (hole: Record<string, unknown>) => {
  const s = await Session.open(doc(hole)); sessions.push(s);
  return { errors: (await s.verify()).regen.errors, v: (await s.facts()).volume! };
};

describe('hole ends at a face', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  const area = Math.PI * 9, bottom = { kind: 'face', id: 'F2.C0' };
  it('up to the bottom face goes right through; offset from it stops short of it', async () => {
    const to = await volume({ ...patchEnd({}, 'upToFace'), endRef: bottom });
    expect(to.errors).toEqual([]);
    expect(to.v).toBeCloseTo(16000 - area * 10, 3);
    // the offset runs along the face's outward normal: inwards (into the block) is negative
    const short = await volume({ ...patchEnd({}, 'offsetFromFace'), endRef: bottom, offset: -4 });
    expect(short.errors).toEqual([]);
    expect(short.v).toBeCloseTo(16000 - area * 6, 3);
  });
});
