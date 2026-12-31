// The kernel's exact `curvatureMap` against what the viewer reads: a solid cylinder (k = 1/r and 0), and a sheet made by deleting a face of a box (a surface body gets its own entry).
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { readCurvatureBodies } from '@kit/viewport';
import { sessionQuery } from './inspect/kernel';

type Wire = Record<string, unknown>;
const front = { kind: 'std', id: 'front' };
const ring: Wire = { type: 'sketch', id: 'F1', plane: front, points: [{ id: 'c', x: 0, y: 0, fixed: true }], entities: [{ id: 'k1', type: 'circle', c: 'c', r: 10 }], constraints: [] };
const rect: Wire = {
  type: 'sketch', id: 'F1', plane: front,
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p2', x: 20, y: 0 }, { id: 'p3', x: 20, y: 10 }, { id: 'p4', x: 0, y: 10 }],
  entities: [['e1', 'O', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'O']].map(([id, a, b]) => ({ id, type: 'line', p1: a, p2: b })), constraints: [],
};
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (features: Wire[]) => { const s = await Session.open({ ...emptyPart(), features } as unknown as PartDoc); sessions.push(s); expect((await s.regenReport()).errors).toEqual([]); return s; };

describe('curvatureMap on the real kernel', () => {
  it('a solid cylinder: its side faces have curvature 1/10 and 0 (one principal curvature each), and the reply reads', async () => {
    const s = await open([ring, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 20 }]);
    const raw = await sessionQuery<unknown>(s, { type: 'curvatureMap' });
    const bodies = readCurvatureBodies(raw);
    expect(bodies.length).toBeGreaterThanOrEqual(1);
    const b = bodies[0]!;
    let sawCurved = false;
    for (let i = 0; i < b.k.length; i += 2) {
      const k1 = b.k[i]!, k2 = b.k[i + 1]!;
      const big = Math.max(Math.abs(k1), Math.abs(k2)), small = Math.min(Math.abs(k1), Math.abs(k2));
      if (big > 1e-6) { sawCurved = true; expect(big).toBeCloseTo(0.1, 4); expect(small).toBeLessThan(1e-6); }
    }
    expect(sawCurved).toBe(true);
    // the sign: record what the kernel gives for the outside of a convex cylinder, so the viewer's scale (red = convex?) can be checked against it
    const meanSigns = new Set<number>();
    for (let i = 0; i < b.k.length; i += 2) { const m = (b.k[i]! + b.k[i + 1]!) / 2; if (Math.abs(m) > 1e-6) meanSigns.add(Math.sign(m)); }
    expect([...meanSigns]).toEqual([1]);   // convex outside: positive mean curvature, the same sign the viewer's estimate uses
  }, 120_000);
  it('a sheet (a box with a face deleted) gets its own entry with its id', async () => {
    const s = await open([rect, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 5 }, { type: 'deleteFace', id: 'F3', mode: 'delete', faces: ['F2.C1'], edges: [] }]);
    const raw = await sessionQuery<{ bodies?: Array<{ id: unknown }> }>(s, { type: 'curvatureMap' });
    expect((raw?.bodies ?? []).map((b) => b.id)).toEqual([null, 'F3']);   // the solid's entry first, then one per surface body
    const bodies = readCurvatureBodies(raw);
    expect(bodies.length).toBeGreaterThanOrEqual(1);
  }, 120_000);

  it('every triangle names its face, so a hover or selection tint can be cut from this mesh (the cylinder: each face has triangles)', async () => {
    const s = await open([ring, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 20 }]);
    const [b] = readCurvatureBodies(await sessionQuery<unknown>(s, { type: 'curvatureMap' }));
    expect(b!.faces).toHaveLength(3);
    expect(b!.triFace).toHaveLength(b!.positions.length / 9);
    expect(new Set(b!.triFace)).toEqual(new Set([0, 1, 2]));
  });
});
