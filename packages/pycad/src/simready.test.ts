// Importer findings from the SimReady corpus, each reduced to a small program of its own (no kernel: the feature records are checked).
import { describe, expect, it } from 'vitest';
import { importPyCad } from './index';

const PRE = 'import sand3d as s3d\n';
type F = Record<string, any>;
const feats = (r: { part: Record<string, unknown> }): F[] => r.part.features as F[];
/** the plane of a sketch as a point and a normal in the world (offset planes of the standard ones, and frame planes) */
function planeOf(fs: F[], sketchId: string): { o: number[]; n: number[] } {
  const sk = fs.find((f) => f.id === sketchId)!;
  const STD: Record<string, number[]> = { front: [0, 0, 1], top: [0, 1, 0], right: [1, 0, 0] };
  const ref = sk.plane;
  if (ref.kind === 'std') return { o: [0, 0, 0], n: STD[ref.id] };
  const pl = fs.find((f) => f.id === ref.id)!;
  if (pl.mode === 'frame') return { o: pl.origin, n: [pl.xDir[1] * pl.yDir[2] - pl.xDir[2] * pl.yDir[1], pl.xDir[2] * pl.yDir[0] - pl.xDir[0] * pl.yDir[2], pl.xDir[0] * pl.yDir[1] - pl.xDir[1] * pl.yDir[0]] };
  const n = STD[pl.base.id].map((c) => (pl.flip ? -c : c)), d = Number(String(pl.offset).replace('=', ''));
  return { o: STD[pl.base.id].map((c) => c * d), n };
}

/** the world place of a point of a sketch (the builder's planes: a frame plane, or a standard plane, maybe offset and flipped) */
function worldPt(fs: F[], sketchId: string, q: { x: number; y: number }): number[] {
  const sk = fs.find((f) => f.id === sketchId)!, ref = sk.plane;
  const pl = ref.kind === 'feature' ? fs.find((f) => f.id === ref.id)! : { mode: 'offset', base: { id: ref.id }, offset: '=0' };
  if (pl.mode === 'frame') return [0, 1, 2].map((i) => pl.origin[i] + q.x * pl.xDir[i] + q.y * pl.yDir[i]);
  const P: Record<string, { x: number[]; y: number[]; ax: number }> = { front: { x: [1, 0, 0], y: [0, 1, 0], ax: 2 }, top: { x: [1, 0, 0], y: [0, 0, -1], ax: 1 }, right: { x: [0, 0, -1], y: [0, 1, 0], ax: 0 } };
  const b = P[pl.base.id], xP = pl.flip ? b.x.map((c) => -c) : b.x, off = Number(String(pl.offset).replace('=', ''));
  const out = [0, 1, 2].map((i) => q.x * xP[i] + q.y * b.y[i]);
  out[b.ax] = pl.flip ? -off : off;
  return out;
}

describe('pycad: a pocket or hole goes with the shape it was made on', () => {
  it('pocket() with no frame is cut from the top of the shape where it stood at the call, then moved with it by at()', () => {
    const r = importPyCad(PRE + `b = s3d.extrude("b", s3d.rect(w=40, d=40), h=10, both=True)
b = s3d.pocket(b, s3d.rect(w=10, d=10), depth=3)
b = s3d.at(b, on=s3d.Frame(origin=(100, 0, 50), normal=(1, 0, 0)))
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), p = fs.find((f) => f.name === 'Pocket')!;
    expect(p).toBeTruthy();
    const pl = planeOf(fs, p.sketch);
    // the top at the call (z = 5, facing +z) is now at x = 105, facing +x
    expect(pl.n.map((c) => Math.round(c))).toEqual([1, 0, 0]);
    expect(pl.o[0]).toBeCloseTo(105, 6);
  });
  it('a pocket of a shape that was not moved is cut from its top over the origin, as before', () => {
    const r = importPyCad(PRE + `b = s3d.box("b", 40, 40, 10)
b = s3d.pocket(b, s3d.rect(w=10, d=10), depth=3)
`);
    const fs = feats(r), p = fs.find((f) => f.name === 'Pocket')!;
    const pl = planeOf(fs, p.sketch);
    expect(pl.n).toEqual([0, 0, 1]);
    expect(pl.o[2]).toBeCloseTo(10, 9);
  });
  it('a hole at a point (x, y) of a shape later turned goes into the face that was its top', () => {
    const r = importPyCad(PRE + `b = s3d.box("b", 40, 40, 10)
b = s3d.hole(b, d=5, on=(8, 0), depth=4)
b = s3d.at(b, ry=90)
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), h = fs.find((f) => f.type === 'hole')!;
    const pl = planeOf(fs, h.sketch);
    // turned 90 about y: the top (+z) now looks along +x
    expect(pl.n.map((c) => Math.round(c))).toEqual([1, 0, 0]);
    expect(pl.o[0]).toBeCloseTo(10, 6);
  });
});

/** every feature list of the part, the inserted parts' included */
const allParts = (fs: F[]): F[][] => [fs, ...fs.filter((f) => f.type === 'insertPart').flatMap((f) => allParts(f.part?.features ?? []))];

describe('pycad: holes made inside a function whose result is placed afterwards', () => {
  it('a hole on a face of a shape in a group that is then moved goes where the shape went', () => {
    const r = importPyCad(PRE + `def boss():
    s = s3d.cylinder("cap", d=58, h=26)
    s = s3d.hole(s, d=24, depth=7, on=s.face("top"))
    return s3d.group("boss", s)

def lid():
    body = s3d.box("lid", 200, 200, 10)
    cap = s3d.at(boss(), y=-50, z=10)
    return s3d.group("lid", body, cap)

asm = s3d.assembly("a", s3d.at(lid(), z=100))
`);
    expect(r.report.skipped).toEqual([]);
    const fs = allParts(feats(r)).find((x) => x.some((f) => f.type === 'hole'))!;
    const h = fs.find((f) => f.type === 'hole')!;
    const pl = planeOf(fs, h.sketch);
    expect(pl.n).toEqual([0, 0, 1]);
    expect(pl.o[2]).toBeCloseTo(36, 6);   // the top of the cap in the part (the part itself is placed at z = 100): 10 + 26
    const sk = fs.find((f) => f.id === h.sketch)!, q = worldPt(fs, h.sketch, sk.points[sk.points.length - 1]);
    expect(q.map((c) => Math.round(c * 1e6) / 1e6)).toEqual([0, -50, 36]);   // over the cap's axis, not over the origin
  });
  it("face('+Y') is the face furthest along +Y in the space the shape is in, not along its own y", () => {
    const r = importPyCad(PRE + `p = s3d.extrude("plate", s3d.rect(w=100, d=100), h=20)
p = s3d.at(p, y=14, rx=90)
s3d.hole(p, d=10, on=p.face('+Y').move(x=5, y=30))
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), h = fs.find((f) => f.type === 'hole')!;
    const pl = planeOf(fs, h.sketch);
    expect(pl.n.map((c) => Math.round(c))).toEqual([0, 1, 0]);
    expect(pl.o[1]).toBeCloseTo(14, 6);
  });
  it("face('top') of a moved straight shape has its origin where the world origin projects onto it, as Sand3D's face()", () => {
    const r = importPyCad(PRE + `p = s3d.at(s3d.box("p", 100, 60, 10), x=40, rz=30)
p = s3d.hole(p, d=6, on=p.face('top').move(x=10), depth=3)
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), h = fs.find((f) => f.type === 'hole')!;
    const sk = fs.find((f) => f.id === h.sketch)!, q = worldPt(fs, h.sketch, sk.points[sk.points.length - 1]);
    // Sand3D: the frame's origin is (0, 0, 10) and its x the world's x; on the shape's own origin and axes it would be (40 + 10 cos 30, 10 sin 30, 10)
    expect(q.map((c) => Math.round(c * 1e6) / 1e6)).toEqual([10, 0, 10]);
  });
});

/** the features of the first inserted part (an assembly of one group) */
const inner = (r: { part: Record<string, unknown> }): F[] => feats(r).find((f) => f.type === 'insertPart')!.part.features as F[];

describe('pycad: in a part of several bodies, a hole or cut acts on the shape it was made on', () => {
  it('a hole is aimed at the body of its shape (Sand3D drills one shape), not every body in its way', () => {
    const r = importPyCad(PRE + `def part():
    a = s3d.box("a", 40, 40, 10)
    a = s3d.hole(a, d=5)
    b = s3d.at(s3d.box("b", 40, 40, 10), z=-20)
    return s3d.group("g", a, b)
asm = s3d.assembly("x", part())
`);
    expect(r.report.skipped).toEqual([]);
    const fs = inner(r), a = fs.find((f) => f.name === 'a')!, h = fs.find((f) => f.type === 'hole')!;
    expect(a.op).toBe('newBody');
    expect(a.body).toBeTruthy();
    expect(h.target).toEqual({ body: a.body });
  });
  it('a pocket and a cut are aimed at their shape too; a single body needs no target', () => {
    const src = (two: boolean): string => PRE + `def part():
    a = s3d.box("a", 40, 40, 10)
    ${two ? 'b = s3d.at(s3d.box("b", 40, 40, 10), z=-20)\n    ' : ''}a = s3d.pocket(a, s3d.rect(w=10, d=10), depth=2)
    a = s3d.cut(a, s3d.at(s3d.box("c", 5, 5, 40), x=15, z=-20))
    ${two ? 'return s3d.group("g", b, a)' : 'return s3d.group("g", a)'}
asm = s3d.assembly("x", part())
`;
    const fs = inner(importPyCad(src(true))), a = fs.find((f) => f.name === 'a')!;
    expect(fs.find((f) => f.name === 'Pocket')!.target).toEqual({ body: a.body });
    expect(fs.find((f) => f.name === 'c')!.target).toEqual({ body: a.body });
    const one = inner(importPyCad(src(false)));
    expect(one.some((f) => f.target || f.body)).toBe(false);
  });
  it('a cut or join that reaches no other body has no target (the kernel loses a named target when a cut isolates a fragment of it)', () => {
    const fs = inner(importPyCad(PRE + `def part():
    a = s3d.box("a", 40, 40, 10)
    b = s3d.at(s3d.box("b", 40, 40, 10), y=100)
    a = s3d.cut(a, s3d.at(s3d.box("c", 5, 5, 40), x=15, z=-20))
    return s3d.group("g", a, b)
asm = s3d.assembly("x", part())
`));
    expect(fs.find((f) => f.name === 'c')!.target).toBeUndefined();
  });
});

describe('pycad: a join into a body with a name keeps the name', () => {
  it('a shape joined to a named body is added to that body alone (an add would fuse it with every body it touches, and the name could be lost)', () => {
    const r = importPyCad(PRE + `def part():
    base = s3d.box("base", 100, 100, 10)
    arm = s3d.at(s3d.box("arm", 20, 20, 40), z=10)
    arm = s3d.join(arm, s3d.at(s3d.box("fin", 60, 4, 30), z=5))
    return s3d.group("g", base, arm)
asm = s3d.assembly("x", part())
`);
    expect(r.report.skipped).toEqual([]);
    const fs = inner(r), arm = fs.find((f) => f.name === 'arm')!, fin = fs.find((f) => f.name === 'fin')!;
    expect(arm.op).toBe('newBody');
    expect(fin.op).toBe('add');
    expect(fin.target).toEqual({ body: arm.body });
  });
});

describe('pycad: what is made on a shape that could not be made is left out with it', () => {
  it('a cut from, and a hole in, a shape that was skipped are skipped too (not emitted as cuts of the other bodies or of nothing)', () => {
    const r = importPyCad(PRE + `def part():
    w = s3d.loft("w", s3d.rect(w=40, d=40) - s3d.circle(10), s3d.at(s3d.rect(w=30, d=30) - s3d.circle(10), z=20))
    w = s3d.cut(w, s3d.box("c", 5, 5, 50))
    w = s3d.hole(w, d=1)
    other = s3d.at(s3d.box("o", 10, 10, 10), x=100)
    return s3d.group("g", w, other)
asm = s3d.assembly("x", part())
`);
    const fs = inner(r);
    expect(fs.some((f) => f.name === 'c' || f.type === 'hole')).toBe(false);
    expect(r.report.skipped.join('\n')).toMatch(/c: a cut from w, which was not made/);
    expect(r.report.skipped.join('\n')).toMatch(/hole\(\) on w, which was not made/);
    expect(fs.some((f) => f.name === 'o')).toBe(true);
  });
  it('a combine never names a body whose shape was skipped', () => {
    const r = importPyCad(PRE + `def part():
    w = s3d.loft("w", s3d.rect(w=40, d=40) - s3d.circle(10), s3d.at(s3d.rect(w=30, d=30) - s3d.circle(10), z=20))
    w = s3d.join(w, s3d.intersect(s3d.box("p", 10, 10, 10), s3d.sphere("q", 12)))
    other = s3d.at(s3d.box("o", 10, 10, 10), x=100)
    return s3d.group("g", w, other)
asm = s3d.assembly("x", part())
`);
    const fs = inner(r), names = new Set(fs.filter((f) => f.body).map((f) => f.body));
    for (const c of fs.filter((f) => f.type === 'combine')) for (const b of [c.target, ...c.tools]) expect(names.has(b.body)).toBe(true);
  });
});

describe('pycad: a fillet after a split', () => {
  it('rounds only the edges the split left: the ones on the side it took away are left out, with a note', () => {
    const r = importPyCad(PRE + `b = s3d.box("b", 40, 30, 10)
b = s3d.split(b, s3d.Frame(origin=(0, 0, 6), normal=(0, 0, 1)), keep='below')
b = s3d.fillet(b, r=1)
`);
    const f = feats(r).find((x) => x.type === 'fillet')!;
    expect(f.edges.length).toBe(8);   // the bottom rim and the four upright edges (picked at z = 5, under the plane), not the top rim
    expect(f.edges.every((e: F) => e.at[2] < 6)).toBe(true);
    expect(r.report.notes.join('\n')).toMatch(/after a split of b: 4 edge\(s\) the split took away were left out/);
  });
});

describe('pycad: an intersect of shapes that miss each other', () => {
  it('is left out with a note (Sand3D gives an empty shape; the kernel refuses an empty combine), the ones that meet are made', () => {
    const r = importPyCad(PRE + `bars = [s3d.box("crossing", 4, 4, 2)]
for x in (0, 30, 200):
    strip = s3d.at(s3d.box("diagonal", 4, 300, 2), x=x, rz=45)
    clip = s3d.box("envelope", 100, 100, 2)
    bars.append(s3d.intersect(strip, clip))
grid = s3d.merge(bars)
`);
    const fs = feats(r);
    expect(fs.filter((f) => f.type === 'combine' && f.op === 'intersect')).toHaveLength(2);
    expect(r.report.notes.join('\n')).toMatch(/1 intersect\(s\) of shapes that miss each other were left out/);
  });
  it('a shape intersected with one it misses is left out with what was cut from it', () => {
    const r = importPyCad(PRE + `a = s3d.box("a", 10, 10, 10)
b = s3d.at(s3d.box("b", 10, 10, 10), x=50)
a = s3d.intersect(a, b)
a = s3d.cut(a, s3d.box("c", 2, 2, 40))
keep = s3d.at(s3d.box("k", 5, 5, 5), y=80)
g = s3d.group("g", a, keep)
asm = s3d.assembly("x", g)
`);
    const fs = inner(r);
    expect(fs.some((f) => f.name === 'a' || f.name === 'c' || f.type === 'combine')).toBe(false);
    expect(fs.some((f) => f.name === 'k')).toBe(true);
  });
});

describe('pycad: a wire round a closed path of straight pieces with rounded corners', () => {
  it('is two open wires from the middle of a straight piece to the middle of another (the kernel sweeps open paths only), every corner rounded', () => {
    const r = importPyCad(PRE + `w = s3d.wire("frame", path=[(0, 0, 0), (0, 0, 400), (0, 300, 400), (0, 300, 0), (0, 0, 0)], d=20, fillet=40)
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), sw = fs.filter((f) => f.type === 'sweep');
    expect(sw).toHaveLength(2);
    const paths = sw.map((x) => fs.find((f) => f.id === x.path.id)!);
    for (const p of paths) {
      const a = p.points[0], b = p.points[p.points.length - 1];
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(1);   // open
    }
    // four corners, each an arc, shared between the two halves
    expect(paths.reduce((n, p) => n + p.entities.filter((e: F) => e.type === 'arc').length, 0)).toBe(4);
    // the two halves meet end to end
    const e0 = paths[0].points[paths[0].points.length - 1], s1 = paths[1].points[0];
    expect([e0.x, e0.y, e0.z]).toEqual([s1.x, s1.y, s1.z]);
  });
});

describe('pycad: shell() of a shape in a group inside another group', () => {
  it('the inside is cut from that shape alone, and what is joined to it joins it (not every body of the part)', () => {
    const r = importPyCad(PRE + `def drawer():
    tray = s3d.at(s3d.box("tray", 100, 80, 40), z=10)
    tray = s3d.shell(tray, t=5, open="top")
    front = s3d.at(s3d.box("front", 5, 80, 60), x=52)
    tray = s3d.join(tray, front)
    return s3d.group("drawer", tray)

def cabinet():
    carcass = s3d.box("carcass", 200, 100, 5)
    peg = s3d.at(s3d.box("peg", 10, 10, 10), z=20)
    return s3d.group("cabinet", carcass, peg, drawer())

asm = s3d.assembly("x", cabinet())
`);
    expect(r.report.skipped).toEqual([]);
    const fs = inner(r), tray = fs.find((f) => f.name === 'tray')!;
    expect(tray.body).toBeTruthy();
    expect(fs.find((f) => f.name === 'tray inside')!.target).toEqual({ body: tray.body });   // the peg inside the tray stays
    expect(fs.find((f) => f.name === 'front')!).toMatchObject({ op: 'add', target: { body: tray.body } });
  });
});

describe('pycad: cut by a shape that has cuts of its own', () => {
  it('the tool is a body of its own with its cuts taken away, then cut from the shape (not its whole outline)', () => {
    const r = importPyCad(PRE + `core = s3d.box("core", 100, 100, 50)
outer = s3d.box("outer", 102, 102, 2)
inner = s3d.at(s3d.box("inner", 98, 98, 6), z=-2)
core = s3d.cut(core, s3d.at(s3d.cut(outer, inner), z=20))
`);
    expect(r.report.skipped).toEqual([]);
    const fs = allParts(feats(r)).flat();
    const core = fs.find((f) => f.name === 'core')!, outer = fs.find((f) => f.name === 'outer')!, inner = fs.find((f) => f.name === 'inner')!;
    expect(outer).toMatchObject({ op: 'newBody' });
    expect(inner).toMatchObject({ op: 'newBody' });
    const comb = fs.filter((f) => f.type === 'combine');
    expect(comb.map((c) => [c.op, c.target.body, c.tools.map((t: { body: string }) => t.body)])).toEqual([
      ['cut', outer.body, [inner.body]],
      ['cut', core.body, [outer.body]],
    ]);
  });
});

describe('pycad: a fillet or chamfer by edge name on a joined shape', () => {
  /** the feature ids of the edges a fillet or chamfer picks: the feature each pick's faces come from */
  const pickedFrom = (f: F): string[] => [...new Set<string>(f.edges.map((e: F) => String(e.faces[0]).split('.')[0]))];
  it('fillet(edges="top") picks the top edge of the piece joined over the first one, not the top of the first piece the join buried', () => {
    const r = importPyCad(PRE + `a = s3d.cylinder("a", d=6, h=2)
b = s3d.at(s3d.cylinder("b", d=10, h=5), z=1)
a = s3d.join(a, b)
a = s3d.fillet(a, r=0.5, edges="top")
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), a = fs.find((f) => f.name === 'a')!, b = fs.find((f) => f.name === 'b')!, fl = fs.find((f) => f.type === 'fillet')!;
    expect(pickedFrom(fl)).toEqual([b.id]);
    expect(fl.edges).toHaveLength(1);
    expect(fl.edges[0].at[2]).toBeCloseTo(6, 9);
    expect(JSON.stringify(fl)).not.toContain(a.id + '.');
    expect(r.report.notes).toEqual([]);
  });
  it('a turned foot whose top rim the joined neck covers: only the neck top is rounded', () => {
    const r = importPyCad(PRE + `foot = s3d.cone("foot", d=9, d2=7, h=0.6)
neck = s3d.at(s3d.cylinder("neck", d=7, h=3), z=0.4)
foot = s3d.join(foot, neck)
foot = s3d.fillet(foot, r=0.2, edges="top")
`);
    expect(r.report.skipped).toEqual([]);
    const fs = feats(r), neck = fs.find((f) => f.name === 'neck')!, fl = fs.find((f) => f.type === 'fillet')!;
    expect(pickedFrom(fl)).toEqual([neck.id]);
    expect(fl.edges[0].at[2]).toBeCloseTo(3.4, 9);
  });
  it('a boss on a plate: the top edges of both are picked, and nothing is left out', () => {
    const r = importPyCad(PRE + `p = s3d.box("plate", 40, 30, 5)
boss = s3d.at(s3d.cylinder("boss", d=10, h=8), z=5)
p = s3d.join(p, boss)
p = s3d.chamfer(p, d=0.5, edges="top")
`);
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes).toEqual([]);
    const fs = feats(r), plate = fs.find((f) => f.name === 'plate')!, boss = fs.find((f) => f.name === 'boss')!, ch = fs.find((f) => f.type === 'chamfer')!;
    expect(pickedFrom(ch).sort()).toEqual([plate.id, boss.id].sort());
    expect(ch.edges.filter((e: F) => String(e.faces[0]).startsWith(plate.id + '.')).every((e: F) => Math.abs(e.at[2] - 5) < 1e-9)).toBe(true);
    expect(ch.edges.filter((e: F) => String(e.faces[0]).startsWith(boss.id + '.')).map((e: F) => e.at[2])).toEqual([13]);
  });
  it('a fillet made before the join keeps the edges of the first shape alone', () => {
    const r = importPyCad(PRE + `a = s3d.cylinder("a", d=6, h=2)
a = s3d.fillet(a, r=0.5, edges="top")
b = s3d.at(s3d.cylinder("b", d=10, h=5), z=1)
a = s3d.join(a, b)
`);
    const fs = feats(r), a = fs.find((f) => f.name === 'a')!, fl = fs.find((f) => f.type === 'fillet')!;
    expect(pickedFrom(fl)).toEqual([a.id]);
  });
});

describe('pycad: where a hole starts on its frame (Sand3D: where the axis enters the part)', () => {
  const holeOf = (r: ReturnType<typeof importPyCad>): { f: F; at: number[] } => {
    const fs = feats(r), f = fs.find((x) => x.type === 'hole')!;
    return { f, at: worldPt(fs, f.sketch, { x: 0, y: 0 }) };
  };
  it('a blind hole on the floor of a cavity starts at that floor, not at the top of the body', () => {
    const r = importPyCad(PRE + `b = s3d.extrude("b", s3d.rect(w=40, d=40), h=20)
c = s3d.at(s3d.extrude("c", s3d.rect(w=20, d=20), h=20), z=8)
b = s3d.cut(b, c)
b = s3d.hole(b, d=4, depth=5, on=s3d.Frame(origin=(0, 0, 8)))
`);
    expect(r.report.skipped).toEqual([]);
    const { f, at } = holeOf(r);
    expect(f.end).toBe('blind');
    expect(at[2]).toBeCloseTo(8, 6);
  });
  it('a frame inside the material goes up to the face the axis leaves by (here a sloped face)', () => {
    const r = importPyCad(PRE + `b = s3d.extrude("w", s3d.poly([(0, 0), (40, 0), (40, 20), (0, 5)]), h=10, both=True)
b = s3d.hole(b, d=4, depth=5, on=s3d.Frame(origin=(30, 5, 0), normal=(0, 1, 0)))
`);
    expect(r.report.skipped).toEqual([]);
    const { at } = holeOf(r);
    expect(at[1]).toBeCloseTo(5 + (15 / 40) * 30, 5);   // the sloped face at x = 30
  });
  it('a frame on a face that looks its way stays; a plain through hole still starts at the far box face', () => {
    const r = importPyCad(PRE + `b = s3d.extrude("b", s3d.rect(w=40, d=40), h=20)
b = s3d.hole(b, d=4, on=s3d.Frame(origin=(0, 0, 12)))
`);
    expect(holeOf(r).at[2]).toBeCloseTo(20, 6);
    const r2 = importPyCad(PRE + `b = s3d.extrude("b", s3d.rect(w=40, d=40), h=20)
b = s3d.hole(b, d=4, depth=3, on=s3d.Frame(origin=(0, 0, 20)))
`);
    expect(holeOf(r2).at[2]).toBeCloseTo(20, 6);
  });
  it('a sweep whose section has arcs has a box of its own size (a hole through it is placed on it, not a million units away)', () => {
    const r = importPyCad(PRE + `profile = s3d.poly([s3d.arc(center=(0, 45), r=45, start=230, end=274), s3d.arc(center=(0, 45), r=43, start=274, end=230)])
path = s3d.spline([(0, 0, 0), (0, 0, 100), (0, 0, 200)], tangents=((0, 0, 1), (0, 0, 1)))
strip = s3d.sweep("strip", profile, path=path)
strip = s3d.hole(strip, d=13, on=s3d.Frame(origin=(0, 45, 150), normal=(0, -1, 1)))
strip = s3d.at(strip, rx=84, rz=3.7)
`);
    const { at } = holeOf(r);
    expect(Math.max(...at.map(Math.abs))).toBeLessThan(1000);
  });
});

describe('pycad: a shape with cuts of its own, joined into another', () => {
  it('its cuts are taken from it alone, before the join (not from the body it is joined into)', () => {
    const r = importPyCad(PRE + `plate = s3d.extrude("panel", s3d.rect(w=40, d=60), h=2)
edge = s3d.extrude("rim", s3d.rect(w=44, d=64), h=1)
inner = s3d.extrude("rim_void", s3d.rect(w=40, d=60), h=3)
edge = s3d.cut(edge, s3d.at(inner, z=-1))
plate = s3d.join(plate, edge)
`);
    expect(r.report.skipped).toEqual([]);
    const cb = feats(r).filter((f) => f.type === 'combine');
    expect(cb.map((c) => [c.op, c.target.body.replace(/ #\d+$/, ''), c.tools.map((t: F) => t.body.replace(/ #\d+$/, ''))])).toEqual([['cut', 'rim', ['rim_void']], ['union', 'panel', ['rim']]]);
  });
});

describe('pycad: shell() of a loft whose outlines have end tangents', () => {
  it('the hollow is drawn in with the outline, control points and all (it was refused as too thick)', () => {
    const r = importPyCad(PRE + `def o(w, d):
    return s3d.poly([(w/2, -d/2), (w/2, d/2 - 20), s3d.spline([(w/2, d/2 - 20), (0, d/2), (-w/2, d/2 - 20)], tangents=((0, 1), (0, -1))), (-w/2, -d/2)])

def part():
    b = s3d.loft("wall", o(100, 80), s3d.at(o(120, 90), z=60))
    b = s3d.shell(b, t=4, open="end")
    return b

asm = s3d.assembly("x", part())
`);
    expect(r.report.skipped.join(' ')).not.toMatch(/shell\(\) was not made/);
  });
});

describe('pycad: a closed-loop wire', () => {
  it('a flat ring is one body (the halves united); a loop that crosses itself stays two halves', () => {
    const ring = importPyCad(PRE + `r = s3d.wire("r", s3d.spline([(0, -20, 0), (20, 0, 0), (0, 20, 0), (-20, 0, 0)], loop=True), 3)
asm = s3d.assembly("x", s3d.group("g", r))
`);
    expect(JSON.stringify(ring)).toMatch(/"type":"combine","id":"[^"]+","name":"Join bodies"/);
    expect(ring.report.notes.join(' ')).toMatch(/two open sweeps joined/);
    const eight = importPyCad(PRE + `r = s3d.wire("r", s3d.spline([(-30, 0, 0), (-10, 8, 0), (10, -8, 0), (30, 0, 0), (10, 8, 0), (-10, -8, 0)], loop=True), 3)
asm = s3d.assembly("x", s3d.group("g", r))
`);
    expect(eight.report.notes.join(' ')).toMatch(/built as two halves/);
  });
});

describe('pycad: a wire through points with sharp corners', () => {
  it('with more than one bend it is one body (the pieces and corner balls united); a single bend stays pieces', () => {
    const zig = importPyCad(PRE + `w = s3d.wire("w", path=[(0, 0, 0), (50, 0, 0), (50, 50, 0), (0, 50, 50)], d=4)
asm = s3d.assembly("x", s3d.group("g", w))
`);
    expect(zig.report.notes.join(' ')).toMatch(/united into one body/);
    expect((JSON.stringify(zig).match(/"name":"Join bodies"/g) ?? []).length).toBeGreaterThanOrEqual(1);
    const vee = importPyCad(PRE + `w = s3d.wire("w", path=[(0, 0, 0), (50, 0, 40), (100, 0, 0)], d=4)
asm = s3d.assembly("x", s3d.group("g", w))
`);
    expect(vee.report.notes.join(' ')).toMatch(/bodies of their own/);
  });
});
