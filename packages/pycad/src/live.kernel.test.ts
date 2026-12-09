import { afterEach, describe, expect, it } from 'vitest';
import { Session, type EditOp } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { runPyCadLive } from './live';
import type { Feat } from './diff';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (part: Record<string, unknown>) => { const s = await Session.open(part as unknown as PartDoc); sessions.push(s); return s; };
const P = 'import sand3d as s3d\n';
const volume = async (s: Session) => (await s.facts()).volume;

/** apply the rerun as edits to a session opened on the first run, and compare with building the second program from scratch */
const rerun = async (first: string, second: string) => {
  const a = runPyCadLive(P + first, 'T');
  const s = await open(a.part!);
  const b = runPyCadLive(P + second, 'T', a.part!.features as Feat[]);
  expect(b.ok).toBe(true);
  const res = await s.edit(b.diff!.ops as unknown as EditOp[], 'script');
  const fresh = await open(b.part!);
  return { res, live: await volume(s), full: await volume(fresh), diff: b.diff! };
};

describe('live Python CAD against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('changing the last size applies as an edit and gives the same part as a full rebuild', async () => {
    const r = await rerun('b = s3d.box("B", 40, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n', 'b = s3d.box("B", 40, 20, 5)\nc = s3d.cylinder("C", 4, 35)\n');
    expect(r.res.ok).toBe(true);
    expect(r.diff.kept).toBeGreaterThan(0);
    expect(r.live).toBeCloseTo(r.full!, 6);
  }, 120000);
  it('adding a shape at the end and removing one both match a full rebuild', async () => {
    const add = await rerun('b = s3d.box("B", 40, 20, 5)\n', 'b = s3d.box("B", 40, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n');
    expect(add.res.ok).toBe(true);
    expect(add.live).toBeCloseTo(add.full!, 6);
    const rm = await rerun('b = s3d.box("B", 40, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n', 'b = s3d.box("B", 40, 20, 5)\n');
    expect(rm.res.ok).toBe(true);
    expect(rm.live).toBeCloseTo(rm.full!, 6);
  }, 120000);
  it('a program of several shapes replaces a one-feature part: many appended features in one batch', async () => {
    const seed = { format: 'ck-part', version: 1, name: 'S', features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'c', x: 10, y: 10 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'c', p2: 'a' }], constraints: [] }] };
    const s = await open(seed);
    const b = runPyCadLive(P + 'plate = s3d.box("Plate", 60, 40, 5)\ntube = s3d.at(s3d.cylinder("Tube", 8, 30), z=5)\ns3d.join(plate, tube)\n', 'T', seed.features as unknown as Feat[]);
    expect(b.ok).toBe(true);
    const res = await s.edit(b.diff!.ops as unknown as EditOp[], 'script');
    expect(res.schemaError ?? res.errors).toBeFalsy();
    expect(res.ok).toBe(true);
    const fresh = await open(b.part!);
    expect(await volume(s)).toBeCloseTo((await volume(fresh))!, 6);
  }, 120000);
  it('a change near the start renumbers what follows and still matches a full rebuild', async () => {
    const r = await rerun('b = s3d.box("B", 40, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n', 'b = s3d.box("B", 50, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n');
    expect(r.res.ok).toBe(true);
    expect(r.live).toBeCloseTo(r.full!, 6);
  }, 120000);
});
