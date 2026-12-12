// "Join loose ends" on an open profile must leave the profile closed in the stored geometry, so the extrude builds.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { joinGapsOp, openProfile } from './thinRules';

type Wire = Record<string, unknown>;
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

/** A 40 x 25 rectangle on Top with a 0.34 mm gap at one corner, plus e5 drawn on top of e1. */
const gapRect = (): Wire => ({
  type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 40, y: 0 }, { id: 'p3', x: 40, y: 25 }, { id: 'p4', x: 0, y: 25 }, { id: 'p5', x: 0, y: 0.34 }],
  entities: [
    { id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' },
    { id: 'e3', type: 'line', p1: 'p3', p2: 'p4' }, { id: 'e4', type: 'line', p1: 'p4', p2: 'p5' },
    { id: 'e5', type: 'line', p1: 'p1', p2: 'p2' },
  ],
  constraints: [],
});
const extrude: Wire = { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 };
const docOf = (features: Wire[]): PartDoc => ({ ...emptyPart('P'), upAxis: 'z', features, seq: features.length + 1 }) as unknown as PartDoc;

describe('Join loose ends closes the profile', () => {
  it('the joined sketch is closed and the extrude builds a solid', async () => {
    const d0 = docOf([gapRect(), extrude]);
    expect(openProfile(d0, 'F1')).not.toBeNull();
    const fix = joinGapsOp(d0, 'F1')!;
    const joined = (fix.op as unknown as { feature: Wire }).feature;
    const d1 = docOf([joined, extrude]);
    expect(openProfile(d1, 'F1')).toBeNull();
    const s = await Session.open(d1); sessions.push(s);
    const rep = await s.regenReport();
    expect(rep.errors).toEqual([]);
    expect((await s.massProps()).volume as number).toBeGreaterThan(40 * 25 * 10 * 0.99);
  });
});
