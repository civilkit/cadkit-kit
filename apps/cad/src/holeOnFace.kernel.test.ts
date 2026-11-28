// The Hole tool on a curved face against the kernel: a hole placed on the wall of a cylinder (no sketch) drills along the surface normal.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { newHoleOnFace } from './holeData';

const R = 15, LEN = 40, D = 6.6;
const doc = (): PartDoc => ({
  ...emptyPart('Rod'),
  features: [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'circle', c: 'c', r: R }], constraints: [] },
    { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: LEN },
  ],
  seq: 3,
}) as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const volume = async (s: Session) => ((await s.massProps()) as { volume: number }).volume;

describe('a hole on a cylinder wall', () => {
  it('is a face hole (no sketch) that goes through the rod along the normal and leaves a valid body', async () => {
    const s = await Session.open(doc()); sessions.push(s);
    const base = await volume(s);
    const hole = { ...newHoleOnFace('F2.S.e1', { surface: 'cylinder', at: null }), id: 'F3' };
    expect(hole).toMatchObject({ type: 'hole', face: 'F2.S.e1', around: 0, end: 'through' });
    expect(hole).not.toHaveProperty('sketch');
    const r = await s.edit([{ op: 'add', feature: hole }]);
    const v = await s.verify();
    expect(r.ok).toBe(true);
    expect(v.regen.errors).toEqual([]);
    expect(((await s.validate()) as { ok: boolean }).ok).toBe(true);
    const removed = base - (await volume(s));
    // a 6.6 mm hole through a 30 mm rod removes a bit under pi * 3.3^2 * 30 (the curved ends take less)
    expect(removed).toBeGreaterThan(0.85 * Math.PI * (D / 2) ** 2 * 2 * R);
    expect(removed).toBeLessThan(1.02 * Math.PI * (D / 2) ** 2 * 2 * R);
  });
});
