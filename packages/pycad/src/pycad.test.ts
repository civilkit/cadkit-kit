import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { estimateTriangles, importPyCad, importPyCadChecked, looksLikePyCad, reportText, VIEW_TRIANGLES } from './index';
const ARM = readFileSync(process.cwd() + '/packages/pycad/samples/two_link_arm.py', 'utf8');

const BOX = `import sand3d as s3d
W = 40
b = s3d.box("Plate", W, 20, 5)
`;
describe('pycad', () => {
  it('sniffs Sand3D programs', () => {
    expect(looksLikePyCad(BOX)).toBe(true);
    expect(looksLikePyCad('print("hi")')).toBe(false);
  });
  it('builds a box with a variable', () => {
    const { part, report } = importPyCad(BOX, 'plate.py');
    const vars = part.variables as Array<{ name: string; expr: string }>;
    expect(vars).toEqual([{ name: 'W', expr: '40' }]);
    const feats = part.features as Array<Record<string, unknown>>;
    expect(feats.map((f) => f.type)).toEqual(['sketch', 'extrude']);
    expect(feats[1].depth).toBe('=5');
    expect((feats[0].constraints as Array<Record<string, unknown>>).some((c) => c.expr === '=abs((-(W)/(2)))' || String(c.expr).includes('W'))).toBe(true);
    expect(report.built.length).toBeGreaterThan(0);
  });
  it('cuts a hole and joins a cylinder', () => {
    const src = `import sand3d as s3d
b = s3d.box("Base", 40, 20, 5)
c = s3d.at(s3d.cylinder("Boss", 10, 8), z=5)
s3d.join(b, c)
s3d.hole(b, 4, on=[0, 0])
`;
    const { part, report } = importPyCad(src);
    const types = (part.features as Array<Record<string, unknown>>).map((f) => f.type);
    expect(types).toContain('hole');
    expect(types.filter((t) => t === 'extrude')).toHaveLength(2);
    expect(report.skipped).toEqual([]);
  });
  it('reports what it cannot build', () => {
    const { report } = importPyCad(BOX + 's3d.loft("L", 1, 2)\n');
    expect(report.skipped.join(' ')).toMatch(/loft/);
  });
  it('a two-link arm becomes an assembly with two hinges and stored studies', () => {
    const { part, report } = importPyCad(ARM, 'arm.py');
    const feats = part.features as Array<Record<string, any>>;
    expect(part.kind).toBe('assembly');
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['base', 'lower_link', 'upper_link']);
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => f.fixed)).toEqual([true, false, false]);
    const mates = feats.filter((f) => f.type === 'mate');
    expect(mates.map((m) => [m.kind, m.name])).toEqual([['hinge', 'shoulder'], ['hinge', 'elbow']]);
    const motion = part.motion as { drivers: any[]; studies: any[] };
    expect(motion.drivers.map((d) => [d.min, d.max])).toEqual([[-20, 80], [-90, 90]]);
    expect(motion.studies).toHaveLength(3);          // Move all joints + one individual study per chained joint
    expect(motion.studies[0].name).toBe('Move all joints');
    expect(motion.studies[0].tracks).toHaveLength(2);
    expect(Object.values(part.faceAppearance as Record<string, any>).map((c) => c.color)).toContain('#d9822b');
    expect(report.skipped).toEqual([]);
  });
  // a small rig of our own: a bed, two flaps that turn together (one mirrored), a carriage that slides, and a pointer that turns with the carriage
  const RIG = `import sand3d as s3d

def rig():
    bed = s3d.group("bed", s3d.box("slab", 160, 80, 10), s3d.at(s3d.cylinder("post", 8, 20), x=60, z=10))
    ja = s3d.local(bed, -50, 0, 10)
    flap_a = s3d.at(s3d.group("flap_a", s3d.at(s3d.box("leaf_a", 40, 30, 4), x=20)), on=ja)
    s3d.joint("lift_a", flap_a, ja, kind="revolute", axis="+Y", range=(-30, 10))
    jb = s3d.local(bed, 50, 0, 10)
    flap_b = s3d.at(s3d.group("flap_b", s3d.at(s3d.box("leaf_b", 40, 30, 4), x=-20)), on=jb)
    s3d.joint("lift_b", flap_b, jb, kind="revolute", axis="+Y", follows="lift_a", ratio=-1)
    js = s3d.local(bed, 0, 30, 10)
    car = s3d.at(s3d.group("carriage", s3d.box("block", 30, 12, 8), s3d.at(s3d.sphere("knob", 6), z=8)), on=js)
    s3d.joint("travel", car, js, kind="prismatic", axis="+X", range=(-20, 20))
    jp = s3d.local(bed, 0, -30, 10)
    ptr = s3d.at(s3d.group("pointer", s3d.at(s3d.box("needle", 30, 4, 3), x=15)), on=jp)
    s3d.joint("point", ptr, jp, kind="revolute", axis="+Z", follows="travel", ratio=2)
    return s3d.assembly("rig", bed, flap_a, flap_b, car, ptr)
`;
  it('a joint that follows another is built with its hinge, coupled by a gear mate, and the rest of the assembly is all there', () => {
    const { part, report } = importPyCad(RIG, 'rig.py');
    const feats = part.features as Array<Record<string, any>>;
    expect(part.kind).toBe('assembly');
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['bed', 'flap_a', 'flap_b', 'carriage', 'pointer']);
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => f.fixed)).toEqual([true, false, false, false, false]);
    // every shape of every group is its own named body
    expect(Object.values(part.bodyNames as Record<string, string>)).toEqual(expect.arrayContaining(['bed / slab', 'bed / post', 'flap_b / leaf_b', 'carriage / block', 'carriage / knob', 'pointer / needle']));
    const mates = feats.filter((f) => f.type === 'mate');
    expect(mates.map((m) => [m.kind, m.name])).toEqual([
      ['hinge', 'lift_a'], ['hinge', 'lift_b'], ['coincident', 'travel rail x'], ['coincident', 'travel rail y'], ['hinge', 'point'],
      ['gear', 'lift_b follows lift_a'], ['rackPinion', 'travel'],   // (the slide's distance mate gives way to the rack and pinion, which moves it)
    ]);
    const [liftA, liftB, , , point, gearM, rackM] = mates;
    // the relation is kept on the joint's own mate and in the motion data
    expect([liftB.follows, liftB.followRatio, point.follows, point.followRatio]).toEqual(['lift_a', -1, 'travel', 2]);
    // the program's ranges are on the mates too
    expect([liftA.min, liftA.max, liftB.min]).toEqual([-30, 10, undefined]);
    expect(gearM).toMatchObject({ ratio: 1, flip: false, a: liftA.a, b: liftB.a });
    // 2 degrees per mm: the pitch radius is (180 / pi) / 2 mm
    expect(rackM.radius).toBeCloseTo(180 / Math.PI / 2, 6);
    const motion = part.motion as { drivers: any[]; studies: any[]; couplings: any[] };
    // one driver for each joint that leads: the first flap, and the pointer's hinge standing in for the slide it follows (its range times the ratio)
    expect(motion.drivers.map((d) => [d.mate, d.min, d.max])).toEqual([[liftA.id, -30, 10], [point.id, -40, 40]]);
    expect(motion.studies.map((x) => x.name)).toEqual(['Move all joints', 'lift a', 'travel']);
    // a study runs its driver over the whole range: rest, one end, the other end
    expect(motion.studies.slice(1).map((x) => x.tracks[0].keys.map((k: { v: number }) => k.v))).toEqual([[0, 10, -30], [0, 40, -40]]);
    expect(motion.couplings.map((c) => [c.joint, c.follows, c.ratio, c.by])).toEqual([['lift_b', 'lift_a', -1, gearM.id], ['point', 'travel', 2, rackM.id]]);
    expect(report.skipped).toEqual([]);
    expect(report.built.join('\n')).toMatch(/coupled lift_b follows lift_a \(ratio -1\): a gear mate/);
    expect(report.notes.join(' ')).not.toMatch(/made but not used/);
  });
  it('a slide joint alone is a rail with a distance mate as the driver over its range; a chain of follows is worked out to its head', () => {
    const src = `import sand3d as s3d
def rig():
    bed = s3d.group("bed", s3d.box("slab", 100, 40, 10))
    js = s3d.local(bed, 0, 0, 10)
    car = s3d.at(s3d.group("car", s3d.box("block", 20, 20, 8)), on=js)
    s3d.joint("travel", car, js, kind="prismatic", axis="-Y", range=(0, 12))
    out = [bed, car]
    for k in range(3):
        j = s3d.local(bed, 30 * k - 30, 0, 10)
        w = s3d.at(s3d.group("wheel_%d" % k, s3d.cylinder("disc_%d" % k, 16, 4)), on=j)
        if k == 0:
            s3d.joint("spin_0", w, j, kind="continuous", axis="+Z")
        else:
            s3d.joint("spin_%d" % k, w, j, kind="continuous", axis="+Z", follows="spin_%d" % (k - 1), ratio=-2)
        out.append(w)
    return s3d.assembly("rig", out)
`;
    const { part, report } = importPyCad(src, 'rig.py');
    const mates = (part.features as Array<Record<string, any>>).filter((f) => f.type === 'mate');
    expect(mates.map((m) => m.kind)).toEqual(['coincident', 'coincident', 'distance', 'hinge', 'hinge', 'hinge', 'gear', 'gear']);
    expect([mates[2].min, mates[2].max]).toEqual([0, 12]);
    // spin_1 = -2 x spin_0 (an ordinary gear pair, turning the other way, twice as fast); spin_2 = -2 x spin_1 = 4 x spin_0 (the same way)
    expect(mates.slice(6).map((m) => [m.a, m.b, m.ratio, m.flip])).toEqual([[mates[3].a, mates[4].a, 0.5, false], [mates[3].a, mates[5].a, 0.25, true]]);
    const motion = part.motion as { drivers: any[] };
    expect(motion.drivers.map((d) => [d.mate, d.min, d.max])).toEqual([[mates[2].id, 0, 12], [mates[3].id, -180, 180]]);
    expect(report.built).toEqual(expect.arrayContaining(['slider travel (0 to 12 mm)']));
    expect(report.skipped).toEqual([]);
  });
  it('a joint that cannot be made is left out and said, and every part is still in the assembly', () => {
    const src = `import sand3d as s3d
def rig():
    bed = s3d.group("bed", s3d.box("slab", 100, 40, 10))
    lid = s3d.group("lid", s3d.at(s3d.box("cover", 100, 40, 4), z=10))
    s3d.joint("hinge", lid, (0, 0, 10), kind="revolute", axis="+Y")
    arm = s3d.at(s3d.group("arm", s3d.box("bar", 40, 6, 6)), on=s3d.local(bed, 0, 0, 14))
    s3d.joint("swing", arm, s3d.local(bed, 0, 0, 14), kind="revolute", axis="+Z", follows="nothing", ratio=3)
    s3d.pose(arm, 20)
    return s3d.assembly("rig", bed, lid, arm)
`;
    const { part, report } = importPyCad(src, 'rig.py');
    const feats = part.features as Array<Record<string, any>>;
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => [f.name, f.fixed])).toEqual([['bed', true], ['lid', true], ['arm', false]]);
    const mates = feats.filter((f) => f.type === 'mate');
    expect(mates.map((m) => [m.kind, m.name, m.follows, m.followRatio])).toEqual([['hinge', 'swing', 'nothing', 3]]);
    // the posed value is the driver's value and a "Posed" study
    expect((part.motion as { drivers: any[] }).drivers.map((d) => d.value)).toEqual([20]);
    expect((part.motion as { studies: any[] }).studies.map((x) => x.name)).toEqual(['Move all joints', 'swing', 'Posed']);
    const text = report.skipped.join('\n');
    expect(text).toMatch(/line 5: joint hinge: it is not placed on a frame made by local\(\)/);
    expect(text).toMatch(/joint swing follows nothing, which is not a joint that was built: swing is its own hinge, not coupled/);
  });
  it('a function that stops before its assembly() call still shows the groups it had made, each shape its own body', () => {
    const src = `import sand3d as s3d
def rig():
    bed = s3d.group("bed", s3d.box("slab", 100, 40, 10), s3d.at(s3d.cylinder("post", 8, 20), z=10))
    lid = s3d.group("lid", s3d.at(s3d.box("cover", 100, 40, 4), z=30))
    knob = s3d.at(s3d.sphere("knob", 10), z=34)
    mist = s3d.field("mist", 10, 1)
    return s3d.assembly("rig", bed, lid, knob, mist)
`;
    const { part, report } = importPyCad(src, 'rig.py');
    expect(part.kind).toBe('assembly');
    expect((part.features as Array<Record<string, any>>).map((f) => f.name)).toEqual(['bed', 'lid', 'other shapes']);
    expect(Object.values(part.bodyNames as Record<string, string>)).toEqual(expect.arrayContaining(['bed / slab', 'bed / post', 'lid / cover', 'other shapes / knob']));
    expect(report.skipped.join('\n')).toMatch(/line 6: rig\(\): the Sand3D call field\(\) is not supported yet/);
    expect(report.notes.join('\n')).toMatch(/rig\(\) stopped before it made its assembly/);
  });
  it('attach() hangs a detail under the assembly as one more part', () => {
    const src = `import sand3d as s3d
bed = s3d.group("bed", s3d.box("slab", 100, 40, 10))
a = s3d.assembly("rig", bed)
s3d.attach(a, "label", s3d.at(s3d.box("tag", 20, 10, 1), z=10))
`;
    const { part, report } = importPyCad(src, 'rig.py');
    expect((part.features as Array<Record<string, any>>).map((f) => f.name)).toEqual(['bed', 'label']);
    expect(report.skipped).toEqual([]);
  });
  it('ids are F<number> and body names are kept', () => {
    const { part } = importPyCad(ARM, 'arm.py');
    const ids = JSON.stringify(part).match(/"id":"([^"]+)"/g)!.map((x) => x.slice(6, -1));
    expect(ids.filter((id) => !/^(F\d+|O|p\d+|e\d+|k\d+|eax|pa|pb|c|front|top|right|s\d+)$/.test(id))).toEqual([]);
    expect(Object.values(part.bodyNames as Record<string, string>)).toContain('lower_link / beam');
  });
  it('a program that stops before joining its shapes says that only the last shape made is shown', () => {
    const r = importPyCad('import sand3d as s3d\nb = s3d.box("Body", 40, 20, 10)\nt = s3d.box("Tool", 10, 10, 10)\ns3d.nosuchverb(b, t)\n', 'x.py');
    expect(r.report.skipped.join(' ')).toMatch(/stopped early.*only the last shape made/);
  });
  it('a skip inside a called function carries the line of the statement that ran', () => {
    const r = importPyCad('import sand3d as s3d\ndef build(w=10):\n    s3d.box("B", w, 5, 5)\n    s3d.assembly("A")\nbuild()\n', 'x.py');
    expect(r.report.skipped.join(' ')).not.toMatch(/line 0:/);
  });
  it('a range that is too long or has a zero step stops with a plain message, quickly', () => {
    const run = (r: string) => importPyCad(`import sand3d as s3d\nfor i in ${r}:\n    b = s3d.box("B", 10, 10, 5)\n`, 'x.py');
    const t0 = Date.now();
    expect(run('range(30000000)').report.skipped.join(' ')).toMatch(/too many/);
    expect(run('range(10, 0, 0)').report.skipped.join(' ')).toMatch(/step that is not 0/);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(run('range(3)').report.skipped).toEqual([]);
  });
  it('a sum of thousands of numbers is one number, not a formula nested as deep as the sum is long (it overflowed the formula parser)', () => {
    const r = importPyCad('import sand3d as s3d\nx = sum([i for i in range(3000)])\ns3d.extrude("A", s3d.rect(x / 100000, 10), 5)\n', 'x.py');
    const text = JSON.stringify(r.part);
    expect(text.length).toBeLessThan(20000);
    expect(Math.max(...[...text.matchAll(/\(+/g)].map((m) => m[0].length))).toBeLessThan(40);
  });
  it('a long symbolic formula collapses to its value instead of nesting', () => {
    const r = importPyCad('import sand3d as s3d\nw = 10\nfor i in range(300):\n    w = w + 0.5 * w / 7\ns3d.extrude("A", s3d.rect(w / 1e9, 10), 5)\n', 'x.py');
    expect(JSON.stringify(r.part).length).toBeLessThan(20000);
  });
  it('an articulated import says it adds joint pins', () => {
    const { report } = importPyCad(ARM, 'arm.py');
    expect(report.notes.join(' ')).toMatch(/joint pin/);
  });
  it('a function that calls itself without end is skipped with its line, and the rest of the program still builds', () => {
    const src = `import sand3d as s3d\ndef f(n):\n    return f(n + 1)\nx = f(1)\nb = s3d.box("Plate", 40, 20, 5)\n`;
    const { part, report } = importPyCad(src, 'rec.py');
    expect(report.skipped.join(' ')).toMatch(/calls itself without end/);
    expect(report.skipped.join(' ')).toMatch(/line [34]:/);
    expect((part.features as unknown[]).length).toBeGreaterThan(0);   // the plate was still made
  });
  it('the angles of an arc in an outline are degrees', () => {
    const r = importPyCad('import sand3d as s3d\np = s3d.poly([(0, -10), (10, -10), (10, 0), s3d.arc(center=(0, 0), r=10, start=0, end=90), (-5, 10)])\ns3d.extrude("A", p, 5)\n');
    const sk = (r.part.features as Array<Record<string, any>>).find((x) => x.type === 'sketch')!;
    const pts = Object.fromEntries(sk.points.map((q: any) => [q.id, [Math.round(q.x * 1e6) / 1e6, Math.round(q.y * 1e6) / 1e6]]));
    expect(pts.p3).toEqual([10, 0]);
    expect(pts.p4).toEqual([0, 10]);
    // an angle held in a document variable gives the same point
    const v = importPyCad('import sand3d as s3d\nA = 90\np = s3d.poly([(0, -10), (10, -10), (10, 0), s3d.arc(center=(0, 0), r=10, start=0, end=A), (-5, 10)])\ns3d.extrude("A", p, 5)\n');
    const sv = (v.part.features as Array<Record<string, any>>).find((x) => x.type === 'sketch')!;
    const q = sv.points.find((x: any) => x.id === 'p4');
    expect([Math.round(q.x * 1e6) / 1e6, Math.round(q.y * 1e6) / 1e6]).toEqual([0, 10]);
  });
  it('a list comprehension with huge nested ranges stops with a message instead of freezing', () => {
    const t0 = Date.now();
    const r = importPyCad('import sand3d as s3d\nx = [i + j for i in range(100000) for j in range(100000)]\ns3d.extrude("A", s3d.rect(10, 10), 5)\n');
    expect(Date.now() - t0).toBeLessThan(15000);
    expect(r.report.skipped.join(' ')).toMatch(/make the ranges smaller/);
  });
  it('a torus is a revolved circle off the axis, an ellipse is a sketch ellipse, an intersect is a combine of two bodies', () => {
    const t = importPyCad('import sand3d as s3d\ns3d.torus("r", 80, 10)\n').part.features as Array<Record<string, any>>;
    expect(t.map((f) => f.type)).toContain('revolve');
    expect(t.find((f) => f.type === 'sketch')!.entities.map((e: any) => e.type)).toContain('circle');
    const e = importPyCad('import sand3d as s3d\ns3d.extrude("e", s3d.ellipse(30, 20), 5)\n').part.features as Array<Record<string, any>>;
    const ell = e[0].entities.find((x: any) => x.type === 'ellipse');
    expect(ell.r).toBe(10);
    const pts = Object.fromEntries(e[0].points.map((p: any) => [p.id, p]));
    expect(pts[ell.p].x - pts[ell.c].x).toBe(15);
    const v = importPyCad('import sand3d as s3d\ns3d.extrude("e", s3d.ellipse(20, 30), 5)\n').part.features as Array<Record<string, any>>;   // p stays on +x so ellipse seams align with circles in lofts
    const ve = v[0].entities.find((x: any) => x.type === 'ellipse');
    const vp = Object.fromEntries(v[0].points.map((p: any) => [p.id, p]));
    expect([vp[ve.p].x - vp[ve.c].x, ve.r]).toEqual([10, 15]);
    const i = importPyCad('import sand3d as s3d\na = s3d.box("A", 20, 20, 10)\nc = s3d.cylinder("C", 24, 10)\ns3d.intersect(a, c)\n');
    const f = i.part.features as Array<Record<string, any>>;
    expect(f.filter((x) => x.type === 'extrude').map((x) => x.op)).toEqual(['newBody', 'newBody']);
    const comb = f.find((x) => x.type === 'combine')!;
    expect(comb.op).toBe('intersect');
    expect(comb.target.body).toBe(f[1].body);
    expect(i.report.skipped).toEqual([]);
  });
  it('the checked import drops a verb the kernel cannot build and says so; it keeps it when the part is clean', async () => {
    const src = 'import sand3d as s3d\nb = s3d.box("B", 40, 40, 10)\nr = s3d.torus("R", 30, 6)\ns3d.join(b, r)\n';
    const hasRevolve = async (part: Record<string, unknown>) => ((part.features as Array<{ type: string }>).some((f) => f.type === 'revolve') ? 3 : 0);
    const clean = await importPyCadChecked(src, 'p.py', async () => 0);
    expect((clean.part.features as Array<{ type: string }>).some((f) => f.type === 'revolve')).toBe(true);
    const fb = await importPyCadChecked(src, 'p.py', hasRevolve);
    expect((fb.part.features as Array<{ type: string }>).some((f) => f.type === 'revolve')).toBe(false);
    expect(fb.report.skipped.join(' ')).toMatch(/torus\(\) skipped: the kernel could not combine it/);
    expect(fb.report.notes.join(' ')).toMatch(/could not build this program with torus/);
    // when the program has the same errors without the verb, the verb stays (not the verb's fault)
    const same = await importPyCadChecked(src, 'p.py', async () => 2);
    expect((same.part.features as Array<{ type: string }>).some((f) => f.type === 'revolve')).toBe(true);
  });
  it('the angles of an arc in an outline are degrees', () => {
    const r = importPyCad('import sand3d as s3d\np = s3d.poly([(0, -10), (10, -10), (10, 0), s3d.arc(center=(0, 0), r=10, start=0, end=90), (-5, 10)])\ns3d.extrude("A", p, 5)\n');
    const sk = (r.part.features as Array<Record<string, any>>).find((x) => x.type === 'sketch')!;
    const pts = Object.fromEntries(sk.points.map((q: any) => [q.id, [Math.round(q.x * 1e6) / 1e6, Math.round(q.y * 1e6) / 1e6]]));
    expect(pts.p3).toEqual([10, 0]);
    expect(pts.p4).toEqual([0, 10]);
  });
  it('a 2D spline in an outline is a sketch spline through its points, sharing its ends with the lines next to it', () => {
    const r = importPyCad('import sand3d as s3d\np = s3d.poly([(0, 0), (40, 0), s3d.spline([(40, 0), (30, 15), (10, 18), (0, 10)])])\ns3d.extrude("S", p, 5)\n');
    expect(r.report.skipped).toEqual([]);
    const sk = (r.part.features as Array<Record<string, any>>).find((x) => x.type === 'sketch')!;
    const sp = sk.entities.find((e: any) => e.type === 'spline');
    expect(sp.pts).toHaveLength(4);
    const lines = sk.entities.filter((e: any) => e.type === 'line');
    expect(lines).toHaveLength(2);
    // the line (0,0)-(40,0) ends where the spline starts; the closing line runs from the spline's last point back to (0,0)
    expect(lines[0].p2).toBe(sp.pts[0]);
    expect(lines[1].p1).toBe(sp.pts[3]);
    expect(lines[1].p2).toBe(lines[0].p1);
    const pt = (id: string) => { const q = sk.points.find((x: any) => x.id === id); return [q.x, q.y]; };
    expect(pt(sp.pts[1])).toEqual([30, 15]);
  });
  it('a 2D spline with end tangents is a cubic cvspline that interpolates its points and leaves along the tangents', () => {
    const r = importPyCad('import sand3d as s3d\np = s3d.poly([(0, 0), (40, 0), s3d.spline([(40, 0), (20, 20), (0, 0)], tangents=((0, 1), (-1, -1)))])\ns3d.extrude("S", p, 5)\n');
    expect(r.report.skipped).toEqual([]);
    const sk = (r.part.features as Array<Record<string, any>>).find((x) => x.type === 'sketch')!;
    const cv = sk.entities.find((e: any) => e.type === 'cvspline');
    expect(cv.degree).toBe(3);
    expect(cv.pts).toHaveLength(5);
    expect(cv.knots).toHaveLength(9);
    const pt = (id: string) => { const q = sk.points.find((x: any) => x.id === id); return [q.x, q.y]; };
    const [p0, p1, , p3, p4] = cv.pts.map(pt);
    expect(p0).toEqual([40, 0]);
    expect(p4).toEqual([0, 0]);
    // the first leg of the control polygon points along (0, 1), the last along (-1, -1)
    expect(Math.abs(p1[0] - 40)).toBeLessThan(1e-9);
    expect(p1[1]).toBeGreaterThan(0);
    expect(Math.abs((p4[0] - p3[0]) - (p4[1] - p3[1]))).toBeLessThan(1e-9);
    expect(p4[0] - p3[0]).toBeLessThan(0);
    // the line before it shares its first point and the outline closes on the line's start (no extra closing line)
    const line = sk.entities.find((e: any) => e.type === 'line');
    expect(line.p2).toBe(cv.pts[0]);
    expect(line.p1).toBe(cv.pts[4]);
  });
  it('a closed 2D spline, one with a tangent at every point, or a tapered extrude of one is skipped with a plain reason', () => {
    const a = importPyCad('import sand3d as s3d\np = s3d.poly([(0, 0), s3d.spline([(0, 0), (10, 5), (20, 0)], closed=True)])\ns3d.extrude("S", p, 5)\n');
    expect(a.report.skipped.join(' ')).toMatch(/closed 2D spline/);
    const b = importPyCad('import sand3d as s3d\np = s3d.poly([(0, 0), s3d.spline([(0, 0), (10, 5), (20, 0)], tangents=((1, 0), (1, 0), (1, 0)))])\ns3d.extrude("S", p, 5)\n');
    expect(b.report.skipped.join(' ')).toMatch(/tangents other than one at each end/);
    const c = importPyCad('import sand3d as s3d\np = s3d.poly([(0, 0), (20, 0), s3d.spline([(20, 0), (10, 5), (0, 0)])])\ns3d.extrude("S", p, 5, taper=5)\n');
    expect(c.report.skipped.join(' ')).toMatch(/tapered extrude of an outline with a spline/);
  });
  it('sweep(): a section along a path is a sketch of the section plus a sweep along a 3D path; scale and twist are named as skipped', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.sweep("bar", s3d.rect(10, 4), s3d.spline([(0, 0, 0), (0, 0, 50)]))\n');
    const f = (r.part.features as Array<any>);
    expect(f.filter((x) => x.type === 'sweep')).toHaveLength(1);
    expect(f.some((x) => x.type === 'sketch3d')).toBe(true);
    expect(r.report.skipped).toEqual([]);
    const sk = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.sweep("bar", s3d.rect(10, 4), s3d.spline([(0, 0, 0), (20, 0, 30), (0, 0, 50)]), scale=0.5)\n');
    expect(sk.report.skipped).toEqual([]);
    expect(feats(sk).filter((x) => x.type === 'loft')).toHaveLength(1);
    const st = importPyCad('import sand3d as s3d\ns3d.sweep("bar", s3d.rect(10, 4), s3d.spline([(0, 0, 0), (0, 0, 50)]), scale=0.5)\n');
    expect(st.report.skipped).toEqual([]);
    expect(feats(st).filter((x) => x.type === 'loft')).toHaveLength(1);
    const tw = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.sweep("bar", s3d.rect(10, 4), s3d.spline([(0, 0, 0), (0, 0, 50)]), twist=90)\n');
    expect(tw.report.skipped.join(' ')).toMatch(/section turns/);
  });
  it('thread() with a size that is not in the kernel metric tables, and knurl() with straight ridges, are named as skipped', () => {
    const t = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.thread("rod", 8, 20, 1.1)\n');
    expect(t.report.skipped.join(' ')).toMatch(/metric sizes/);
    const k = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.knurl("g", 20, 12, 2, straight=True)\n');
    expect(k.report.skipped.join(' ')).toMatch(/straight ridges/);
  });
  it('a wire along an arc leaves its first point along the arc\'s true tangent, and its start section is square to it', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.wire("pipe", s3d.arc(r=100, start=-90, end=-60), 10)\n');
    const f = r.part.features as Array<any>;
    const sk = f.find((x) => x.type === 'sketch3d'), pl = f.find((x) => x.type === 'plane');
    const pt = (id: string) => sk.points.find((q: any) => q.id === id);
    const ang = (a: number[], b: number[]) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))));
    const v = (a: any, b: any) => [a.x - b.x, a.y - b.y, a.z - b.z];
    const t0 = [1, 0, 0];   // arc(-90 .. -60): at -90 the counter-clockwise tangent is +x
    expect(ang(v(pt('q0'), pt('t')), t0)).toBeLessThan(1e-6);
    const n = [pl.xDir[1] * pl.yDir[2] - pl.xDir[2] * pl.yDir[1], pl.xDir[2] * pl.yDir[0] - pl.xDir[0] * pl.yDir[2], pl.xDir[0] * pl.yDir[1] - pl.xDir[1] * pl.yDir[0]];
    expect(ang(n, t0)).toBeLessThan(1e-6);
    // the end tangent is held too: at -60 it is (sin 60, cos 60, 0)
    const last = `q${sk.points.filter((q: any) => /^q\d+$/.test(q.id)).length - 1}`;
    expect(ang(v(pt(last), pt('t2')), [Math.sin(Math.PI / 3), Math.cos(Math.PI / 3), 0])).toBeLessThan(1e-6);
    expect(sk.constraints.map((c: any) => c.id)).toEqual(['k1', 'k2']);
    // a clockwise arc runs the other way round
    const cw = importPyCad('import sand3d as s3d\ns3d.wire("pipe", s3d.arc(r=100, start=-60, end=-90), 10)\n').part.features as Array<any>;
    const sc = cw.find((x) => x.type === 'sketch3d'), q = (id: string) => sc.points.find((p: any) => p.id === id);
    expect(ang(v(q('q0'), q('t')), [-Math.sin(Math.PI / 3), -Math.cos(Math.PI / 3), 0])).toBeLessThan(1e-6);
  });
  it('a wire along an arc keeps its true tangent through at() and mirror(); straight and spline wires are unchanged (no end tangent)', () => {
    const r = importPyCad('import sand3d as s3d\nw = s3d.wire("pipe", s3d.arc(r=100, start=-90, end=-60), 10)\ns3d.transform(s3d.copy(w), mirror="x")\n');
    const f = r.part.features as Array<any>;
    const sks = f.filter((x) => x.type === 'sketch3d');
    expect(sks.length).toBeGreaterThanOrEqual(1);
    for (const sk of sks) {
      const pt = (id: string) => sk.points.find((q: any) => q.id === id);
      const d = [pt('q0').x - pt('t').x, pt('q0').y - pt('t').y, pt('q0').z - pt('t').z], l = Math.hypot(...d);
      expect(Math.abs(Math.abs(d[0] / l) - 1)).toBeLessThan(1e-9);   // along +x or, mirrored, -x
    }
    const sp = importPyCad('import sand3d as s3d\ns3d.wire("w", s3d.spline([(0, 0, 0), (50, 0, 20), (100, 0, 0)]), 4)\n').part.features as Array<any>;
    expect(sp.find((x) => x.type === 'sketch3d').constraints.map((c: any) => c.id)).toEqual(['k1']);
  });
  it('wire(points, d, fillet=R) is one sketch3d of lines and tangent arcs and one sweep; a radius too large for the pieces is named as skipped', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.wire("hose", [(0, 0, 0), (0, 0, 300), (200, 0, 300)], 32, fillet=60)\n');
    const f = r.part.features as Array<any>;
    const sk = f.find((x) => x.type === 'sketch3d');
    expect(sk.entities.map((e: any) => e.type)).toEqual(['line', 'arc', 'line']);
    expect(f.filter((x) => x.type === 'sweep')).toHaveLength(1);
    expect(r.report.skipped).toEqual([]);
    const big = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.wire("hose", [(0, 0, 0), (0, 0, 50), (40, 0, 50)], 4, fillet=60)\n');
    expect(big.report.skipped.join(' ')).toMatch(/smaller radius fits/);
  });
  it('a profile minus a profile across its edge is extruded and cut through by the second', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.extrude("x", s3d.circle(10) - s3d.rect(30, 2), 5)\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).toMatch(/cut through by an extrude of the second/);
  });
  it('supports prismatic joints, coupled follows/ratio joints, pose(), bbox(), anchor=, and pure loft/wire assembly parts', () => {
    const src = `import sand3d as s3d
base = s3d.box("Base", 60, 40, 10)
top_f = s3d.bbox(base, "+Z")
piston = s3d.at(s3d.box("Piston", 16, 16, 20), on=top_f, anchor="bottom")
s3d.joint("stroke", piston, top_f, kind="prismatic", axis="normal", range=(0, 30))

jaw_l = s3d.at(s3d.box("JawL", 10, 10, 12), on=s3d.bbox(base, "+X"), anchor="left")
s3d.joint("clamp_l", jaw_l, s3d.bbox(base, "+X"), kind="prismatic", axis="+X", range=(0, 20))
jaw_r = s3d.at(s3d.box("JawR", 10, 10, 12), on=s3d.bbox(base, "-X"), anchor="right")
s3d.joint("clamp_r", jaw_r, s3d.bbox(base, "-X"), kind="prismatic", axis="+X", follows="clamp_l", ratio=-1)

blade = s3d.loft("Blade", s3d.at(s3d.circle(16), z=0), s3d.at(s3d.ellipse(22, 14), z=20))
tube = s3d.wire("Tube", s3d.spline([(0, 0, 0), (0, 0, 25)]), 4)
s3d.pose(piston, 12)
s3d.assembly("mech", base, piston, jaw_l, jaw_r, blade, tube)
`;
    const { part, report } = importPyCad(src, 'mech.py');
    expect(report.skipped).toEqual([]);
    const feats = part.features as Array<Record<string, any>>;
    const comps = feats.filter((f) => f.type === 'insertPart');
    expect(comps.map((c) => c.name)).toEqual(['Base', 'Piston', 'JawL', 'JawR', 'Blade', 'Tube']);
    const motion = part.motion as { drivers: any[]; studies: any[] };
    expect(motion.drivers).toHaveLength(3);
    expect(motion.drivers[0].value).toBe(12);
    // clamp_r inherits [-20, 0] from clamp_l [0, 20] with ratio -1
    expect([motion.drivers[2].min, motion.drivers[2].max]).toEqual([-20, 0]);
    const allStudy = motion.studies.find((s) => s.name === 'Move all joints')!;
    expect(allStudy.tracks).toHaveLength(3);
    const tl = allStudy.tracks[1].keys[1].v;
    const tr = allStudy.tracks[2].keys[1].v;
    expect(tr).toBeCloseTo(-tl, 6);
    expect(motion.studies.some((s) => s.name === 'Posed')).toBe(true);
  });
});

/** the document variables a program makes: its top-level numbers, by name */
const vals = (src: string): Record<string, number> => {
  const out: Record<string, number> = {};
  const lib = { pi: Math.PI, sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, mod: (a: number, b: number) => ((a % b) + b) % b,
    sin: (d: number) => Math.sin((d * Math.PI) / 180), cos: (d: number) => Math.cos((d * Math.PI) / 180), tan: (d: number) => Math.tan((d * Math.PI) / 180), atan2: (y: number, x: number) => (Math.atan2(y, x) * 180) / Math.PI };
  for (const v of importPyCad('import sand3d as s3d\n' + src).part.variables as Array<{ name: string; expr: string }>) {
    const env = { ...lib, ...out };
    out[v.name] = Function(...Object.keys(env), `return (${v.expr.replace(/\^/g, '**')});`)(...Object.values(env)) as number;
  }
  return out;
};
describe('pycad: the Python that organic programs use', () => {
  it('a with block runs its body (facets is only a mesh setting)', () => {
    const r = importPyCad('import sand3d as s3d\nwith s3d.facets(12, smooth=True):\n    b = s3d.box("B", 40, 20, 5)\n');
    expect(r.report.skipped).toEqual([]);
    expect((r.part.features as Array<{ type: string }>).map((f) => f.type)).toEqual(['sketch', 'extrude']);
  });
  it('random.Random(seed) gives the numbers CPython gives for an integer seed', () => {
    const v = vals('import random\nr = random.Random(3)\nA = r.uniform(-0.12, 0.12)\nB = r.uniform(-0.12, 0.12)\nC2 = r.uniform(-0.12, 0.12)\nD = r.randint(1, 6)\nE = r.choice([10, 20, 30])\nrandom.seed(5)\nF = random.random()\n');
    expect([v.A, v.B, v.C2].map((x) => +x.toFixed(9))).toEqual([-0.062888489, 0.010615014, -0.03121076]);
    expect([v.D, v.E, +v.F.toFixed(9)]).toEqual([5, 20, 0.622901695]);
    expect(importPyCad('import sand3d as s3d\nimport random\nr = random.Random()\n').report.skipped.join(' ')).toMatch(/without a seed/);
  });
  it('numpy arrays are lists, element by element; linspace and the trigonometry are numbers', () => {
    const v = vals('import numpy as np\nxs = np.linspace(-3, 3, 7)\nA = xs[1]\nN = len(xs)\na = np.array([1, 2, 3])\nS = (a * 2 + a)[2]\nT = np.sin(np.pi / 2)\nL = len([1, 2] + [3])\n');
    expect([v.A, v.N, v.S, v.T, v.L].map((x) => +x.toFixed(9))).toEqual([-2, 7, 9, 1, 3]);
  });
  it('a colour function full of numpy is defined but never run', () => {
    const r = importPyCad(`import sand3d as s3d
import numpy as np
def stripes(marks=()):
    wood = np.array([0.6, 0.45, 0.3])
    def color(x, y, z, n):
        up = np.clip(n[2], 0, 1)
        shade = wood * (0.7 + 0.3 * up)[..., None]
        band = np.zeros_like(z, dtype=bool)
        for m in marks:
            band = band | (np.abs(z - m) < 2)
        return np.where(band[..., None], shade * 0.5, shade)
    return color
b = s3d.box("B", 40, 20, 5)
s3d.material(b, "oak", color=stripes((1, 2)))
`);
    expect(r.report.skipped).toEqual([]);
  });
  it('dictionaries, string methods, sets, star unpacking, closures, generator expressions, any/all, min with a key', () => {
    const v = vals(`d = {"a": 1, "b": 2}
d["c"] = 3
A = d["c"] + d.get("z", 10) + len(d)
B = len("left_rail".replace("left", "right"))
first, *rest = [1, 2, 3, 4]
C2 = first + len(rest)
D = len({1, 2, 2, 3})
def outer(k):
    def inner(x):
        return x * k
    return inner
E = outer(3)(4)
F = sum(x * x for x in range(4))
G = 1 if any(x > 2 for x in [1, 3]) and all(x > 0 for x in [1, 3]) else 0
H = min([5, 1, 4], key=lambda x: -x)
sq = {k: k * k for k in range(3)}
I = sq[2]
J = (6 | 1) + (True | False)
xs = [0, 0]
xs[1] += 5
K = xs[1]
`);
    expect([v.A, v.B, v.C2, v.D, v.E, v.F, v.G, v.H, v.I, v.J, v.K]).toEqual([3 + 10 + 3, 10, 4, 3, 12, 14, 1, 5, 4, 8, 5]);
  });
  it('a frame origin has x, y and z', () => {
    const v = vals('f = s3d.Frame((4, 5, 6))\nX = f.origin.x\nZ = f.origin.z\n');
    expect([v.X, v.Z]).toEqual([4, 6]);
  });
  it('raise is a skip with its message and line', () => {
    const r = importPyCad('import sand3d as s3d\nb = s3d.box("B", 4, 4, 4)\nif True:\n    raise ValueError("too thin")\n');
    expect(r.report.skipped.join(' ')).toMatch(/line 4: the program raises an error here: too thin/);
  });
  it('a mirrored copy of a placed shape is its image: the origin and the turn reflected, an outline flipped in x', () => {
    const r = importPyCad('import sand3d as s3d\na = s3d.at(s3d.extrude("L", s3d.poly([(0, 0), (20, 0), (20, 5), (0, 5)]), 4), x=30, rz=30)\nb = s3d.transform(s3d.copy(a), mirror="x")\ns3d.join(a, b)\n');
    expect(r.report.skipped).toEqual([]);
    const planes = (r.part.features as Array<Record<string, any>>).filter((f) => f.type === 'plane');
    expect(planes).toHaveLength(2);
    expect(planes[1].origin).toEqual([-30, 0, 0]);
    expect(planes[1].xDir.map((v: number) => +v.toFixed(6))).toEqual([0.866025, -0.5, 0]);   // the reflected x, turned back so the frame stays right-handed (the outline is flipped instead)
    expect(importPyCad('import sand3d as s3d\na = s3d.box("A", 4, 4, 4)\ns3d.transform(s3d.copy(a), mirror="q")\n').report.skipped.join(' ')).toMatch(/mirror across 'q'/);
    expect(importPyCad('import sand3d as s3d\na = s3d.revolve("R", s3d.poly([(1, 0), (4, 0), (4, 3)]), 90)\ns3d.transform(s3d.copy(a), mirror="x")\n').report.skipped).toEqual([]);
  });
});

const feats = (r: { part: Record<string, unknown> }): Array<Record<string, any>> => r.part.features as Array<Record<string, any>>;
describe('pycad: the organic verbs', () => {
  it('a loft through stations: an ellipse per station, a point where the station has no size', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.loft("petal", s3d.station(0, 2, 6), s3d.station(20, 3, 12, x=4), s3d.station(30, 0, 0, x=5), tip="sharp")\n');
    expect(r.report.skipped).toEqual([]);
    const f = feats(r), loft = f.find((x) => x.type === 'loft')!;
    expect(loft.sketches).toHaveLength(3);
    const sk = (id: string) => f.find((x) => x.id === id)!;
    expect(sk(loft.sketches[0]).entities.map((e: any) => e.type)).toEqual(['ellipse']);
    expect(sk(loft.sketches[2]).entities.map((e: any) => e.type)).toEqual(['point']);
    expect(r.report.notes.join(' ')).toMatch(/built as ellipses/);
  });
  it('a superellipse station is a closed spline, a large n a rectangle; a loft that follows a straight path is as written', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.loft("s", s3d.station(0, 40, 30, n=4), s3d.station(30, 40, 30, n=40))\n');
    const f = feats(r), loft = f.find((x) => x.type === 'loft')!;
    const sk = (id: string) => f.find((x) => x.id === id)!;
    expect(sk(loft.sketches[0]).entities).toMatchObject([{ type: 'spline', closed: true }]);
    expect(sk(loft.sketches[0]).entities[0].pts).toHaveLength(24);
    expect(sk(loft.sketches[1]).entities.map((e: any) => e.type)).toEqual(['line', 'line', 'line', 'line']);
    const fo = importPyCad('import sand3d as s3d\ns3d.loft("s", s3d.station(0, 4, 3), s3d.station(30, 4, 3), follow=True)\n');
    expect(fo.report.skipped).toEqual([]);
    expect(feats(fo).filter((x) => x.type === 'loft')).toHaveLength(1);
  });
  it('a wire with a diameter law is a loft through circles square to its path, ending in points where the diameter is 0', () => {
    const r = importPyCad('import sand3d as s3d\npath = s3d.spline([(0, 0, 0), (50, 0, 20), (100, 0, 0)])\ns3d.wire("root", path, d=[(0, 0), (0.05, 8), (0.95, 8), (1, 0)], tip="sharp")\n');
    expect(r.report.skipped).toEqual([]);
    const f = feats(r), loft = f.find((x) => x.type === 'loft')!;
    const sk = (id: string) => f.find((x) => x.id === id)!;
    expect(sk(loft.sketches[0]).entities.map((e: any) => e.type)).toEqual(['point']);
    expect(sk(loft.sketches[loft.sketches.length - 1]).entities.map((e: any) => e.type)).toEqual(['point']);
    // the section half way along sits at the top of the arch, square to it (its plane's normal is along x there)
    // (its normal is along x exactly, so it is the right plane moved by 50)
    const pl = f.find((x) => x.type === 'plane' && x.mode === 'offset' && x.base.id === 'right')!;
    expect(Number(pl.offset.slice(1))).toBeCloseTo(50, 3);
    const mid = f.find((x) => x.type === 'sketch' && x.plane.id === pl.id)!;
    expect(mid.entities[0]).toMatchObject({ type: 'circle', r: 4 });
  });
  it('a wire along a flat closed loop is two halves joined into one ring body; a wire along a list of points with a sharp corner is a straight piece between each two and a ball in the corner; with gentle corners it is one smooth sweep', () => {
    const r = importPyCad('import sand3d as s3d\ndef knot():\n    ring = s3d.wire("turn", s3d.spline([(0, -5, 0), (0, 0, 5), (0, 5, 0), (0, 0, -5)], loop=True), 2)\n    ring = s3d.at(ring, x=3)\n    s3d.material(ring, "fabric")\n    cinch = s3d.wire("cinch", [(-4, -6, -4), (4, -6, 4)], 1.5)\n    return s3d.group("knot", ring, cinch)\ns3d.assembly("a", knot())\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).toMatch(/closed loop is made as two open sweeps joined/);
    const part = feats(r).find((x) => x.type === 'insertPart')!;
    const sweeps = part.part.features.filter((x: any) => x.type === 'sweep');
    expect(sweeps).toHaveLength(3);
    // shapes the program did not join are bodies of their own: the kernel is not asked to unite each with all the ones before
    expect(sweeps.map((x: any) => x.op)).toEqual(['newBody', 'newBody', 'newBody']);
    // the second half is united with the first: one ring body
    expect(part.part.features.filter((x: any) => x.type === 'combine' && x.op === 'union' && x.target?.body === 'turn #1')).toHaveLength(1);
    // the two halves share their end points: the ring is closed (moved by x = 3 with the at())
    const paths = part.part.features.filter((x: any) => x.type === 'sketch3d').slice(0, 2).map((x: any) => x.points.filter((q: any) => /^q/.test(q.id)));
    const end = (q: any) => [q.x, q.y, q.z];
    expect(end(paths[0][paths[0].length - 1])).toEqual(end(paths[1][0]));
    expect(end(paths[1][paths[1].length - 1])).toEqual(end(paths[0][0]));
    expect(paths[0][0]).toMatchObject({ x: 3, y: -5, z: 0 });
    const law = importPyCad('import sand3d as s3d\ns3d.box("b", 1, 1, 1)\ns3d.wire("t", s3d.spline([(0, -5, 0), (0, 0, 5), (0, 5, 0), (0, 0, -5)], loop=True), d=[(0, 1), (1, 2)])\n');
    expect(law.report.skipped.join(' ')).toMatch(/closed loop with a changing diameter/);
    const poly = importPyCad('import sand3d as s3d\ns3d.wire("w", [(0, 0, 0), (0, 0, 10), (10, 0, 10)], 2)\n');
    // (the kernel's sweep along straight pieces with corners often fails to join its pieces)
    expect(feats(poly).filter((x) => x.type === 'sketch3d').map((x) => x.entities.map((e: any) => e.type).join())).toEqual(['line', 'line']);
    expect(feats(poly).filter((x) => x.type === 'sweep')).toHaveLength(2);
    expect(feats(poly).filter((x) => x.type === 'sphere').map((x) => [x.center, x.radius])).toEqual([[[0, 0, 10], 1]]);
    expect(poly.report.notes.join(' ')).toMatch(/a ball in each corner/);
    const gentle = importPyCad('import sand3d as s3d\ns3d.wire("w", [(0, 0, 0), (0, 1, 10), (0, 3, 20), (0, 6, 30)], 2)\n');
    expect(feats(gentle).filter((x) => x.type === 'sweep')).toHaveLength(1);
    expect(feats(gentle).find((x) => x.type === 'sketch3d')!.entities.map((e: any) => e.type)).toEqual(['spline', 'line']);
    expect(gentle.report.notes.join(' ')).toMatch(/30 degrees or less is swept along a smooth curve/);
  });
  it('bend is skipped with its reason, once per line, and the shape is built straight; displace too; noise is a smooth field from -1 to 1', () => {
    const r = importPyCad('import sand3d as s3d\nposts = []\nfor a in (0.5, -1.2, 0.8):\n    p = s3d.bend(s3d.cylinder("p", 10, 100), a, axis="+Z", toward="+X")\n    p = s3d.displace(p, 2, 10, seed=1)\n    posts.append(s3d.at(p, x=a * 100))\nh = 10 + s3d.noise(1, 2, 3, seed=4)\nb = s3d.box("B", h, h, h)\ns3d.join(b, posts)\n');
    expect(r.report.skipped).toEqual([
      'line 4: bend() was not made (the kernel has no bend): the shape is built straight (3 times, up to 1.2 degrees)',
      'line 5: displace() was not made (the kernel cannot displace a surface by noise): the shape is built without it (3 times)',
    ]);
    expect(feats(r).filter((x) => x.type === 'extrude')).toHaveLength(4);
    expect(r.report.notes.join(' ')).toMatch(/noise\(\) is a smooth field of the importer's own/);
    const n = vals('a = s3d.noise(1.3, 2.7, 3.1, seed=4)\nb = s3d.noise(1.3, 2.7, 3.1, seed=4)\nc = s3d.noise(1.3, 2.7, 3.1, seed=5)\nd = s3d.noise(1, 2, 3, seed=4)\n');
    expect(n.a).toBe(n.b);
    expect(n.a).not.toBe(n.c);
    expect(Math.abs(n.a)).toBeLessThanOrEqual(1);
    expect(Math.abs(n.a)).toBeGreaterThan(0);
    expect(n.d).toBe(0);   // gradient noise is 0 on its grid
  });
  it('vary and jitter are the same every time and stay within their spread', () => {
    const src = 'import sand3d as s3d\nv = s3d.vary(10, 2, 5, seed=3)\nA = min(v)\nB = max(v)\nN = len(v)\nf = s3d.ring(4, 10, start=12).jitter(rz=13, seed=2)\nX = f[0].origin.x\n';
    const a = vals(src.replace('import sand3d as s3d\n', '')), b = vals(src.replace('import sand3d as s3d\n', ''));
    expect(a).toEqual(b);
    expect(a.N).toBe(5);
    expect(a.A).toBeGreaterThanOrEqual(8);
    expect(a.B).toBeLessThanOrEqual(12);
    expect(a.X).toBeCloseTo(10 * Math.cos((12 * Math.PI) / 180), 6);   // jitter turns the frames, it does not move them here
    expect(importPyCad(src).report.notes.join(' ')).toMatch(/differ from Sand3D/);
  });
  it('Frames, along by count, snap onto a box top, scatter on it', () => {
    const r = importPyCad(`import sand3d as s3d
def build():
    ground = s3d.box("ground", 100, 100, 10)
    spots = s3d.snap(ground, [(10, 20, 50), (-30, 5, 50)], direction="-Z")
    rocks = [s3d.at(s3d.sphere("rock", 6), on=f) for f in spots]
    beads = s3d.at(s3d.box("bead", 2, 2, 2), on=s3d.along([(0, 0, 20), (40, 0, 20)], count=5))
    posts = s3d.at(s3d.cylinder("post", 2, 8), on=s3d.Frames([s3d.Frame((x, 40, 10)) for x in (-40, 40)]))
    weeds = [s3d.at(s3d.sphere("weed", 3), on=f) for f in s3d.scatter(10, ground, seed=1)]
    return s3d.assembly("yard", ground, s3d.group("rocks", rocks), s3d.group("beads", beads), s3d.group("posts", posts), s3d.group("weeds", weeds))
build()
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((x) => x.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['ground', 'rocks', 'beads', 'posts', 'weeds']);
    // ten places on the box, each on one of its faces
    const weeds = parts[4].part.features.filter((x: any) => x.type === 'sphere');
    expect(weeds).toHaveLength(10);
    for (const w of weeds) { expect(Math.abs(w.center[0])).toBeLessThanOrEqual(51.5 + 1e-6); expect(w.center[2]).toBeGreaterThanOrEqual(-1.5 - 1e-6); expect(w.center[2]).toBeLessThanOrEqual(11.5 + 1e-6); }
    expect(r.report.notes.join(' ')).toMatch(/scatter\(\) places are random points/);
    const rocks = parts[1].part.features.filter((x: any) => x.type === 'sphere');
    expect(rocks.map((x: any) => x.center)).toEqual([[10, 20, 13], [-30, 5, 13]]);
    expect(parts[2].part.features.filter((x: any) => x.type === 'extrude')).toHaveLength(5);
    expect(importPyCad('import sand3d as s3d\nb = s3d.box("g", 10, 10, 1)\ns3d.snap(b, [(50, 50, 9)], direction="-Z")\n').report.skipped.join(' ')).toMatch(/missed the shapes/);
    // with no direction, each point goes to the nearest point of the shapes (as Sand3D's snap does): beside the box, its corner; above it, its top
    const near = importPyCad('import sand3d as s3d\nb = s3d.box("g", 10, 10, 1)\nh = s3d.snap(b, [(50, 50, 9), (0, 0, 9)])\nX = h[0].origin.x\nY = h[0].origin.y\nZ = h[0].origin.z\nZ2 = h[1].origin.z\n');
    expect(near.report.skipped).toEqual([]);
    const nv = Object.fromEntries((near.part.variables as Array<{ name: string; expr: string }>).map((v) => [v.name, Number(v.expr)]));
    expect(nv).toEqual({ X: 5, Y: 5, Z: 1, Z2: 1 });
  });
  it('snap drops points onto a lofted ground, a turned box, a revolved shape and a group of shapes', () => {
    const z = (src: string): number[] => {
      const r = importPyCad('import sand3d as s3d\n' + src + 'out = [s3d.at(s3d.sphere("m", 2), on=s3d.Frame(h.origin)) for h in hits]\ns3d.assembly("a", s3d.group("marks", out))\n');
      expect(r.report.skipped).toEqual([]);
      return feats(r)[0].part.features.filter((x: any) => x.type === 'sphere').map((x: any) => x.center[2] - 1);
    };
    // a mound: the flat top inside the top outline, the sloping side outside it (between the heights of the two sections)
    const mound = 'g = s3d.loft("mound", s3d.station(0, 200, 200, n=3), s3d.station(40, 100, 100, n=3))\n';
    const [top, side] = z(mound + 'hits = s3d.snap(g, [(10, 5, 500), (70, 0, 500)], direction="-Z")\n');
    expect(top).toBeCloseTo(40, 6);
    expect(side).toBeGreaterThan(5);
    expect(side).toBeLessThan(35);
    // a box turned 45 degrees about y through the middle of its base: straight down from above that middle is its side, half a diagonal up
    const [edge] = z('b = s3d.at(s3d.box("b", 20, 20, 20), ry=45)\nhits = s3d.snap(b, [(0, 0, 100)], direction="-Z")\n');
    expect(edge).toBeCloseTo(10 * Math.SQRT2, 6);
    // a cone, a cylinder in a group lifted by 5, and a list of the two
    const [cone] = z('c = s3d.cone("c", 40, 30)\nhits = s3d.snap(c, [(10, 0, 100)], direction="-Z")\n');
    expect(cone).toBeCloseTo(15, 0);
    const [a, b2] = z('c = s3d.cone("c", 40, 30)\ng = s3d.at(s3d.group("g", s3d.at(s3d.cylinder("p", 10, 50), x=100)), z=5)\nhits = s3d.snap([c, [g]], [(0, 0, 100), (100, 0, 100)], direction="-Z")\n');
    expect(a).toBeCloseTo(30, 0);
    expect(b2).toBeCloseTo(55, 6);
    // from the side, along a vector
    const r = importPyCad('import sand3d as s3d\nb = s3d.box("b", 20, 20, 20)\nh = s3d.snap(b, [(-50, 0, 5)], direction=(1, 0, 0))[0]\nX = h.origin.x\nNX = h.normal.x\n');
    const vars = Object.fromEntries((r.part.variables as Array<{ name: string; expr: string }>).map((v) => [v.name, Number(v.expr)]));
    expect(vars).toMatchObject({ X: -10, NX: -1 });
  });
  it('a snap that cannot be worked out, or misses, leaves a placeholder and the program goes on', () => {
    // a point beside the ground, read without a check: the point as it was given is used and the rest is built
    const r = importPyCad(`import sand3d as s3d
def build():
    ground = s3d.loft("ground", s3d.station(0, 100, 100), s3d.station(10, 90, 90))
    hit = s3d.snap(ground, [(500, 0, 80)], direction="-Z")[0]
    post = s3d.at(s3d.group("post", s3d.cylinder("p", 4, 20)), on=s3d.Frame(hit.origin))
    hits = s3d.snap(ground, [(500, 0, 80)], direction="-Z")
    extra = s3d.at(s3d.box("extra", 1, 1, 1), on=hits[0]) if hits else s3d.box("none", 2, 2, 2)
    return s3d.assembly("yard", ground, post, extra, s3d.box("after", 5, 5, 5))
build()
`);
    expect(r.report.skipped).toEqual([
      'line 4: snap(): a point missed the shapes and was left out',
      'line 4: a snap point that missed the shapes is read here: the point as it was given is used, as a placeholder',
      'line 6: snap(): a point missed the shapes and was left out',
    ]);
    const parts = feats(r).filter((x) => x.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['ground', 'post', 'none', 'after']);
    expect(parts[1].place.o).toEqual([500, 0, 80]);
    // a direction that is not one, and a target that could not be made: every point stays where it was given
    const d = importPyCad('import sand3d as s3d\nb = s3d.box("b", 20, 20, 20)\nh = s3d.snap(b, [(1, 2, 50)], direction="down")[0]\nZ = h.origin.z\ns3d.at(s3d.box("c", 2, 2, 2), on=h)\n');
    expect(d.report.skipped).toEqual(['line 3: snap() was not worked out (the direction down is not an axis or a vector): each point is left where it was given, as a placeholder']);
    expect((d.part.variables as Array<{ name: string; expr: string }>)[0]).toEqual({ name: 'Z', expr: '50' });
    const g = importPyCad('import sand3d as s3d\nbad = s3d.loft("bad", s3d.station(0, 5, 0), s3d.station(5, 5, 5))\nh = s3d.snap(bad, [(1, 2, 50)])[0]\nb = s3d.at(s3d.box("c", 2, 2, 2), on=h)\n');
    expect(g.report.skipped.join(' | ')).toMatch(/snap\(\) was not worked out \(none of the shapes to drop onto could be made or worked out\)/);
    expect(feats(g).filter((x) => x.type === 'extrude')).toHaveLength(1);
  });
  it('along with span and spin; a wire along an arc; a copy of a list; a scale that is not uniform is skipped and the shape kept', () => {
    const r = importPyCad(`import sand3d as s3d
path = s3d.spline([(0, 0, 0), (0, 0, 50), (0, 0, 100)])
sites = s3d.along(path, count=3, spin=90, span=(0.2, 0.8))
Z0 = sites[0].origin.z
Z2 = sites[2].origin.z
D = sites[0].x[0] * sites[1].x[0] + sites[0].x[1] * sites[1].x[1]
ring = s3d.wire("ring", s3d.arc(r=50, start=0, end=180), 4)
s3d.scale(ring, (1, 1, 0.4))
pair = s3d.at(s3d.box("b", 2, 2, 2), on=s3d.grid(2, 1, 10))
twins = s3d.transform(s3d.copy(pair), mirror="y")
s3d.join(ring, pair, twins)
`);
    const v = Object.fromEntries((r.part.variables as Array<{ name: string; expr: string }>).map((q) => [q.name, Number(q.expr)]));
    expect(v.Z0).toBeCloseTo(20, 6);
    expect(v.Z2).toBeCloseTo(80, 6);
    expect(v.D).toBeCloseTo(0, 6);   // a quarter turn from one frame to the next
    expect(r.report.skipped).toEqual(['line 8: scale() by (1, 1, 0.4) was not made (a scale that differs by direction is made for balls, hulls, boxes, lofts through stations, and turned shapes scaled the same both ways across their axis): the shape is built at its own size']);
    const sk3 = feats(r).find((x) => x.type === 'sketch3d')!;
    const q = sk3.points.filter((p: any) => /^q/.test(p.id));
    expect(q).toHaveLength(13);
    expect(q[6]).toMatchObject({ x: 0, y: 50, z: 0 });
    expect(feats(r).filter((x) => x.type === 'extrude')).toHaveLength(4);
  });
  it('a station inside facets(12) or fewer is a polygon of that many sides; outside it, and in a finer block, it stays smooth', () => {
    const r = importPyCad(`import sand3d as s3d
with s3d.facets(8, smooth=True):
    leaf = s3d.loft("leaf", s3d.station(0, 0, 0), s3d.station(10, 20, 4), s3d.station(30, 0, 0))
    with s3d.facets(32):
        trunk = s3d.loft("trunk", s3d.station(0, 20, 20), s3d.station(30, 10, 10))
    again = s3d.loft("again", s3d.station(0, 6, 6, n=3), s3d.station(5, 6, 6, n=3))
after = s3d.loft("after", s3d.station(0, 20, 4), s3d.station(30, 10, 4))
s3d.join(leaf, trunk, again, after)
`);
    const f = feats(r), sk = (id: string) => f.find((x) => x.id === id)!;
    const lofts = f.filter((x) => x.type === 'loft');
    const kinds = lofts.map((l) => sk(l.sketches[1]).entities.map((e: any) => e.type).join(','));
    expect(kinds[0]).toBe(Array(8).fill('line').join(','));
    expect(kinds[1]).toBe('circle');
    expect(kinds[2]).toBe(Array(8).fill('line').join(','));
    expect(kinds[3]).toBe('ellipse');
    // the polygon's corners are on the outline: the first at the end of the width
    expect(sk(lofts[0].sketches[1]).points.some((p: any) => Math.abs(p.x - 10) < 1e-9 && Math.abs(p.y) < 1e-9)).toBe(true);
    expect(r.report.notes.join(' ')).toMatch(/drawn with that many flat sides/);
  });
  it('an assembly turned after it is made turns every part; a group of more than 60 shapes becomes several parts', () => {
    const r = importPyCad(`import sand3d as s3d
def build():
    a = s3d.at(s3d.group("a", s3d.box("b", 10, 10, 10)), x=100)
    many = s3d.group("many", [s3d.at(s3d.box("m", 1, 1, 1), x=3 * i) for i in range(130)])
    return s3d.transform(s3d.assembly("yard", a, many), rz=180)
build()
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((x) => x.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['a', 'many', 'many_2', 'many_3']);
    expect(parts[0].place.o.map((c: number) => Math.round(c))).toEqual([-100, 0, 0]);
    expect(parts.slice(1).map((p) => p.part.features.filter((x: any) => x.type === 'extrude').length)).toEqual([60, 60, 10]);
    expect(parts[1].place).toEqual(parts[3].place);
    expect(r.report.notes.join(' ')).toMatch(/1 group\(s\) of more than 60 shapes/);
  });
  it('scale is uniform about the shape\'s origin, at(scale=) too; a colour field is read once, at the middle of the shape', () => {
    const r = importPyCad('import sand3d as s3d\nb = s3d.scale(s3d.box("B", 10, 20, 5), 2)\ns3d.material(b, "oak", color=lambda x, y, z, n: (1, 0, 0))\n');
    const f = feats(r);
    expect(f.find((x) => x.type === 'extrude')!.depth).toBe('=10');
    expect(r.report.notes.join(' ')).toMatch(/colour given as a function/);
    expect((r.part.faceAppearance as Record<string, { color: string }>)['F2.*'].color).toBe('#ff0000');
    // numpy masks, where and stack work on the one point the field is read at (x = y = 0, z half the height; the normal up)
    const np = importPyCad('import sand3d as s3d\nimport numpy as np\nb = s3d.box("B", 10, 20, 8)\ndef f(x, y, z, n):\n    top = n[2] > 0.5\n    return np.where((z > 3)[:, None] & top, np.array([0.2, 0.4, 0.6]), np.stack((0 * x, 0 * x, 1 + 0 * x), axis=-1))\ns3d.material(b, "oak", color=f)\n');
    expect((np.part.faceAppearance as Record<string, { color: string }>)['F2.*'].color).toBe('#336699');
    // a field the importer cannot read leaves the colour of the material
    const bad = importPyCad('import sand3d as s3d\nimport numpy as np\nb = s3d.box("B", 10, 20, 8)\ns3d.material(b, "oak", color=lambda x, y, z: np.fft.fft(x))\n');
    expect((bad.part.faceAppearance as Record<string, { color: string }>)['F2.*'].color).toBe('#8a5a2b');
    expect(bad.report.notes.join(' ')).toMatch(/could not be read/);
    const t = importPyCad('import sand3d as s3d\ns3d.at(s3d.sphere("s", 10), scale=1.5)\n');
    expect(feats(t)[0].radius).toBe(7.5);
  });
});

describe('pycad: hulls, shells and the other verbs of the larger organic programs', () => {
  const PRE = 'import sand3d as s3d\n';
  const steps = (r: { part: Record<string, unknown> }) => feats(r).filter((x) => x.type === 'importStep');
  const count = (text: string, word: string): number => text.split(word).length - 1;
  it('hull is the convex solid through its points, handed to the kernel as STEP text of flat faces', () => {
    const r = importPyCad(PRE + 's3d.hull("roof", [(-10, -10, 0), (10, -10, 0), (10, 10, 0), (-10, 10, 0), (0, 0, 15), (0, 0, 5)])\n');
    const f = steps(r);
    expect(f).toHaveLength(1);
    // the square base is one face, the point inside is not a corner
    expect(count(f[0].step, 'ADVANCED_FACE')).toBe(5);
    expect(count(f[0].step, 'VERTEX_POINT')).toBe(5);
    expect(count(f[0].step, 'MANIFOLD_SOLID_BREP')).toBe(1);
    const flat = importPyCad(PRE + 's3d.box("b", 1, 1, 1)\ns3d.hull("h", [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0)])\n');
    expect(flat.report.skipped.join(' ')).toMatch(/hull\(\): a hull through points that all lie in one plane/);
  });
  it('faceted shapes that follow each other share one import feature per colour; one cut from a shape is a body cut from that shape\'s body', () => {
    const r = importPyCad(PRE + `stone = s3d.hull("stone", [(0, 0, 0), (4, 0, 0), (0, 4, 0), (0, 0, 4)])
s3d.material(stone, "rock", color="#778899")
stones = s3d.at(stone, on=s3d.grid(3, 1, 10))
red = s3d.at(s3d.hull("red", [(0, 0, 0), (4, 0, 0), (0, 4, 0), (0, 0, 4)]), y=20)
s3d.material(red, "rock", color="#aa0000")
beam = s3d.at(s3d.box("beam", 10, 10, 40), y=50)
chip = s3d.at(s3d.hull("chip", [(3, 3, 10), (6, 3, 10), (3, 6, 10), (6, 6, 30), (6, 6, 10)]), y=50)
beam = s3d.cut(beam, chip)
s3d.assembly("a", s3d.group("stones", stones, red), beam)
`);
    expect(r.report.skipped).toEqual([]);
    const [g, b] = feats(r).filter((x) => x.type === 'insertPart').map((x) => x.part.features as Array<Record<string, any>>);
    expect(g.map((x) => x.type)).toEqual(['importStep', 'importStep']);
    expect(count(g[0].step, 'MANIFOLD_SOLID_BREP')).toBe(3);
    expect(count(g[1].step, 'MANIFOLD_SOLID_BREP')).toBe(1);
    expect(b.map((x) => x.type)).toEqual(['sketch', 'extrude', 'importStep', 'combine']);
    const comb = b[3];
    expect(comb.op).toBe('cut');
    expect(comb.target).toEqual({ body: b[1].body });
    expect(comb.tools).toEqual([{ body: b[2].body }]);
    expect(b[1].body).toBeTruthy();
    expect(Object.values(r.part.faceAppearance as Record<string, { color: string }>).map((x) => x.color).sort()).toEqual(['#778899', '#aa0000']);
  });
  it('facets as a statement holds for the rest of the program: a cylinder is a prism, a cone a pyramid, a ball of flat faces', () => {
    const r = importPyCad(PRE + 's3d.facets(6, smooth=False)\nc = s3d.cylinder("c", 10, 5)\nk = s3d.at(s3d.cone("k", 10, 8), x=20)\nb = s3d.at(s3d.sphere("b", 10), x=40)\nt = s3d.at(s3d.cone("t", 10, 8, d2=4), x=60)\ns3d.assembly("a", c, k, b, t)\n');
    const parts = feats(r).filter((x) => x.type === 'insertPart').map((x) => x.part.features as Array<Record<string, any>>);
    expect(parts[0].find((x) => x.type === 'sketch')!.entities.map((e: any) => e.type)).toEqual(Array(6).fill('line'));
    expect(count(parts[1][0].step, 'ADVANCED_FACE')).toBe(7);
    expect(count(parts[2][0].step, 'ADVANCED_FACE')).toBe(18);
    expect(count(parts[3][0].step, 'ADVANCED_FACE')).toBe(8);
    expect(r.report.notes.join(' ')).toMatch(/drawn with that many flat sides/);
  });
  it('shell(open="top") of a turned shape and of a straight one is the shape minus its inside; any other shell is left solid with its reason', () => {
    const r = importPyCad(PRE + 'pot = s3d.shell(s3d.revolve("pot", s3d.poly([(0, 0), (10, 0), (10, 20), (0, 20)])), 2, open="top")\ns3d.assembly("a", pot)\n');
    const p = feats(r)[0].part.features as Array<Record<string, any>>;
    expect(p.filter((x) => x.type === 'revolve').map((x) => x.op)).toEqual(['add', 'cut']);
    // the inside: the wall and the floor 2 in, the axis side where it was, the top side raised so the pot is open
    const inner = p.filter((x) => x.type === 'sketch')[1].points.filter((q: any) => /^p\d/.test(q.id)).map((q: any) => [Math.abs(q.x), Math.abs(q.y)]);
    expect(inner).toEqual(expect.arrayContaining([[0, 2], [8, 2], [8, 21], [0, 21]]));
    expect(r.report.built).toContain('shell of pot');
    const t = importPyCad(PRE + 'tray = s3d.shell(s3d.extrude("tray", s3d.rect(40, 30), 10), 2, open="top")\ns3d.assembly("a", tray)\n');
    const q = feats(t)[0].part.features as Array<Record<string, any>>;
    expect(q.filter((x) => x.type === 'extrude').map((x) => [x.op, x.depth])).toEqual([['add', '=10'], ['cut', '=9']]);
    expect(q.find((x) => x.type === 'plane')!.offset).toBe('=2');
    expect(q.filter((x) => x.type === 'sketch')[1].points.filter((pt: any) => /^p\d/.test(pt.id)).map((pt: any) => [pt.x, pt.y])).toEqual([[-18, -13], [18, -13], [18, 13], [-18, 13]]);
    const closed = importPyCad(PRE + 'b = s3d.shell(s3d.box("b", 10, 10, 10), 1)\ns3d.assembly("a", b)\n');
    // no opening: a closed hollow, the box minus a box a wall smaller on every side (the kernel keeps it as a void)
    expect(closed.report.skipped).toEqual([]);
    expect((feats(closed)[0].part.features as Array<Record<string, any>>).filter((x) => x.type === 'extrude').map((x) => [x.op, x.depth])).toEqual([['add', '=10'], ['cut', '=8']]);
  });
  it('offset grows or shrinks an outline: its sides move, its corners are where they meet', () => {
    const r = importPyCad(PRE + 'p = s3d.poly([(0, 0), (10, 0), (10, 6), (0, 6)])\ns3d.extrude("e", s3d.offset(p, -2), 3)\n');
    expect(feats(r)[0].points.filter((q: any) => /^p\d/.test(q.id)).map((q: any) => [q.x, q.y])).toEqual([[2, 2], [8, 2], [8, 4], [2, 4]]);
    const c = importPyCad(PRE + 's3d.extrude("e", s3d.offset(s3d.circle(10), 3), 3)\n');
    expect(feats(c)[0].entities[0].r).toBe(8);
    expect(importPyCad(PRE + 's3d.box("b", 1, 1, 1)\ns3d.extrude("e", s3d.offset(s3d.rect(4, 4), -3), 3)\n').report.skipped.join(' ')).toMatch(/an offset that leaves nothing of the outline/);
  });
  it('bbox is the frame on a side of the box round a shape or a group; face of a turned shape; local takes x, y, z by name', () => {
    const v = vals(`c = s3d.at(s3d.cylinder("c", 10, 30), x=5, z=7)
T = s3d.bbox(c, "+Z").origin.z
B = s3d.bbox(c, "-Z").origin.z
X = s3d.bbox(c, "+X").origin.x
XZ = s3d.bbox(c, "+X").origin.z
NX = s3d.bbox(c, "+X").normal.x
g = s3d.group("g", c, s3d.at(s3d.box("b", 2, 2, 2), x=-20))
GX = s3d.bbox(g, "-X+Z").origin.x
GZ = s3d.bbox(g, "-X+Z").origin.z
r = s3d.at(s3d.revolve("r", s3d.poly([(0, 0), (4, 0), (6, 9), (0, 9)])), z=100)
F = r.face("top").origin.z
L = s3d.local(r, z=5).origin.z
LX = s3d.local(r, x=3).origin.x
`);
    expect([v.T, v.B, v.X, v.XZ, v.NX]).toEqual([37, 7, 10, 22, 1]);
    expect([v.GX, v.GZ]).toEqual([-21, 37]);
    expect([v.F, v.L, v.LX]).toEqual([109, 105, 3]);
  });
  it('at(anchor=) puts the named point of the box round the shape at the place; lay seats a piece on a surface along its own z', () => {
    const v = vals(`h = s3d.hull("h", [(1, 1, 3), (5, 1, 3), (1, 5, 3), (1, 1, 9)])
h = s3d.at(h, x=100, z=50, anchor="-Z")
LO = s3d.bbox(h, "-Z").origin.z
CX = s3d.bbox(h, "-Z").origin.x
ground = s3d.box("ground", 100, 100, 12)
leaf = s3d.lay(s3d.at(s3d.box("leaf", 4, 4, 1), x=10, y=5, z=80), ground)
LZ = s3d.bbox(leaf, "-Z").origin.z
`);
    expect(v.LO).toBeCloseTo(50, 9);
    expect(v.CX).toBeCloseTo(100, 9);
    expect(v.LZ).toBeCloseTo(12, 9);
  });
  it('scatter in or on an ellipsoid; the top edge of a straight shape is a closed path along() spreads frames round', () => {
    const v = vals(`pts = s3d.scatter(40, (20, 10, 6), surface=True, seed=3)
R = max((f.origin.x / 10) ** 2 + (f.origin.y / 5) ** 2 + (f.origin.z / 3) ** 2 for f in pts)
r = min((f.origin.x / 10) ** 2 + (f.origin.y / 5) ** 2 + (f.origin.z / 3) ** 2 for f in pts)
N = len(pts)
inside = s3d.scatter(40, (20, 10, 6), seed=3)
I = max((f.origin.x / 10) ** 2 + (f.origin.y / 5) ** 2 + (f.origin.z / 3) ** 2 for f in inside)
b = s3d.at(s3d.box("b", 10, 20, 5), z=1)
fr = s3d.along(b.edge("top"), count=4)
M = len(fr)
Z = fr[2].origin.z
X0 = fr[0].origin.x
X2 = fr[2].origin.x
`);
    expect(v.N).toBe(40);
    expect(v.R).toBeCloseTo(1, 8);   // plain numbers are folded, so the points carry the last digits rounded
    expect(v.r).toBeCloseTo(1, 8);
    expect(v.I).toBeLessThan(1);
    // four frames a quarter of the way round each: the first on the first corner, the third on the corner across
    expect([v.M, v.Z, v.X0, v.X2]).toEqual([4, 6, -5, 5]);
  });
  it('scatter on a straight shape with a straight hole cut in it finds the floor and the walls of the hole, facing into it', () => {
    const v = vals(`m = s3d.box("m", 100, 100, 50)
hole = s3d.at(s3d.box("hole", 60, 60, 80), z=20)
m = s3d.cut(m, hole)
pts = s3d.scatter(600, m, seed=1)
floor = [f for f in pts if abs(f.origin.z - 20) < 1e-6 and f.normal.z > 0.9]
walls = [f for f in pts if 20.5 < f.origin.z < 49.5 and abs(f.origin.x) < 30.5 and abs(f.origin.y) < 30.5]
inward = [f for f in walls if f.origin.x * f.normal.x + f.origin.y * f.normal.y < 0]
lid = [f for f in pts if abs(f.origin.z - 50) < 1e-6 and abs(f.origin.x) < 29 and abs(f.origin.y) < 29]
F = len(floor)
W = len(walls)
I = len(inward)
T = len(lid)
`);
    expect(v.F).toBeGreaterThan(20);
    expect(v.W).toBeGreaterThan(40);
    expect(v.I).toBe(v.W);   // every place on a wall of the hole looks into the hole
    expect(v.T).toBe(0);     // and none is on the part of the top the hole took away
  });
  it('tufts are thin solid spikes rooted on their sites; branches gives axes to make wires of, and their tips', () => {
    const r = importPyCad(PRE + `grass = s3d.tufts("grass", s3d.grid(3, 2, 50, 50), height=30, width=4, blades=5, lean=20, seed=1)
axes = s3d.branches(100, 10, levels=2, children=3, angle=40, seed=2)
stems = [s3d.wire(a.name, a.path, a.d) for a in axes]
buds = s3d.at(s3d.sphere("bud", 6), on=axes.tips)
s3d.assembly("a", grass, s3d.group("shrub", stems, buds))
`);
    expect(r.report.skipped).toEqual([]);
    const [g, sh] = feats(r).filter((x) => x.type === 'insertPart').map((x) => x.part.features as Array<Record<string, any>>);
    expect(g.map((x) => x.type)).toEqual(['importStep']);
    expect(count(g[0].step, 'MANIFOLD_SOLID_BREP')).toBe(30);
    expect(count(g[0].step, 'ADVANCED_FACE')).toBe(180);
    // the trunk and three branches, each a loft from its base diameter to its tip; a bud on each of the three tips
    expect(sh.filter((x) => x.type === 'loft')).toHaveLength(4);
    expect(sh.filter((x) => x.type === 'loft').every((x) => x.sketches.length === 2)).toBe(true);
    expect(sh.filter((x) => x.type === 'sphere')).toHaveLength(3);
    expect(r.report.notes.join(' ')).toMatch(/tufts\(\) blades are thin three-sided spikes/);
    const none = importPyCad(PRE + 'b = s3d.box("b", 1, 1, 1)\ng = s3d.tufts("g", s3d.Frames([]), height=3, width=1)\ns3d.assembly("a", b, g)\n');
    expect(none.report.skipped).toEqual([]);
    expect(feats(none).filter((x) => x.type === 'insertPart')).toHaveLength(1);
  });
  it('a scale that differs by direction is made for a ball (flat faces), a hull, a box and a loft through stations', () => {
    const r = importPyCad(PRE + `ball = s3d.scale(s3d.sphere("ball", 10), (2, 1, 0.5))
box = s3d.at(s3d.scale(s3d.box("box", 10, 10, 10), (2, 1, 0.5)), x=40)
leaf = s3d.at(s3d.scale(s3d.loft("leaf", s3d.station(0, 4, 4), s3d.station(10, 6, 6, x=1)), (1, 2, 3)), x=80)
s3d.assembly("a", ball, box, leaf)
`);
    expect(r.report.skipped).toEqual([]);
    const [a, b, c] = feats(r).filter((x) => x.type === 'insertPart').map((x) => x.part.features as Array<Record<string, any>>);
    const zs = [...a[0].step.matchAll(/CARTESIAN_POINT\('',\(([-\d.]+),([-\d.]+),([-\d.]+)\)\)/g)].map((m: RegExpMatchArray) => m.slice(1, 4).map(Number));
    expect(Math.max(...zs.map((q) => q[0]))).toBeCloseTo(10, 6);
    expect(Math.max(...zs.map((q) => q[1]))).toBeCloseTo(5, 6);
    expect(Math.max(...zs.map((q) => q[2]))).toBeCloseTo(5, 6);
    expect(b.find((x) => x.type === 'extrude')!.depth).toBe('=5');
    const sk = c.filter((x) => x.type === 'sketch');
    expect(sk[0].entities[0].type).toBe('ellipse');
    expect(c.filter((x) => x.type === 'plane').map((x) => x.offset)).toEqual(['=30']);
  });
  it('numpy\'s random generator gives numbers in the range asked for; int reads a hexadecimal string', () => {
    const v = vals('import numpy as np\nT = np.random.default_rng(7).uniform(0.9, 1.1)\nH = int("7f", 16)\n');
    expect(v.T).toBeGreaterThanOrEqual(0.9);
    expect(v.T).toBeLessThanOrEqual(1.1);
    expect(v.H).toBe(127);
  });
  it('a program that would draw more triangles than the view holds is built lighter, a step at a time, and the report says so', () => {
    // 800 smooth leaves of five sections each: about 2 million triangles as written
    const src = PRE + 'leaf = s3d.loft("leaf", s3d.station(0, 0, 0), s3d.station(60, 100, 14), s3d.station(130, 150, 20), s3d.station(190, 75, 13), s3d.station(230, 0, 0))\ns3d.assembly("a", s3d.group("leaves", s3d.at(leaf, on=s3d.grid(40, 20, 300, 300))))\n';
    const asWritten = importPyCad(src, 'leaves.py', { light: 0 });
    expect(estimateTriangles(asWritten.part)).toBeGreaterThan(VIEW_TRIANGLES);
    const r = importPyCad(src, 'leaves.py');
    expect(r.report.triangles).toBeLessThan(VIEW_TRIANGLES);
    expect(estimateTriangles(r.part)).toBe(r.report.triangles);
    expect(r.report.lighter).toBe(2);
    expect(reportText(r.report)).toMatch(/made lighter \(step 2 of 3\)/);
    expect(r.report.notes[0]).toMatch(/^made lighter \(step 2 of 3\): as written the program would draw about \d\.\d million triangles, and the view fails on about 2 million/);
    const sketches = (feats(r)[0].part.features as Array<Record<string, any>>).filter((x) => x.type === 'sketch');
    expect(sketches[1].entities.map((e: any) => e.type)).toEqual(Array(8).fill('line'));
    // a small program is left as it is written
    const small = importPyCad(PRE + 's3d.loft("leaf", s3d.station(0, 0, 0), s3d.station(60, 100, 14), s3d.station(230, 0, 0))\n');
    expect(small.report.notes.join(' ')).not.toMatch(/made lighter/);
    expect(small.report.lighter).toBeUndefined();
    expect(feats(small).find((x) => x.type === 'sketch' && x.entities.some((e: any) => e.type === 'ellipse'))).toBeTruthy();
  });
  it('copies of a flat ring each join their own two halves (a copy keeps the batch number of the original: fifteen rings are fifteen joins, not one)', () => {
    const r = importPyCad(`import sand3d as s3d
ring = s3d.wire("turn", s3d.spline([(0, -40, 0), (0, -32, 50), (0, 0, 50), (0, 32, 50), (0, 40, 0), (0, 32, -50), (0, 0, -50), (0, -32, -50)], loop=True), 6)
s3d.assembly("a", s3d.group("lashing", s3d.at(ring, on=s3d.grid(15, px=7))))
`);
    const part = (r.part.features as Array<{ type: string; part: { features: any[] } }>).find((f) => f.type === 'insertPart')!.part;
    const joins = part.features.filter((f) => f.type === 'combine' && f.op === 'union');
    expect(part.features.filter((f) => f.type === 'sweep').length).toBe(30);
    expect(joins.length).toBe(15);
    expect(joins.every((j) => j.tools.length === 1)).toBe(true);
  });
});
