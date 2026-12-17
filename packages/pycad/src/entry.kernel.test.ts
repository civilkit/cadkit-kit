// Holes that start where the axis enters the part, and a shape with cuts of its own joined into another, against the kernel (volumes are exact)
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { importPyCad } from './index';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const build = async (src: string) => {
  const r = importPyCad('import sand3d as s3d\n' + src);
  const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
  const errors = (await s.regenReport()).errors, f = await s.facts(), v = await s.validate();
  return { r, errors, vol: f.volume!, valid: v.ok && v.issues.length === 0 };
};

describe('hole entry and joined shapes with cuts of their own, against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a blind hole on the floor of a cavity cuts there (it did nothing when started at the top of the body)', async () => {
    const b = await build(`b = s3d.extrude("b", s3d.rect(w=40, d=40), h=20)
c = s3d.at(s3d.extrude("c", s3d.rect(w=20, d=20), h=20), z=8)
b = s3d.cut(b, c)
b = s3d.hole(b, d=4, depth=5, on=s3d.Frame(origin=(0, 0, 8)))
`);
    expect(b.errors).toEqual([]); expect(b.valid).toBe(true);
    expect(b.vol).toBeCloseTo(40 * 40 * 20 - 20 * 20 * 12 - Math.PI * 4 * 5, 3);
  });
  it('a counterbored hole on a frame at a relief face is measured from that face', async () => {
    const b = await build(`b = s3d.extrude("b", s3d.rect(w=60, d=60), h=20)
w = s3d.at(s3d.extrude("w", s3d.rect(w=30, d=80), h=30), x=30, z=-5)
b = s3d.cut(b, w)
b = s3d.hole(b, d=6, cbore=(12, 3), on=s3d.Frame(origin=(15, 0, 10), normal=(1, 0, 0)))
`);
    expect(b.errors).toEqual([]); expect(b.valid).toBe(true);
    // the block (60 x 60 x 20) loses the 15 wide strip to x = 30, then a 6 wide hole from the face at x = 15 through to x = -30, and a 12 wide counterbore 3 deep
    const body = 45 * 60 * 20, hole = Math.PI * 9 * 45, bore = Math.PI * (36 - 9) * 3;
    expect(b.vol).toBeCloseTo(body - hole - bore, 2);
  });
  it('a rim cut hollow and then joined to a plate leaves the plate whole', async () => {
    const b = await build(`plate = s3d.extrude("panel", s3d.rect(w=40, d=60), h=2)
edge = s3d.extrude("rim", s3d.rect(w=44, d=64), h=1)
inner = s3d.extrude("rim_void", s3d.rect(w=40, d=60), h=3)
edge = s3d.cut(edge, s3d.at(inner, z=-1))
plate = s3d.join(plate, edge)
`);
    expect(b.errors).toEqual([]); expect(b.valid).toBe(true);
    expect(b.vol).toBeCloseTo(40 * 60 * 2 + (44 * 64 - 40 * 60) * 1, 3);
  });
});
