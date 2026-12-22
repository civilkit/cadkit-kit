// Thicken on the real kernel: a tightly curved sheet refuses a thick wall and names the largest that fits, and the search for a thickness uses it.
import { describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { findMax, findThickness } from './thickenRules';

// an arc of radius about 5.6 (chord 8, height 4... a near half circle), extruded
const features = [
  { type: 'plane', id: 'P1', mode: 'frame', origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 0, 1] },
  { type: 'sketch', id: 'S1', plane: { kind: 'feature', id: 'P1' }, constraints: [], points: [{ id: 'c', x: 0, y: 0 }, { id: 'a', x: 5, y: 0 }, { id: 'b', x: -5, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
  { type: 'surfaceExtrude', id: 'F1', sketch: 'S1', end: 'blind', depth: 20 },
];
const thick = (thickness: number) => ({ type: 'thicken', surface: 'F1', thickness, side: 'back' });

describe('thicken limit', () => {
  it('a wall past the radius is refused; the search finds a wall that builds and the largest one', async () => {
    const s = await Session.open({ ...emptyPart(), features } as unknown as PartDoc);
    const probe = async (t: number) => { const r = await s.preview([{ op: 'add', feature: { ...thick(t), side: 'back' } } as never]); return { ok: r.ok, errors: r.errors as never }; };
    expect((await probe(20)).ok).toBe(false);
    const found = await findThickness(probe, 20);
    expect(found.value).toBeGreaterThan(0);
    const max = await findMax(probe, found.value!, 20);
    expect(max!.max).toBeGreaterThan(4);
    expect(max!.max).toBeLessThanOrEqual(5);
    await s.close();
  }, 120_000);
});
