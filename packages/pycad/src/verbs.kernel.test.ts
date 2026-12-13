// The SimReady verbs against the kernel: body(), stroke(), mirror() of an outline, merge(), and a filleted outline with reflex corners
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
const ok = (b: Awaited<ReturnType<typeof build>>): void => { expect(b.r.report.skipped).toEqual([]); expect(b.errors).toEqual([]); expect(b.valid).toBe(true); };

describe('the SimReady verbs against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('body(): ruled between straight views (the volume of two ruled elliptic lofts), a point where both views close, a step', async () => {
    const hull = await build('s3d.body("hull", plan=[(0, 20), (50, 40), (100, 20)], top=[(0, 10), (100, 30)], bottom=0, n=2)\n');
    ok(hull);
    // each piece: pi L (a1 b1 + a2 b2) / 3 + pi L (a1 b2 + a2 b1) / 6, half-axes straight along it
    const piece = (L: number, a1: number, b1: number, a2: number, b2: number): number => Math.PI * L * ((a1 * b1 + a2 * b2) / 3 + (a1 * b2 + a2 * b1) / 6);
    expect(hull.vol).toBeCloseTo(piece(50, 10, 5, 20, 10) + piece(50, 20, 10, 10, 15), 3);
    const nose = await build('s3d.body("nose", plan=[(0, 0), (40, 30)], top=[(0, 0), (40, 15)], bottom=[(0, 0), (40, -15)])\n');
    ok(nose); expect(nose.vol).toBeCloseTo((Math.PI * 15 * 15 * 40) / 3, 3);
    const step = await build('s3d.body("b", plan=[(0, 20), (30, 20), (30, 40), (60, 40)], top=10, bottom=-10, n=20)\n');
    ok(step); expect(step.vol).toBeCloseTo(20 * 20 * 30 + 40 * 20 * 30, 3);
  });
  it('stroke(): mitred points (exact), an arc (half a ring, within 0.1 percent)', async () => {
    const strap = await build('s3d.extrude("strap", s3d.stroke([(0, 0), (40, 0), (40, 30)], t=4), h=2)\n');
    ok(strap); expect(strap.vol).toBeCloseTo(4 * 70 * 2, 6);
    const guard = await build('s3d.extrude("guard", s3d.stroke(s3d.arc(center=(0, 0), r=50, start=180, end=0), t=6), h=10)\n');
    ok(guard); expect(Math.abs(guard.vol / ((Math.PI / 2) * (53 * 53 - 47 * 47) * 10) - 1)).toBeLessThan(1e-3);
  });
  it('mirror(): half an outline with fillets (reflex corners too) and its image is twice the half; a quarter mirrored twice is a ring', async () => {
    const half = await build('s3d.extrude("p", s3d.poly([(0,-287),(48,-250),(62,60),(213,155),(185,210),(0,158)], fillet=20), h=5)\n');
    ok(half);
    const whole = await build('s3d.extrude("p", s3d.mirror(s3d.poly([(0,-287),(48,-250),(62,60),(213,155),(185,210),(0,158)], fillet=20)), h=5)\n');
    ok(whole); expect(whole.vol).toBeCloseTo(2 * half.vol, 3);
    const ring = await build('s3d.extrude("r", s3d.mirror(s3d.mirror(s3d.poly([(10,0),(20,0),s3d.arc(center=(0,0), r=20, start=0, end=90),(0,10),s3d.arc(center=(0,0),r=10,start=90,end=0)]), flip="x"), flip="y"), h=5)\n');
    ok(ring); expect(ring.vol).toBeCloseTo(Math.PI * (400 - 100) * 5, 3);
  });
  it('merge(): one solid, overlaps counted once', async () => {
    const m = await build('a = s3d.box("a", 10, 10, 10)\nb = s3d.at(s3d.box("b", 10, 10, 10), x=5)\ns3d.merge(a, b)\n');
    ok(m); expect(m.vol).toBeCloseTo(1500, 6);
  });
  it('a cut by a ring made as a box minus a box takes away the ring only (a groove), not the whole slab', async () => {
    const m = await build('core = s3d.box("core", 100, 100, 50)\nouter = s3d.box("outer", 102, 102, 2)\ninner = s3d.at(s3d.box("inner", 98, 98, 6), z=-2)\ncore = s3d.cut(core, s3d.at(s3d.cut(outer, inner), z=20))\n');
    ok(m); expect(m.vol).toBeCloseTo(100 * 100 * 50 - (100 * 100 - 98 * 98) * 2, 4);
  });
  it('a hole or pocket in a shape joined into another cuts that shape only: the base under it keeps its material', async () => {
    const pre = 'b = s3d.box("Base", w=40, d=40, h=4)\nblk = s3d.at(s3d.box("Block", w=20, d=20, h=10), z=4)\n';
    const hole = await build(pre + 's3d.hole(blk, d=4)\ns3d.join(b, blk)\n');
    ok(hole); expect(hole.vol).toBeCloseTo(40 * 40 * 4 + 20 * 20 * 10 - Math.PI * 4 * 10, 4);
    const pocket = await build(pre + 's3d.pocket(blk, s3d.rect(4, 4))\ns3d.join(b, blk)\n');
    ok(pocket); expect(pocket.vol).toBeCloseTo(40 * 40 * 4 + 20 * 20 * 10 - 16 * 10, 4);
    // two holed blocks that overlap: each one's holes are filled where the other block is (x = 5 and x = 7), the other two stay
    const two = await build(pre + 's3d.hole(blk, d=2, on=s3d.grid(nx=2, px=10))\nblk2 = s3d.at(s3d.copy(blk), x=12)\ns3d.join(b, blk, blk2)\n');
    ok(two); expect(two.vol).toBeCloseTo(40 * 40 * 4 + 32 * 20 * 10 - 2 * Math.PI * 10, 4);
  });
  it('shell(): closed (a void), a box open on its sides (directions read in the frame the box sits in), a sweep open at both ends, a loft at its end', async () => {
    const closed = await build('s3d.shell(s3d.box("B", 40, 20, 10), t=2)\n');
    ok(closed); expect(closed.vol).toBeCloseTo(8000 - 36 * 16 * 6, 6);
    const side = await build('s3d.shell(s3d.box("B", 40, 20, 10), t=2, open="+X")\n');
    ok(side); expect(side.vol).toBeCloseTo(8000 - 38 * 16 * 6, 6);
    const turned = await build('s3d.shell(s3d.at(s3d.box("B", 40, 20, 10), rz=90), t=2, open="+X")\n');
    ok(turned); expect(turned.vol).toBeCloseTo(8000 - 36 * 18 * 6, 6);
    const hose = await build('s3d.shell(s3d.sweep("h", s3d.circle(d=10), path=[(0, 0, 0), (0, 0, 30)]), t=1, open="start end")\n');
    ok(hose); expect(hose.vol).toBeCloseTo(Math.PI * (25 - 16) * 30, 4);
    const loft = await build('s3d.shell(s3d.loft("L", s3d.station(0, 40, 20), s3d.station(30, 30, 15)), t=2, open="end")\n');
    ok(loft); expect(loft.r.report.built.join()).toMatch(/open at the top/);
    const ball = await build('s3d.shell(s3d.sphere("s", d=20), t=2)\n');
    ok(ball); expect(ball.vol).toBeCloseTo((4 / 3) * Math.PI * (1000 - 512), 3);
  });
  it('scale() of a turned shape: the same both ways across its axis, its outline scaled (a flattened torus, a wider cone); a dome stretched across is built approximately and says so', async () => {
    const torus = await build('s3d.scale(s3d.torus("t", d=60, d_wire=10), s=(1, 1, 0.5))\n');
    ok(torus); expect(torus.vol).toBeCloseTo(Math.PI * Math.PI * 30 * 25, 3);
    expect(torus.r.report.notes.join()).not.toMatch(/approximate/);
    const cone = await build('s3d.scale(s3d.cone("c", d=20, h=30), s=(2, 2, 1))\n');
    ok(cone); expect(cone.vol).toBeCloseTo((Math.PI * 400 * 30) / 3, 3);
    // the dome (a spherical cap, base radius 20, height 10) stretched 1.5 across its axis: the exact solid is a cap of an ellipsoid of revolution,
    // its volume the cap's times 1.5^2; the importer draws the stretched arc as a spline through points of it
    const cap = (Math.PI * 10 * (3 * 400 + 100)) / 6;
    const wide = await build('s3d.scale(s3d.dome("d", d=40, h=10), s=(1.5, 1.5, 1))\n');
    ok(wide); expect(Math.abs(wide.vol / (cap * 2.25) - 1)).toBeLessThan(0.005);
    expect(wide.r.report.notes.join()).toMatch(/arcs are drawn as a smooth outline through up to \d+ points each \(approximate\)/);
    // stretched one way only: no longer a turned shape; built with 20 flat sides around the axis and the arc through 5 points (4 equal steps of
    // its angle, centre 15 below the base, radius 25), so a stack of 20-sided frustums: (n/2) sin(2 pi/n) h/3 (r1^2 + r1 r2 + r2^2) each, times 1.5
    const oval = await build('s3d.scale(s3d.dome("d", d=40, h=10), s=(1.5, 1, 1))\n');
    const a0 = Math.atan2(15, 20), arc = [0, 1, 2, 3, 4].map((j) => { const t = a0 + ((Math.PI / 2 - a0) * j) / 4; return [25 * Math.cos(t), -15 + 25 * Math.sin(t)]; });
    const facets = arc.slice(1).reduce((v, [r2, z2], i) => { const [r1, z1] = arc[i]; return v + 10 * Math.sin(Math.PI / 10) * ((z2 - z1) / 3) * (r1 * r1 + r1 * r2 + r2 * r2); }, 0) * 1.5;
    ok(oval); expect(oval.vol).toBeCloseTo(facets, 2); expect(oval.vol).toBeLessThan(cap * 1.5);
    expect(oval.r.report.notes.join()).toMatch(/drawn with \d+ flat sides around the axis, its outline through \d+ points \(approximate\)/);
  });
});
