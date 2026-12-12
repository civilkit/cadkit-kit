// the keyword spellings and the new shapes of the Sand3D 1.5 programs, built by the kernel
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
  return { r, errors, f, valid: v.ok && v.issues.length === 0 };
};

describe('wire(path=) and sweep(path=) against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('wire(path=) and sweep(path=) build solids', async () => {
    const w = await build('s3d.wire("w", path=[(0, 0, 0), (30, 0, 0), (30, 30, 0)], d=4)\n');
    expect(w.r.report.skipped).toEqual([]); expect(w.errors).toEqual([]); expect(w.f.volume!).toBeGreaterThan(100);
    const sw = await build('s3d.sweep("s", s3d.rect(w=4, d=4), path=[(0, 0, 0), (30, 0, 0)])\n');
    expect(sw.r.report.skipped).toEqual([]); expect(sw.errors).toEqual([]); expect(sw.f.volume!).toBeCloseTo(30 * 16, 3);
  });
});

describe('shell() of a straight shape open at the bottom or both ends', { skip: !process.env.CK_WASM }, () => {
  it('open="bottom": the box minus an inside that starts at the top wall; open="top bottom": a sleeve', async () => {
    const b = await build('s3d.shell(s3d.box("B", w=40, d=20, h=10), t=2, open="bottom")\n');
    expect(b.r.report.skipped).toEqual([]);
    expect(b.errors).toEqual([]); expect(b.valid).toBe(true);
    expect(b.f.volume).toBeCloseTo(40 * 20 * 10 - 36 * 16 * 8, 4);
    const s = await build('s3d.shell(s3d.cylinder("C", d=30, h=10), t=2, open="top bottom")\n');
    expect(s.r.report.skipped).toEqual([]);
    expect(s.errors).toEqual([]); expect(s.valid).toBe(true);
    expect(s.f.volume).toBeCloseTo(Math.PI * (15 * 15 - 13 * 13) * 10, 3);
  });
  it('the top is still open as before, and a side of a shape that is not a box is refused with a reason', async () => {
    const t = await build('s3d.shell(s3d.box("B", w=40, d=20, h=10), t=2, open="top")\n');
    expect(t.f.volume).toBeCloseTo(40 * 20 * 10 - 36 * 16 * 8, 4);
    const side = importPyCad('import sand3d as s3d\ns3d.shell(s3d.cylinder("C", d=20, h=10), t=2, open="+Y")\n');
    expect(side.report.skipped.join()).toMatch(/shell\(\) was not made \(open="\+y" on a side is made for a box/);
  });
});

describe('a closed 2D spline outline against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a closed spline revolved (a ring) and extruded builds a valid solid', async () => {
    const pre = 'p = s3d.spline([(30, 0), (40, 6), (44, 14), (40, 24), (30, 28), (22, 22), (20, 12), (22, 4)], closed=True)\n';
    const ring = await build(pre + 's3d.revolve("ring", p)\n');
    expect(ring.r.report.skipped).toEqual([]); expect(ring.errors).toEqual([]); expect(ring.valid).toBe(true);
    expect(ring.f.volume!).toBeGreaterThan(10000);
    const slab = await build(pre + 's3d.extrude("slab", p, h=5)\n');
    expect(slab.errors).toEqual([]); expect(slab.valid).toBe(true);
    expect(slab.f.volume!).toBeGreaterThan(500);
  });
});

describe('a joined shape with fillets or chamfers against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a rounded block joined to a base is rounded as a body of its own, then joined', async () => {
    const plain = await build('b = s3d.box("Base", w=40, d=40, h=4)\nblk = s3d.at(s3d.box("Block", w=20, d=20, h=10), z=4)\ns3d.join(b, blk)\n');
    const round = await build('b = s3d.box("Base", w=40, d=40, h=4)\nblk = s3d.at(s3d.box("Block", w=20, d=20, h=10), z=4)\ns3d.fillet(blk, r=2, edges="top")\ns3d.join(b, blk)\n');
    expect(round.r.report.skipped).toEqual([]);
    expect(round.errors).toEqual([]); expect(round.valid).toBe(true);
    // the top rim of the block rounded by 2: it loses (4 - pi) / 4 * 2 * 2 per mm of rim, 4 sides of 20 mm and 4 corners
    const lost = plain.f.volume! - round.f.volume!;
    expect(lost).toBeGreaterThan(50); expect(lost).toBeLessThan(150);
  });
  it('a joined shape with a counterbored hole is refused with a reason (a plain hole is made: verbs.kernel.test.ts)', async () => {
    const r = importPyCad('import sand3d as s3d\nb = s3d.box("Base", w=40, d=40, h=4)\nblk = s3d.at(s3d.box("Block", w=20, d=20, h=10), z=4)\ns3d.hole(blk, d=4, cbore=(8, 2))\ns3d.join(b, blk)\n');
    expect(r.report.skipped.join()).toMatch(/counterbored or countersunk hole in a shape that is joined/);
  });
});
