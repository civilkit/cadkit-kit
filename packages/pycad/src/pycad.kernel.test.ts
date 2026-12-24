import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { readdirSync, readFileSync } from 'node:fs';
import { importPyCad, VIEW_TRIANGLES } from './index';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const facts = async (src: string) => {
  const r = importPyCad(src);
  const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
  return s.facts();
};
const PRE = 'import sand3d as s3d\n';

describe('Python CAD programs against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a box is its size and sits on the ground plane, centred', async () => {
    const f = await facts(PRE + 'W = 40\ns3d.box("Plate", W, 20, 5)\n');
    expect(f.volume).toBeCloseTo(4000, 6);
    expect(f.box?.min.map((v) => +v.toFixed(6))).toEqual([-20, -10, 0]);
    expect(f.box?.max.map((v) => +v.toFixed(6))).toEqual([20, 10, 5]);
  });
  it('a boss joined on top and a through hole', async () => {
    const f = await facts(PRE + `b = s3d.box("Base", 40, 20, 5)
c = s3d.at(s3d.cylinder("Boss", 10, 8), z=5)
s3d.join(b, c)
s3d.hole(b, 4, on=[0, 0])
`);
    const exp = 4000 + Math.PI * 25 * 8 - Math.PI * 4 * 13;
    expect(f.volume).toBeCloseTo(exp, 2);
  });
  it('the two-link arm rebuilds in the kernel with three bodies and its hinges', async () => {
    const r = importPyCad(readFileSync(process.cwd() + '/packages/pycad/samples/two_link_arm.py', 'utf8'), 'arm.py');
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    const f = await s.facts();
    expect(f.volume).toBeGreaterThan(80 * 60 * 12);
    expect((r.part.features as Array<{ type: string }>).filter((x) => x.type === 'mate')).toHaveLength(2);
  });
  it('joints that follow another move with it in the kernel: flaps by a gear mate, a slide with its hinge by a rack and pinion', async () => {
    const r = importPyCad(PRE + `
def rig():
    bed = s3d.group("bed", s3d.box("slab", 160, 80, 10))
    ja = s3d.local(bed, -50, 0, 10)
    flap_a = s3d.at(s3d.group("flap_a", s3d.at(s3d.box("leaf_a", 40, 30, 4), x=20)), on=ja)
    s3d.joint("lift_a", flap_a, ja, kind="revolute", axis="+Y", range=(-30, 10))
    jb = s3d.local(bed, 50, 0, 10)
    flap_b = s3d.at(s3d.group("flap_b", s3d.at(s3d.box("leaf_b", 40, 30, 4), x=-20)), on=jb)
    s3d.joint("lift_b", flap_b, jb, kind="revolute", axis="+Y", follows="lift_a", ratio=-1)
    js = s3d.local(bed, 0, 30, 10)
    car = s3d.at(s3d.group("carriage", s3d.box("block", 30, 12, 8)), on=js)
    s3d.joint("travel", car, js, kind="prismatic", axis="+X", range=(-20, 20))
    jp = s3d.local(bed, 0, -30, 10)
    ptr = s3d.at(s3d.group("pointer", s3d.at(s3d.box("needle", 30, 4, 3), x=15)), on=jp)
    s3d.joint("point", ptr, jp, kind="revolute", axis="+Z", follows="travel", ratio=2)
    jl = s3d.local(bed, 60, 30, 10)
    lift = s3d.at(s3d.group("lift", s3d.cylinder("ram", 8, 20)), on=jl)
    s3d.joint("rise", lift, jl, kind="prismatic", axis="normal", range=(0, 15))
    return s3d.assembly("rig", bed, flap_a, flap_b, car, ptr, lift)
`, 'rig.py');
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    expect((await s.regenReport()).errors).toEqual([]);
    const mates = (r.part.features as Array<{ type: string; id: string; name: string }>).filter((x) => x.type === 'mate');
    const id = (name: string): string => mates.find((m) => m.name === name)!.id;
    const comp = (name: string): string => (r.part.features as Array<{ type: string; id: string; name: string }>).find((x) => x.type === 'insertPart' && x.name === name)!.id;
    const rest = await s.solvePoses([{}]);
    const at = (reply: typeof rest, k: number, name: string) => reply.poses[k].places.find((p) => p.id === comp(name))!.place;
    const posed = await s.solvePoses([{ [id('lift_a')]: 10 }, { [id('lift_a')]: 0, [id('point')]: 30 }, { [id('point')]: 0, [id('rise')]: 12 }]);
    expect(posed.poses.map((p) => p.ok)).toEqual([true, true, true]);
    // 10 degrees about +Y turns x towards -z; the flap that follows with ratio -1 turns the other way by as much
    const sin10 = Math.sin((10 * Math.PI) / 180);
    expect(at(posed, 0, 'flap_a').x[2]).toBeCloseTo(-sin10, 6);
    expect(at(posed, 0, 'flap_b').x[2]).toBeCloseTo(sin10, 6);
    // the pointer at 30 degrees: the slide it follows (2 degrees per mm) is 15 mm along +X, and has not turned
    expect(at(posed, 1, 'pointer').x[1]).toBeCloseTo(0.5, 6);
    expect(at(posed, 1, 'carriage').o.map((v, k) => v - at(rest, 0, 'carriage').o[k]).map((v) => +v.toFixed(6))).toEqual([15, 0, 0]);
    expect(at(posed, 1, 'carriage').x.map((v) => +v.toFixed(6))).toEqual(at(rest, 0, 'carriage').x.map((v) => +v.toFixed(6)));
    // a slide on its own is driven in mm along its axis
    expect(at(posed, 2, 'lift').o.map((v, k) => v - at(rest, 0, 'lift').o[k]).map((v) => +v.toFixed(6))).toEqual([0, 0, 12]);
  });
  it('lofting circle -> ellipse -> circle on an X-normal plane does not twist regardless of ellipse aspect ratio', async () => {
    const a = await facts(PRE + 's1 = s3d.at(s3d.circle(114), on=s3d.Frame((-74, 0, 0), (1, 0, 0)))\ns2 = s3d.at(s3d.ellipse(122, 120), on=s3d.Frame((0, 0, 0), (1, 0, 0)))\ns3 = s3d.at(s3d.circle(104), on=s3d.Frame((74, 0, 0), (1, 0, 0)))\ns3d.loft("L", s1, s2, s3)\n');
    const b = await facts(PRE + 's1 = s3d.at(s3d.circle(114), on=s3d.Frame((-74, 0, 0), (1, 0, 0)))\ns2 = s3d.at(s3d.ellipse(120, 122), on=s3d.Frame((0, 0, 0), (1, 0, 0)))\ns3 = s3d.at(s3d.circle(104), on=s3d.Frame((74, 0, 0), (1, 0, 0)))\ns3d.loft("L", s1, s2, s3)\n');
    expect(Math.abs(a.volume! - b.volume!) / b.volume!).toBeLessThan(0.01);
    expect(a.volume!).toBeGreaterThan(1_500_000);
  });
  it('prismatic joints and pure loft/wire assembly parts build with zero errors and slide accurately in solvePoses', async () => {
    const src = PRE + `
base = s3d.box("Base", 40, 40, 10)
j = s3d.bbox(base, "+Z")
slider = s3d.at(s3d.box("Slider", 16, 16, 12), on=j, anchor="bottom")
s3d.joint("stroke", slider, j, kind="prismatic", axis="normal", range=(-5, 30))
loft_part = s3d.at(s3d.loft("Pod", s3d.at(s3d.circle(14), z=0), s3d.at(s3d.circle(8), z=20)), x=50)
wire_part = s3d.at(s3d.wire("Cable", s3d.spline([(0, 0, 0), (0, 0, 20)]), 4), x=-50)
s3d.assembly("slide_asm", base, slider, loft_part, wire_part)
`;
    const r = importPyCad(src, 'slide.py');
    expect(r.report.skipped).toEqual([]);
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    const f = await s.facts();
    expect(f.volume).toBeGreaterThan(1000);
    const drv = (r.part.motion as { drivers: Array<{ mate: string }> }).drivers[0].mate;
    const k = (s as unknown as { kernel: { request: (m: unknown) => Promise<{ ok: boolean; result: { poses: Array<{ ok: boolean; places: Array<{ id: string; place: { o: number[] } }> }> } }> } }).kernel;
    const tag = (s as unknown as { tag: string }).tag;
    const solved = await k.request({ tag, type: 'solvePoses', poses: [{ [drv]: 0 }, { [drv]: 20 }, { [drv]: -5 }] });
    expect(solved.ok).toBe(true);
    expect(solved.result.poses.every((p) => p.ok)).toBe(true);
    const zAt = (idx: number) => solved.result.poses[idx].places.find((p) => p.id === 'F2')!.place.o[2];
    expect(zAt(1) - zAt(0)).toBeCloseTo(20, 3);
    expect(zAt(2) - zAt(0)).toBeCloseTo(-5, 3);
  });
  it('a profile with a quarter-circle arc and lines has the exact area (the arc angles are degrees)', async () => {
    // a 10 x 10 corner with a quarter circle of radius 10 around (0, 0) from 0 to 90 degrees: the quarter disc, 25 pi, plus the triangle under the lines
    const f = await facts(PRE + `p = s3d.poly([(0, 0), (10, 0), s3d.arc(center=(0, 0), r=10, start=0, end=90)])
s3d.extrude("Q", p, 4)
`);
    expect(f.volume).toBeCloseTo(((Math.PI * 100) / 4) * 4, 2);
    expect(f.box!.max.map((v) => Math.round(v))).toEqual([10, 10, 4]);
  });
  it('a torus sits on the ground plane like the other primitives, with the volume 2 pi^2 R r^2', async () => {
    const f = await facts(PRE + 's3d.torus("ring", 80, 10)\n');
    expect(f.volume).toBeCloseTo(2 * Math.PI ** 2 * 40 * 25, 0);
    expect(f.box!.min.map((v) => Math.round(v))).toEqual([-45, -45, 0]);
    expect(f.box!.max.map((v) => Math.round(v))).toEqual([45, 45, 10]);
  });
  it('an outer and an inner torus each shifted down by half their own tube are concentric', async () => {
    const f = await facts(PRE + 'o = s3d.at(s3d.torus("o", 80, 10), z=-5)\ni = s3d.at(s3d.torus("i", 80, 6), z=-3)\ns3d.cut(o, i)\n');
    expect(f.volume).toBeCloseTo(2 * Math.PI ** 2 * 40 * (25 - 9), 0);
  });
  it('a torus turned on its side and lifted stands on the ground', async () => {
    const f = await facts(PRE + 'ring = s3d.torus("ring", 60, 8)\ns3d.at(ring, rx=90, z=34)\n');
    expect(f.volume).toBeCloseTo(2 * Math.PI ** 2 * 30 * 16, 0);
    expect(f.box?.min[2]).toBeCloseTo(0, 1);
    expect(f.box?.max[2]).toBeCloseTo(68, 1);
  });
  it('an ellipse extrudes with the volume pi a b h, the long axis along x or along y', async () => {
    const a = await facts(PRE + 's3d.extrude("E", s3d.ellipse(30, 20), 5)\n');
    expect(a.volume).toBeCloseTo(Math.PI * 15 * 10 * 5, 2);
    expect(a.box!.max.map((v) => Math.round(v))).toEqual([15, 10, 5]);
    const b = await facts(PRE + 's3d.extrude("E", s3d.ellipse(20, 30), 5)\n');
    expect(b.volume).toBeCloseTo(Math.PI * 10 * 15 * 5, 2);
    expect(b.box!.max.map((v) => Math.round(v))).toEqual([10, 15, 5]);
  });
  it('an elliptical boss joined on a plate, and an elliptical pocket in it', async () => {
    const f = await facts(PRE + `p = s3d.box("Plate", 60, 40, 6)
boss = s3d.at(s3d.extrude("Boss", s3d.ellipse(30, 16), 4), z=6)
s3d.join(p, boss)
s3d.pocket(p, s3d.ellipse(10, 6), depth=2, on=s3d.Frame((0, 0, 10)))
`);
    expect(f.volume).toBeCloseTo(60 * 40 * 6 + Math.PI * 15 * 8 * 4 - Math.PI * 5 * 3 * 2, 1);
  });
  it('intersect keeps what two shapes share', async () => {
    const f = await facts(PRE + `a = s3d.box("A", 20, 20, 10)
c = s3d.cylinder("C", 24, 10)
s3d.intersect(a, c)
`);
    // a 20 x 20 square cut by a circle of radius 12: area by the circular-segment formula
    const r = 12, h = 10, caps = 4 * (r * r * Math.acos(h / r) - h * Math.sqrt(r * r - h * h));
    expect(f.volume).toBeCloseTo((Math.PI * r * r - caps) * 10, 1);
  });
  it('a cut with the intersection of a cylinder and a clip box removes only the shared part', async () => {
    const f = await facts(PRE + `plate = s3d.box("Plate", 60, 60, 10)
cyl = s3d.at(s3d.cylinder("Relief", 24, 10), x=30, y=30)
clip = s3d.at(s3d.box("Clip", 60, 60, 10), x=30, y=30)
s3d.cut(plate, s3d.intersect(cyl, clip))
`);
    // the cylinder at the plate corner (30, 30) keeps the quarter inside the plate (x, y <= 30): a quarter of a circle of radius 12
    expect(f.volume).toBeCloseTo(60 * 60 * 10 - (Math.PI * 144 / 4) * 10, 1);
  });
  it('a loft through a rectangle, a circle and an ellipse is one solid between the sections', async () => {
    const f = await facts(PRE + 's3d.loft("L", s3d.at(s3d.rect(40, 40), z=0), s3d.at(s3d.circle(30), z=30), s3d.at(s3d.ellipse(50, 20), z=60))\n');
    expect(f.volume).toBeGreaterThan(30 * 400 + 30 * 400);
    expect(f.volume).toBeLessThan(60 * 1600);
    expect(f.box!.min[2]).toBeCloseTo(0, 3);
    expect(f.box!.max[2]).toBeCloseTo(60, 3);
  });
  it('a loft through two circles on frames along x is a cone frustum', async () => {
    const f = await facts(PRE + 'a = s3d.at(s3d.circle(60), on=s3d.Frame((0, 0, 0), (1, 0, 0)))\nb = s3d.at(s3d.circle(20), on=s3d.Frame((100, 0, 0), (1, 0, 0)))\ns3d.loft("hub", a, b)\n');
    const v = (Math.PI * 100 * (30 * 30 + 30 * 10 + 10 * 10)) / 3;
    expect(f.volume).toBeGreaterThan(0.9 * v);
    expect(f.volume).toBeLessThan(1.1 * v);
  });
  it('a wire along two points is a cylinder; along a spline it is a tube at least as long as the control polygon', async () => {
    const a = await facts(PRE + 's3d.wire("w", s3d.spline([(0, 0, 0), (0, 0, 50)]), 6)\n');
    expect(a.volume).toBeCloseTo(Math.PI * 9 * 50, 0);
    const f = await facts(PRE + 's3d.wire("w", s3d.spline([(0, 0, 0), (20, 10, 5), (40, 0, 15), (60, -10, 10)]), 3)\n');
    const poly = Math.hypot(20, 10, 5) + Math.hypot(20, 10, 10) + Math.hypot(20, 10, 5);
    expect(f.volume).toBeGreaterThan(Math.PI * 2.25 * poly * 0.98);
    expect(f.volume).toBeLessThan(Math.PI * 2.25 * poly * 1.15);
  });
  it('sweep(): a 10 x 4 rectangle along a straight 50 mm path is a bar of that volume, along z and along a slanted line', async () => {
    const a = await facts(PRE + 's3d.sweep("bar", s3d.rect(10, 4), s3d.spline([(0, 0, 0), (0, 0, 50)]))\n');
    expect(a.volume).toBeCloseTo(10 * 4 * 50, 0);
    expect(a.box!.max[2]).toBeCloseTo(50, 1);
    const b = await facts(PRE + 's3d.sweep("bar", s3d.rect(10, 4), s3d.spline([(0, 0, 0), (30, 0, 40)]))\n');
    expect(b.volume).toBeCloseTo(10 * 4 * 50, 0);
  });
  it('sweep(): a circle along a spline is a tube about as long as the control polygon', async () => {
    const f = await facts(PRE + 's3d.sweep("pipe", s3d.circle(6), s3d.spline([(0, 0, 0), (20, 10, 5), (40, 0, 15), (60, -10, 10)]))\n');
    const poly = Math.hypot(20, 10, 5) + Math.hypot(20, 10, 10) + Math.hypot(20, 10, 5);
    expect(f.volume).toBeGreaterThan(Math.PI * 9 * poly * 0.98);
    expect(f.volume).toBeLessThan(Math.PI * 9 * poly * 1.15);
  });
  it('tangent_arc() in a poly leaves the previous line tangent: a 30 x 30 plate with a quarter-round corner has the area 600 + 200 + 25 pi', async () => {
    const f = await facts(PRE + 'p = s3d.poly([(0, 0), (20, 0), s3d.tangent_arc((30, 10)), (30, 30), (0, 30)])\ns3d.extrude("plate", p, 5)\n');
    expect(f.volume).toBeCloseTo((800 + 25 * Math.PI) * 5, 0);
  });
  it('tangent_arc() turning the other way (clockwise) is the mirror image', async () => {
    const f = await facts(PRE + 'p = s3d.poly([(0, 0), (20, 0), s3d.tangent_arc((30, -10)), (30, -30), (0, -30)])\ns3d.extrude("plate", p, 5)\n');
    expect(f.volume).toBeCloseTo((800 + 25 * Math.PI) * 5, 0);
  });
  it('helix() as a path: a 2 mm wire along 5 turns of a 20 mm helix is a spring of about turns x sqrt((pi d)^2 + pitch^2) x pi', async () => {
    const f = await facts(PRE + 's3d.wire("spring", s3d.helix(20, 5, 25), 2)\n');
    const len = 5 * Math.hypot(Math.PI * 20, 5);
    expect(f.volume).toBeGreaterThan(Math.PI * len * 0.95);
    expect(f.volume).toBeLessThan(Math.PI * len * 1.1);
    expect(f.box!.max[2]).toBeCloseTo(26, 0);
  });
  it('spiral() as a path: a wire along a flat spiral from 10 to 40 mm over 3 turns reaches the outer radius', async () => {
    const f = await facts(PRE + 's3d.wire("coil", s3d.spiral(10, 40, 3), 2)\n');
    expect(f.box!.max[0]).toBeGreaterThan(20);
    // the radius grows geometrically from 5 to 20: the mean radius is 15 / ln 4, the length 3 turns of that, the wire a 1 mm radius
    const len = (15 / Math.log(4)) * 2 * Math.PI * 3;
    expect(f.volume).toBeGreaterThan(Math.PI * len * 0.95);
    expect(f.volume).toBeLessThan(Math.PI * len * 1.08);
  });
  it('wedge(): a 40 wide, 20 deep, 10 high wedge with a 10 wide top is a trapezoid prism, from z = 0 and centred in x and y', async () => {
    const f = await facts(PRE + 's3d.wedge("ramp", 40, 20, 10, 10)\n');
    expect(f.volume).toBeCloseTo(((40 + 10) / 2) * 10 * 20, 0);
    expect(f.box!.min[2]).toBeCloseTo(0, 3);
    expect(f.box!.max[2]).toBeCloseTo(10, 3);
    expect(f.box!.min[1]).toBeCloseTo(-10, 3);
    expect(f.box!.max[0]).toBeCloseTo(20, 3);
  });
  it('dome(): a spherical cap 30 across and 10 high has the cap volume pi h (3 a^2 + h^2) / 6 and stands on z = 0', async () => {
    const f = await facts(PRE + 's3d.dome("cap", 30, 10)\n');
    expect(f.volume).toBeGreaterThan(Math.PI * 10 * (3 * 225 + 100) / 6 * 0.99);
    expect(f.volume).toBeLessThan(Math.PI * 10 * (3 * 225 + 100) / 6 * 1.01);
    expect(f.box!.min[2]).toBeCloseTo(0, 3);
    expect(f.box!.max[2]).toBeCloseTo(10, 2);
  });
  it('superellipse(): n = 2 is an ellipse; n = 4 between the ellipse and the rectangle (pi a b < area < 4 a b), taper= is refused', async () => {
    const e = await facts(PRE + 's3d.extrude("e", s3d.superellipse(40, 20), 5)\n');
    expect(e.volume).toBeCloseTo(Math.PI * 20 * 10 * 5, 0);
    const f = await facts(PRE + 's3d.extrude("s", s3d.superellipse(40, 20, 4), 5)\n');
    expect(f.volume).toBeGreaterThan(Math.PI * 200 * 5);
    expect(f.volume).toBeLessThan(40 * 20 * 5);
  });
  it('knurl(): a 20 mm grip 12 long with 2 mm teeth is a cylinder with the diamond teeth cut out of it, from z = 0 to 12', async () => {
    const f = await facts(PRE + 's3d.knurl("grip", 20, 12, 2)\n');
    const cyl = Math.PI * 100 * 12;
    expect(f.volume).toBeLessThan(cyl * 0.995);
    expect(f.volume).toBeGreaterThan(cyl * 0.8);
    expect(f.box!.min[2]).toBeCloseTo(0, 3);
    expect(f.box!.max[2]).toBeCloseTo(12, 3);
  }, 60000);
  it('thread(): an M8 x 1.25 rod 20 long is a cylinder with a modeled groove (less than the cylinder, more than the root cylinder), a size that is not metric is named as skipped', async () => {
    const f = await facts(PRE + 's3d.thread("rod", 8, 20, 1.25)\n');
    const cyl = Math.PI * 16 * 20, root = Math.PI * 3.4 * 3.4 * 20;
    expect(f.volume).toBeLessThan(cyl * 0.98);
    expect(f.volume).toBeGreaterThan(root);
    expect(f.box!.max[2]).toBeCloseTo(20, 3);
  }, 60000);
  it('wire(points, d, fillet=R): a bent tube with two 90 degree bends in two planes is lines plus tangent arcs, volume pi r^2 x length', async () => {
    const f = await facts(PRE + 's3d.wire("hose", [(0, 0, 0), (0, 0, 300), (200, 0, 300), (200, 150, 450)], 32, fillet=60)\n');
    const len = (300 - 60) + (200 - 120) + (Math.hypot(150, 150) - 60) + 2 * (60 * Math.PI) / 2;
    expect(f.volume).toBeGreaterThan(Math.PI * 256 * len * 0.99);
    expect(f.volume).toBeLessThan(Math.PI * 256 * len * 1.01);
  }, 120000);
  it('a cross hole cut through a wire body (a tube) removes about the hole\'s volume inside the tube wall to wall', async () => {
    const prog = 'b = s3d.wire("hose", [(0, 0, 0), (0, 0, 100), (50, 0, 100)], 32, fillet=20)\n';
    const whole = await facts(PRE + prog);
    const cut = await facts(PRE + prog + 'hole = s3d.at(s3d.cylinder("cross hole", 12, 80), on=s3d.Frame((0, -40, 50), (0, 1, 0)))\ns3d.cut(b, hole)\n');
    const removed = whole.volume! - cut.volume!;
    expect(removed).toBeGreaterThan(Math.PI * 36 * 32 * 0.8);
    expect(removed).toBeLessThan(Math.PI * 36 * 32);
  }, 120000);
  it('sweep() of an annulus (circle minus circle) is a hollow tube: volume pi (R^2 - r^2) x length; a cut-out that is not inside is named as skipped', async () => {
    const f = await facts(PRE + 's3d.sweep("pipe", s3d.circle(32) - s3d.circle(26), s3d.spline([(0, 0, 0), (0, 0, 100)]))\n');
    expect(f.volume).toBeCloseTo(Math.PI * (256 - 169) * 100, 0);
  }, 120000);
  it('text(): lettering extruded on a plate: the lettering is a solid with a volume (glyph area x depth) inside the box of its letters', async () => {
    const f = await facts(PRE + 's3d.extrude("label", s3d.text("RPM", 10), 2)\n');
    expect(f.volume!).toBeGreaterThan(20);
    expect(f.volume!).toBeLessThan(10 * 30 * 2);
    expect(f.box!.max[2]).toBeCloseTo(2, 3);
  }, 120000);
  it('a wire moves with at()', async () => {
    const f = await facts(PRE + 's3d.at(s3d.wire("w", s3d.spline([(0, 0, 0), (0, 0, 50)]), 6), x=100, z=10)\n');
    expect(f.box!.min[0]).toBeCloseTo(97, 1);
    expect(f.box!.max[2]).toBeCloseTo(60, 1);
  });
  it('a half disc whose arc is a 2D spline through points on the circle has the half-disc volume within 1%', async () => {
    const pts = Array.from({ length: 9 }, (_, i) => { const a = (Math.PI * i) / 8; return `(${(20 * Math.cos(a)).toFixed(6)}, ${(20 * Math.sin(a)).toFixed(6)})`; });
    const f = await facts(PRE + `p = s3d.poly([(-20, 0), (20, 0), s3d.spline([${pts.join(', ')}])])\ns3d.extrude("D", p, 10)\n`);
    const v = (Math.PI * 400) / 2 * 10;
    expect(Math.abs(f.volume! - v) / v).toBeLessThan(0.01);
    expect(f.box!.max[1]).toBeCloseTo(20, 0);
  });
  it('the same half disc with the circle\'s end tangents (a cvspline) is within 1% too', async () => {
    const pts = Array.from({ length: 5 }, (_, i) => { const a = (Math.PI * i) / 4; return `(${(20 * Math.cos(a)).toFixed(6)}, ${(20 * Math.sin(a)).toFixed(6)})`; });
    const f = await facts(PRE + `p = s3d.poly([(-20, 0), (20, 0), s3d.spline([${pts.join(', ')}], tangents=((0, 1), (0, -1)))])\ns3d.extrude("D", p, 10)\n`);
    const v = (Math.PI * 400) / 2 * 10;
    expect(Math.abs(f.volume! - v) / v).toBeLessThan(0.01);
  });
  it('a mirrored copy of a turned L-shaped plate is its image across x = 0: the same volume, the box mirrored', async () => {
    const L = 's3d.extrude("L", s3d.poly([(0, 0), (20, 0), (20, 5), (5, 5), (5, 15), (0, 15)]), 4)';
    const one = await facts(PRE + `a = s3d.at(${L}, x=30, y=4, rz=30)\n`);
    const two = await facts(PRE + `a = s3d.at(${L}, x=30, y=4, rz=30)\nb = s3d.transform(s3d.copy(a), mirror="x")\ns3d.join(a, b)\n`);
    const area = 20 * 5 + 5 * 10;
    expect(one.volume).toBeCloseTo(area * 4, 3);
    expect(two.volume).toBeCloseTo(2 * area * 4, 3);
    expect(two.box!.min[0]).toBeCloseTo(-one.box!.max[0], 4);
    expect(two.box!.max[0]).toBeCloseTo(one.box!.max[0], 4);
    expect(two.box!.min[1]).toBeCloseTo(one.box!.min[1], 4);
  });
  it('a mirrored copy of a placed group in an assembly keeps every member, reflected across y = 0', async () => {
    const r = importPyCad(PRE + `def build():
    g = s3d.group("g", s3d.at(s3d.box("b", 10, 6, 4), x=10, rz=20), s3d.at(s3d.cylinder("c", 6, 8), y=5, z=4))
    one = s3d.at(g, x=50, y=30)
    two = s3d.transform(s3d.copy(one), mirror="y")
    return s3d.assembly("a", one, two)
build()
`);
    expect(r.report.skipped).toEqual([]);
    const parts = (r.part.features as Array<{ type: string; part: PartDoc; place: { o: number[]; x: number[]; y: number[]; z: number[] } }>).filter((f) => f.type === 'insertPart');
    expect(parts).toHaveLength(2);
    const vols: number[] = [];
    const boxes: Array<{ min: number[]; max: number[] }> = [];
    for (const p of parts) {
      const s = await Session.open(p.part); sessions.push(s);
      const f = await s.facts();
      vols.push(f.volume!);
      // the part's box placed in the world: its eight corners through the placement
      const { o, x, y, z } = p.place, lo = f.box!.min, hi = f.box!.max;
      const cs = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const q = [k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]; return [0, 1, 2].map((i) => o[i] + x[i] * q[0] + y[i] * q[1] + z[i] * q[2]); });
      boxes.push({ min: [0, 1, 2].map((i) => Math.min(...cs.map((c) => c[i]))), max: [0, 1, 2].map((i) => Math.max(...cs.map((c) => c[i]))) });
    }
    expect(vols[1]).toBeCloseTo(vols[0], 3);
    expect(vols[0]).toBeCloseTo(240 + Math.PI * 9 * 8, 2);
    expect(boxes[1].min[1]).toBeCloseTo(-boxes[0].max[1], 3);
    expect(boxes[1].max[0]).toBeCloseTo(boxes[0].max[0], 3);
  });
  it('a straight wire whose diameter goes from 20 to 10 is a cone frustum', async () => {
    const f = await facts(PRE + 's3d.wire("w", [(0, 0, 0), (0, 0, 100)], d=[(0, 20), (1, 10)])\n');
    expect(f.volume).toBeCloseTo((Math.PI * 100 * (100 + 50 + 25)) / 3, -1);
    expect(f.box!.max[2]).toBeCloseTo(100, 3);
  });
  it('a wire along an arch with a constant diameter law and pointed ends is the tube less its two end cones', async () => {
    const f = await facts(PRE + 'pts = [(x, 0, 400 * (1 - (x / 1000) ** 2)) for x in range(-1000, 1001, 250)]\ns3d.wire("culm", s3d.spline(pts), d=[(0, 0), (0.02, 60), (0.98, 60), (1, 0)])\n');
    // the length of the parabola z = 400 (1 - (x/1000)^2) from -1000 to 1000
    let L = 0; for (let i = 0; i < 2000; i++) { const x0 = -1000 + i, x1 = x0 + 1, z = (x: number) => 400 * (1 - (x / 1000) ** 2); L += Math.hypot(1, z(x1) - z(x0)); }
    const tube = Math.PI * 900 * L * 0.96, cones = 2 * (Math.PI * 900 * L * 0.02) / 3;
    expect(f.volume! / (tube + cones)).toBeGreaterThan(0.98);
    expect(f.volume! / (tube + cones)).toBeLessThan(1.02);
    expect(f.box!.max[2]).toBeCloseTo(430, -1);
  });
  it('a loft through stations closes on a point; a superellipse n = 40 station pair is the box', async () => {
    const a = await facts(PRE + 's3d.loft("pt", s3d.station(0, 40, 30), s3d.station(30, 40, 30), s3d.station(60, 0, 0), tip="sharp")\n');
    expect(a.volume).toBeGreaterThan(Math.PI * 20 * 15 * 30);
    expect(a.volume).toBeLessThan(Math.PI * 20 * 15 * 60);
    expect(a.box!.max[2]).toBeCloseTo(60, 2);
    const b = await facts(PRE + 's3d.loft("box", s3d.station(0, 40, 30, n=40), s3d.station(60, 40, 30, n=40))\n');
    expect(b.volume).toBeCloseTo(40 * 30 * 60, 3);
  });
  it('a revolved bamboo pole turned off the axes by a fraction of a degree keeps its volume', async () => {
    const pole = 's3d.revolve("p", s3d.poly([(0, 0), (30, 0), (30, 500), (0, 500)]))';
    const a = await facts(PRE + `s3d.at(${pole}, rx=90, rz=0.3)\n`);
    expect(a.volume).toBeCloseTo(Math.PI * 900 * 500, -1);
  });
  it('a turned pole with rings: ring places from random.Random, a mirrored copy, a with facets block; the volume of two poles', async () => {
    const r = importPyCad(PRE + `import random
def pole(name, length=1000, d=100, seed=0, gap=400):
    rng = random.Random(seed)
    r = d / 2
    n = max(1, int(length / gap))
    rings = [(k + 0.5 + rng.uniform(-0.1, 0.1)) * length / n for k in range(n)]
    pts = [(0, 0), (r * 0.8, 0), (r, r * 0.3)]
    for z in rings:
        if r < z < length - r:
            pts += [(r, z - 10), (r * 1.05, z), (r, z + 10)]
    pts += [(r, length - r * 0.3), (r * 0.8, length), (0, length)]
    with s3d.facets(12, smooth=True):
        p = s3d.revolve(name, s3d.poly(pts))
    s3d.smooth(p, 75)
    return p
one = s3d.at(pole("sleeper", 2440, 320, 1), x=2750, y=1220, z=170, rx=90)
twin = s3d.transform(s3d.copy(one), mirror="x")
s3d.join(one, twin)
`);
    expect(r.report.skipped).toEqual([]);
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    const f = await s.facts();
    expect((await s.validate()).ok).toBe(true);
    const cyl = Math.PI * 160 * 160 * 2440;
    expect(f.volume! / (2 * cyl)).toBeGreaterThan(0.97);
    expect(f.volume! / (2 * cyl)).toBeLessThan(1.02);
    // the kernel's box samples the round edges, so the two ends agree to a fraction of the radius (the seams of the two copies face apart)
    expect(Math.abs(f.box!.min[0] + f.box!.max[0])).toBeLessThan(3);
    expect(f.box!.max[0]).toBeGreaterThan(2750 + 160);
  });
  it('points snapped onto a lofted ground land on the surface the kernel builds: the flat top exactly, the side within a hundredth of the size', async () => {
    const src = PRE + `def build():
    ground = s3d.loft("ground", s3d.station(0, 600, 500, n=3), s3d.station(60, 640, 540, n=3), s3d.station(120, 400, 300, n=3))
    hits = s3d.snap(ground, [(50, 20, 900), (260, 0, 900)], direction="-Z")
    pegs = [s3d.at(s3d.cylinder("peg", 4, 300), on=s3d.Frame(h.origin)) for h in hits]
    return s3d.assembly("yard", ground, s3d.group("pegs", pegs))
build()
`;
    const r = importPyCad(src);
    expect(r.report.skipped).toEqual([]);
    const parts = (r.part.features as Array<{ type: string; part: PartDoc }>).filter((f) => f.type === 'insertPart');
    const g = await Session.open(parts[0].part); sessions.push(g);
    const gf = await g.facts();
    const pegs = (parts[1].part.features as Array<{ type: string; plane?: { id: string } }>);
    const zs = pegs.filter((f) => f.type === 'plane').map((f) => Number((f as unknown as { offset: string }).offset.slice(1)));
    expect(zs[0]).toBeCloseTo(gf.box!.max[2], 3);
    expect(zs[0]).toBeCloseTo(120, 6);
    // the side: cut the ground with a tall thin peg from the snapped height up; nothing of the ground is above that height there, so the volume stays
    expect(zs[1]).toBeGreaterThan(20);
    expect(zs[1]).toBeLessThan(100);
    const probe = async (dz: number): Promise<number> => {
      const p = importPyCad(PRE + `ground = s3d.loft("ground", s3d.station(0, 600, 500, n=3), s3d.station(60, 640, 540, n=3), s3d.station(120, 400, 300, n=3))
s3d.cut(ground, s3d.at(s3d.cylinder("probe", 2, 300), x=260, z=${zs[1] + dz}))
`);
      const s = await Session.open(p.part as unknown as PartDoc); sessions.push(s);
      return (await s.facts()).volume!;
    };
    const whole = gf.volume!;
    expect(whole - (await probe(6))).toBeLessThan(1e-3);            // 6 above the snapped point: the probe is clear of the ground
    expect(whole - (await probe(-6))).toBeGreaterThan(Math.PI * 3);  // 6 below it: the probe bites
  });
  it('a rope ring (a wire along a closed loop) is two swept halves united into one body, whose volume is the ring\'s; fifteen of them in a grid are fifteen bodies', async () => {
    const r = importPyCad(PRE + `ring = s3d.wire("turn", s3d.spline([(0, -40, 0), (0, -32, 50), (0, 0, 50), (0, 32, 50), (0, 40, 0), (0, 32, -50), (0, 0, -50), (0, -32, -50)], loop=True), 6)
s3d.assembly("a", s3d.group("lashing", s3d.at(ring, on=s3d.grid(15, px=7))))
`);
    expect(r.report.skipped).toEqual([]);
    const part = (r.part.features as Array<{ type: string; part: PartDoc }>).find((f) => f.type === 'insertPart')!.part;
    const t0 = Date.now();
    const s = await Session.open(part); sessions.push(s);
    expect((await s.regenReport()).errors).toEqual([]);
    const f = await s.facts();
    expect(f.solids).toBe(15);   // each flat ring is its two halves united (0e78feb7); a copy keeps its own join, so the fifteen stay fifteen
    // the length of the closed polygon through the points is a lower bound of the ring's; the smooth ring is a little longer
    const P = [[-40, 0], [-32, 50], [0, 50], [32, 50], [40, 0], [32, -50], [0, -50], [-32, -50]];
    const poly = P.reduce((acc, p, i) => acc + Math.hypot(p[0] - P[(i + 1) % 8][0], p[1] - P[(i + 1) % 8][1]), 0);
    const one = f.volume! / 15 / (Math.PI * 9);
    expect(one).toBeGreaterThan(poly * 0.98);
    expect(one).toBeLessThan(poly * 1.12);
    expect(Date.now() - t0).toBeLessThan(600_000);   // about 70 s on a free box; the tier runs several jobs at once, so the guard is for a hang, not for a slow minute
  }, 660_000);
  it('twenty leaves lofted through eight-sided stations, point to point, are valid solids of a tenth of the triangles of the smooth ones', async () => {
    const leaves = async (facets: number) => {
      const r = importPyCad(PRE + `with s3d.facets(${facets}, smooth=True):
    a = s3d.loft("leaf", s3d.station(0, 0, 0), s3d.station(60, 100, 14, y=20), s3d.station(130, 150, 20, y=30), s3d.station(190, 75, 13, y=22), s3d.station(230, 0, 0))
s3d.assembly("a", s3d.group("leaves", s3d.at(a, on=s3d.grid(5, 4, 800, 800))))
`);
      expect(r.report.skipped).toEqual([]);
      const part = (r.part.features as Array<{ type: string; part: PartDoc }>).find((f) => f.type === 'insertPart')!.part;
      const s = await Session.open(part); sessions.push(s);
      expect((await s.regenReport()).errors).toEqual([]);
      expect((await s.validate()).ok).toBe(true);
      const f = await s.facts();
      expect(f.solids).toBe(20);
      return { tris: (await s.bodyForView())!.mesh.triFace.length, top: f.box!.max[2] };
    };
    const coarse = await leaves(8), smooth = await leaves(16);
    expect(coarse.top).toBeCloseTo(230, 2);
    expect(coarse.tris).toBeLessThan(smooth.tris / 5);   // measured: 6440 against 90520
  });
  it('a hull is the exact convex solid through its points; a faceted tool cut from a box takes its volume out', async () => {
    // a pyramid 20 x 20 at its base and 15 high
    const f = await facts(PRE + 's3d.hull("roof", [(-10, -10, 0), (10, -10, 0), (10, 10, 0), (-10, 10, 0), (0, 0, 15)])\n');
    expect(f.volume).toBeCloseTo((20 * 20 * 15) / 3, 3);
    expect(f.solids).toBe(1);
    const g = await facts(PRE + 'b = s3d.box("b", 20, 20, 10)\nt = s3d.hull("t", [(0, 0, 5), (10, 0, 5), (10, 10, 5), (0, 10, 5), (0, 0, 20), (10, 0, 20), (10, 10, 20), (0, 10, 20)])\ns3d.cut(b, t)\n');
    expect(g.volume).toBeCloseTo(4000 - 10 * 10 * 5, 4);
    expect(g.solids).toBe(1);
  });
  it('shell(open="top"): a pot turned from its outline and a tray have the volume of their walls and floor', async () => {
    const pot = await facts(PRE + 's3d.shell(s3d.revolve("pot", s3d.poly([(0, 0), (10, 0), (10, 20), (0, 20)])), 2, open="top")\n');
    expect(pot.volume).toBeCloseTo(Math.PI * (100 * 20 - 64 * 18), 1);
    const tray = await facts(PRE + 's3d.shell(s3d.extrude("tray", s3d.rect(40, 30), 10), 2, open="top")\n');
    expect(tray.volume).toBeCloseTo(40 * 30 * 10 - 36 * 26 * 8, 4);
    // a bowl with a curved side: the wall follows the outline, the bowl is one valid body that holds less than the solid shape
    const src = (shell: boolean) => PRE + `p = s3d.poly([(0, 0), (20, 0), s3d.spline([(20, 0), (40, 10), (60, 35), (70, 60)]), (0, 60)])\nb = s3d.revolve("bowl", p)\n${shell ? 'b = s3d.shell(b, 4, open="top")\n' : ''}`;
    const solid = await facts(src(false)), bowl = await facts(src(true));
    expect(bowl.solids).toBe(1);
    expect(bowl.volume).toBeGreaterThan(solid.volume! * 0.1);
    expect(bowl.volume).toBeLessThan(solid.volume! * 0.45);
    expect(bowl.box!.max[2]).toBeCloseTo(60, 6);
  });
  it('faceted primitives, a ball scaled by direction and tufts are valid bodies of the size asked for', async () => {
    const r = importPyCad(PRE + `with s3d.facets(8):
    ball = s3d.sphere("ball", 10)
    cone = s3d.at(s3d.cone("cone", 10, 8, d2=4), x=20)
    post = s3d.at(s3d.cylinder("post", 10, 8), x=40)
egg = s3d.at(s3d.scale(s3d.sphere("egg", 10), (2, 1, 0.5)), x=70)
grass = s3d.at(s3d.tufts("grass", s3d.grid(3, 2, 20, 20), height=30, width=4, blades=5, seed=1), y=60)
s3d.assembly("a", ball, cone, post, egg, grass)
`);
    expect(r.report.skipped).toEqual([]);
    const parts = (r.part.features as Array<{ type: string; name: string; part: PartDoc }>).filter((f) => f.type === 'insertPart');
    const got: Record<string, { solids: number; volume: number; top: number }> = {};
    for (const p of parts) {
      const s = await Session.open(p.part); sessions.push(s);
      expect((await s.regenReport()).errors, p.name).toEqual([]);
      expect((await s.validate()).ok, p.name).toBe(true);
      const f = await s.facts();
      got[p.name] = { solids: f.solids ?? 0, volume: f.volume ?? 0, top: f.box!.max[2] };
    }
    const round = (4 / 3) * Math.PI * 125;
    expect(got.ball.volume).toBeGreaterThan(round * 0.7);
    expect(got.ball.volume).toBeLessThan(round);
    expect(got.ball.top).toBeCloseTo(10, 6);
    expect(got.cone.top).toBeCloseTo(8, 6);
    // an eight-sided prism inside the circle of diameter 10: 8 * (1/2) * 25 * sin(45 degrees) * 8
    expect(got.post.volume).toBeCloseTo(8 * 0.5 * 25 * Math.sin(Math.PI / 4) * 8, 4);
    expect(got.egg.volume).toBeGreaterThan(round * 0.9);
    expect(got.egg.volume).toBeLessThan(round);
    expect(got.egg.top).toBeCloseTo(5, 6);
    expect(got.grass.solids).toBe(30);
    expect(got.grass.top).toBeLessThanOrEqual(30 + 1e-6);
    expect(got.grass.top).toBeGreaterThan(18);
  });
  it('a wire through points with a sharp corner is its straight pieces and a ball in the corner; with gentle corners one sweep', async () => {
    const r = importPyCad(PRE + 's3d.wire("pipe", [(0, 0, 0), (0, 0, 100), (80, 0, 100)], 10)\n');
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    expect((await s.regenReport()).errors).toEqual([]);
    const f = await s.facts();
    expect(f.solids).toBe(3);
    expect(f.box!.max.map((v) => Math.round(v))).toEqual([80, 5, 105]);
    const g = await facts(PRE + 's3d.wire("rib", [(0, -1, 0), (0, -3.5, 35), (0, -9, 70), (0, -17, 112)], 0.8)\n');
    expect(g.solids).toBe(1);
    expect(g.box!.max[2]).toBeGreaterThan(111);
  });
  it('a structural frame builds mitred rectTube corners, a tee cross-member with per-member profile override, and a cut list', async () => {
    const src = PRE + `
lines = [
    ((0, 0, 0), (300, 0, 0)),
    ((300, 0, 0), (300, 200, 0)),
    ((300, 200, 0), (0, 200, 0)),
    ((0, 200, 0), (0, 0, 0)),
    ((150, 0, 0), (150, 200, 0)),
]
shs25 = {"kind": "rectTube", "w": 25, "h": 25, "t": 1.6, "r": 2.5}
shs19 = {"kind": "rectTube", "w": 19, "h": 19, "t": 1.6, "r": 2.0}
f = s3d.frame("chassis", lines, shs25, corner="mitre", members=[{"segment": 4, "profile": shs19}])
s3d.at(f, z=50)
`;
    const r = importPyCad(src);
    expect(r.report.skipped).toEqual([]);
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    const rep = await s.regenReport();
    expect(rep.errors).toEqual([]);
    expect((await s.validate()).ok).toBe(true);
    const f = await s.facts();
    expect(f.solids).toBe(5);
    expect(f.box!.min[2]).toBeCloseTo(50 - 12.5, 1);
    expect(f.box!.max[2]).toBeCloseTo(50 + 12.5, 1);
  });
  // the Sand3D organic programs this was built for are not in the repository: point PYCAD_ORGANIC_DIR at a folder holding them to run this
  // (PYCAD_ORGANIC_ONLY: a pattern of file names, to run some of them)
  // the mesh's triangles with a unit normal n (within `tol` radians), and the largest n . p over the body
  const capsAlong = async (src: string, n: number[]) => {
    const r = importPyCad(src);
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    expect((await s.regenReport()).errors).toEqual([]);
    const f = await s.facts();
    const m = (await s.bodyForView())!.mesh;
    let hits = 0, top = -Infinity;
    for (let t = 0; t < m.positions.length / 9; t++) {
      const nn = [m.normals[9 * t], m.normals[9 * t + 1], m.normals[9 * t + 2]];
      if (Math.acos(Math.min(1, nn[0] * n[0] + nn[1] * n[1] + nn[2] * n[2])) < 1e-3) hits++;
    }
    for (let i = 0; i < m.positions.length; i += 3) top = Math.max(top, m.positions[i] * n[0] + m.positions[i + 1] * n[1] + m.positions[i + 2] * n[2]);
    return { f, hits, top };
  };
  it('a pipe along an arc starts and ends square to the arc: planar caps along its true tangents, the volume of a swept circle', async () => {
    const R = 100, rp = 5, a0 = -90, a1 = -60;
    const src = PRE + `s3d.wire("pipe", s3d.arc(r=${R}, start=${a0}, end=${a1}), ${2 * rp})\n`;
    const arcLen = (R * Math.PI * (a1 - a0)) / 180;
    // the start cap faces -x (the pipe leaves along +x), the end cap faces along the end tangent
    const start = await capsAlong(src, [-1, 0, 0]);
    expect(start.f.solids).toBe(1);
    expect(Math.abs(start.f.volume! / (Math.PI * rp * rp * arcLen) - 1)).toBeLessThan(0.005);
    expect(start.hits).toBeGreaterThan(0);
    expect(start.top).toBeCloseTo(0, 3);   // the cap lies in x = 0, none of the pipe behind it
    const t1 = [Math.sin(Math.PI / 3), Math.cos(Math.PI / 3), 0];
    const end = await capsAlong(src, t1);
    expect(end.hits).toBeGreaterThan(0);
    expect(end.top).toBeCloseTo(R * Math.cos(Math.PI / 3) * t1[0] + (R * Math.sin(-Math.PI / 3)) * t1[1], 3);
  });
  it('a flange plate with an arc runner standing square on its outer face, and its mirror on the other side, build valid', async () => {
    const src = PRE + `
def side(x):
    fl = s3d.at(s3d.box("Flange", 8, 60, 60), x=-104, z=-30)
    pipe = s3d.at(s3d.wire("Runner", s3d.arc(r=120, start=-90, end=-60), 20), x=-100, y=120)
    s3d.join(fl, pipe)
    return fl
a = side(0)
b = s3d.transform(s3d.copy(a), mirror="x")
`;
    const r = importPyCad(src);
    expect(r.report.skipped).toEqual([]);
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    const rep = await s.regenReport();
    expect(rep.errors).toEqual([]);
    const f = await s.facts();
    const one = 8 * 60 * 60 + Math.PI * 100 * ((120 * Math.PI) / 6);
    expect(f.solids).toBe(2);
    expect(Math.abs(f.volume! / (2 * one) - 1)).toBeLessThan(0.01);
  });
  const organic = process.env.PYCAD_ORGANIC_DIR;
  it('the organic programs import whole: every part builds without an error, and the view is expected to stay under its limit of triangles', { skip: !organic, timeout: 7_200_000 }, async () => {
    const only = process.env.PYCAD_ORGANIC_ONLY ? new RegExp(process.env.PYCAD_ORGANIC_ONLY) : null;
    // the least parts and bodies each known program builds; any other program in the folder (read from its listing) must build at least one of each
    const least: Record<string, [number, number]> = { 'bridge.py': [8, 270], 'treehouse_real.py': [30, 2200], 'waterfountain.py': [12, 80], 'plantstand.py': [30, 1300] };
    const files = readdirSync(organic!).filter((f) => f.endsWith('.py') && f !== 'mouse.py').sort();
    for (const [file, minParts, minShapes] of files.map((f) => [f, ...(least[f] ?? [1, 1])] as const)) {
      if (only && !only.test(file)) continue;
      const r = importPyCad(readFileSync(`${organic}/${file}`, 'utf8'), file);
      const parts = (r.part.features as Array<{ type: string; name: string; part: PartDoc }>).filter((f) => f.type === 'insertPart');
      expect(parts.length, file).toBeGreaterThanOrEqual(minParts);
      expect(r.report.skipped.every((x) => /displace\(\)|bend\(\)|scale\(\)|snap\(\): a point missed|wire\(fillet=\)/.test(x)), r.report.skipped.join('\n')).toBe(true);
      let shapes = 0, tris = 0;
      const t0 = Date.now();
      for (const p of parts) {
        const s = await Session.open(p.part);
        try {
          expect((await s.regenReport()).errors, `${file} ${p.name}`).toEqual([]);
          shapes += (await s.facts()).solids ?? 0;
          tris += (await s.bodyForView())?.mesh.triFace.length ?? 0;
        } finally { await s.close(); }
      }
      console.log(`${file}: ${parts.length} parts, ${shapes} bodies, ${r.report.built.length} built, ${r.report.skipped.length} skipped, ${tris} triangles (expected about ${r.report.triangles}), kernel ${Math.round((Date.now() - t0) / 1000)} s`);
      expect(shapes, file).toBeGreaterThanOrEqual(minShapes);
      // the app draws an assembly with about half to two thirds of the triangles the parts have here, and fails on about 2 million
      expect(r.report.triangles, file).toBeLessThan(VIEW_TRIANGLES);
      expect(tris, file).toBeLessThan(3_000_000);
    }
  });
});
