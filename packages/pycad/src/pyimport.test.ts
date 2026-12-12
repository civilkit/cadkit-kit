// Programs downloaded as they are: their command-line plumbing, `**` arguments, functions never called, and the verbs they use.
import { describe, expect, it } from 'vitest';
import { importPyCad } from './index';

const PRE = 'import sand3d as s3d\n';
const feats = (r: { part: Record<string, unknown> }): Array<Record<string, any>> => r.part.features as Array<Record<string, any>>;

describe('pycad: programs as downloaded', () => {
  it('the `if __name__ == "__main__":` block is not run, and json and sys are imported without complaint', () => {
    const src = `import json
import sys
import sand3d as s3d

def plate(w=40):
    return s3d.assembly("plate", s3d.box("p", w, 20, 5))

if __name__ == "__main__":
    s3d.export(plate(**json.loads(sys.argv[2] if len(sys.argv) > 2 else "{}")), sys.argv[1])
`;
    const r = importPyCad(src, 'plate.py');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).toMatch(/__main__/);
    expect(r.part.kind).toBe('assembly');
  });
  it('`**` takes the keyword arguments of a dictionary, json.loads reads a text, and one it cannot work out skips only that call', () => {
    const src = PRE + `import json
def plate(w=10, h=5):
    return s3d.box("p", w, 20, h)
opts = {"w": 30}
a = plate(**opts)
b = s3d.at(plate(**json.loads('{"h": 7}')), x=100)
s3d.join(a, b)
`;
    const r = importPyCad(src);
    expect(r.report.skipped).toEqual([]);
    const ex = feats(r).filter((f) => f.type === 'extrude').map((f) => f.depth);
    expect(ex).toEqual(['=5', '=7']);
    const bad = importPyCad(PRE + 'import sys\ndef plate(w=10):\n    return s3d.box("p", w, 20, 5)\na = s3d.box("q", 5, 5, 5)\nb = plate(**sys.argv)\n');
    expect(bad.report.skipped.join(' ')).toMatch(/line 6: .*sys/);
    expect(feats(bad).some((f) => f.type === 'extrude')).toBe(true);
  });
});

describe('pycad: a program of functions that are never called', () => {
  it('an entry function that makes its assembly through a function it calls is run', () => {
    const src = PRE + `def frame(w=40):
    return s3d.assembly("thing", s3d.box("a", w, 10, 10), s3d.at(s3d.box("b", 10, 10, 10), x=50))

def thing(w=40):
    asm = frame(w)
    return asm
`;
    const r = importPyCad(src);
    expect(r.part.kind).toBe('assembly');
    expect(feats(r).filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['a', 'b']);
  });
  it('functions that build a shape each, never called and with defaults for every argument, are each a part, side by side; their helpers are not', () => {
    const src = PRE + `def stem(length=50):
    return s3d.cylinder("stem", 6, length)

def spoon(r=20):
    return s3d.join(s3d.sphere("bowl", r), stem())

def fork(w=20):
    return s3d.join(s3d.box("head", w, 30, 3), stem())

def needs(x):
    return s3d.box("n", x, x, x)
`;
    const r = importPyCad(src, 'cutlery.py');
    expect(r.part.kind).toBe('assembly');
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((f) => f.name)).toEqual(['spoon', 'fork']);
    expect(r.report.notes.join(' ')).toMatch(/spoon\(\), fork\(\) are each run with their default values and shown as one part each, side by side/);
    // the second part is moved clear of the first along Y
    // (the ball is 20 across, the head 30: 10 apart)
    expect(parts.map((p) => p.place.o)).toEqual([[0, 0, 0], [0, 35, 0]]);
    // one such function: a single part
    const one = importPyCad(PRE + 'def spoon(r=20):\n    return s3d.sphere("bowl", r)\n');
    expect(one.part.kind).toBeUndefined();
    expect(feats(one).some((f) => f.type === 'sphere')).toBe(true);
    expect(one.report.notes.join(' ')).toMatch(/spoon\(\) is run with its default values/);
  });
});

describe('pycad: the verbs of the downloaded chair and cutlery', () => {
  it('loft(follow=True) turns each section square to the line through the middles', () => {
    const r = importPyCad(PRE + 'L = s3d.loft("h", s3d.at(s3d.rect(10, 4), x=0, rz=90), s3d.at(s3d.rect(8, 3), x=50, rz=90), s3d.at(s3d.rect(6, 2), x=100, z=20, rz=90), follow=True)\n');
    expect(r.report.skipped).toEqual([]);
    const planes = feats(r).filter((f) => f.type === 'plane');
    expect(planes).toHaveLength(2);
    for (const p of planes) {
      expect(p.xDir).toEqual([0, 1, 0]);                       // the width stays across the line
      expect(p.yDir[0]).toBeLessThan(0);                        // the section leans back as the line rises
      expect(p.yDir[2]).toBeGreaterThan(0.9);
    }
    expect(feats(r).find((f) => f.type === 'sketch')!.plane.id).toBe('right');   // square to +X at the start
    expect(r.report.notes.join(' ')).toMatch(/follow=True/);
  });
  it('superellipse(taper=) is an egg, its points are read with .loops[0].pts, and dent() cuts the shape', () => {
    const r = importPyCad(PRE + `S = s3d.superellipse(40, 20, 4, 0.1)
pts = S.loops[0].pts
W = pts[0][0]
F = pts[6][0]
B = pts[18][0]
b = s3d.box("b", 10, 10, 10)
s3d.dent(b, [s3d.Frame((0, 0, 10))], 3, 1)
`);
    const v = Object.fromEntries((r.part.variables as Array<{ name: string; expr: string }>).map((x) => [x.name, Number(x.expr)]));
    expect(v.W).toBeCloseTo(20);
    expect(Math.abs(v.F)).toBeLessThan(1e-5);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).filter((f) => f.type === 'combine')).toHaveLength(1);
    expect(feats(r).some((f) => f.type === 'extrude')).toBe(true);
    // the +Y side narrower than the -Y side
    const r2 = importPyCad(PRE + 'S = s3d.superellipse(40, 20, 4, 0.1)\nP = S.loops[0].pts\nA = P[3][0]\nB = P[21][0]\n');
    const v2 = Object.fromEntries((r2.part.variables as Array<{ name: string; expr: string }>).map((x) => [x.name, Number(x.expr)]));
    expect(v2.A).toBeLessThan(v2.B);
  });
  it('an assembly keeps the values given to it by name; .root is the assembly; the outermost assembly is the whole', () => {
    const r = importPyCad(PRE + `def seat_of(w=100):
    cushion = s3d.box("cushion", w, 80, 20)
    return s3d.assembly("seat", cushion, parts=[cushion], width=w)

def chair(w=100):
    seat = seat_of(w)
    leg = s3d.at(s3d.cylinder("leg", 10, 50), x=-seat.width / 2 + 10, z=-50)
    c = s3d.assembly("chair", s3d.at(seat.root, z=50), leg, seat=seat)
    back = s3d.assembly("back", s3d.box("back", w, 10, 60))
    s3d.attach(c, "back", s3d.at(back.root, y=40, z=70))
    return c.root
`);
    expect(r.part.kind).toBe('assembly');
    expect(feats(r).filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['seat', 'leg', 'back']);
    expect(r.report.skipped).toEqual([]);
  });
});

describe('pycad: arguments given by name', () => {
  it('rect, extrude, cylinder, cone, station, grid and hole read their sizes given by name', () => {
    const r = importPyCad(PRE + `foot = s3d.extrude('foot', s3d.rect(w=60, d=200, r=10), h=2)
foot = s3d.hole(foot, d=7, on=s3d.grid(nx=1, ny=4, py=60).move(x=20))
rod = s3d.at(s3d.cylinder('rod', d=3, h=40), z=2)
c = s3d.at(s3d.cone('c', d=10, d2=6, h=8), z=42)
g = s3d.at(s3d.loft('g', s3d.station(z=0, w=10, d=8, n=4), s3d.station(z=30, w=8, d=6)), z=50)
s3d.join(foot, rod, c, g)
`);
    expect(r.report.skipped).toEqual([]);
    const f = feats(r);
    expect(f.filter((x) => x.type === 'hole')).toHaveLength(1);
    expect(f.filter((x) => x.type === 'extrude').map((x) => x.depth)).toEqual(['=2', '=40']);
    expect(f.some((x) => x.type === 'revolve')).toBe(true);
    expect(f.some((x) => x.type === 'loft')).toBe(true);
  });
});

describe('pycad: seat() and joints on frames moved from a face', () => {
  const MACHINE = PRE + `def machine(w=400):
    cab = s3d.box("cabinet", w, w, 300)
    front = cab.face("+X")
    band = front.move(0, 250)
    drawer = s3d.at(s3d.box("drawer", 100, 60, 81), on=band.move(80).offset(-80))
    s3d.join(drawer, s3d.at(s3d.box("drawer_front", 120, 70, 10), on=band.move(80)))
    s3d.seat(cab, drawer)
    dial = s3d.at(s3d.cylinder("dial", 40, 20), on=band.move(-80).offset(-10))
    s3d.seat(cab, dial)
    far = s3d.at(s3d.box("far", 10, 10, 10), x=1000)
    s3d.seat(cab, far)
    s3d.joint("drawer_slide", drawer, band.move(80), kind="prismatic", axis="+X", range=(0, 100))
    s3d.joint("dial_turn", dial, band.move(-80), kind="continuous")
    return s3d.assembly("m", cab, drawer, dial)
`;
  it('seat cuts the part (its pieces inside the host) out of the host and keeps the part; one that does not reach the host is said', () => {
    const r = importPyCad(MACHINE);
    expect(r.report.built).toContain('seat of drawer in cabinet');
    expect(r.report.built).toContain('seat of dial in cabinet');
    expect(r.report.skipped).toEqual(['line 12: seat(): far does not reach into cabinet (their boxes do not overlap), so there is no cavity to cut']);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['cabinet', 'drawer', 'dial']);
    const cab = parts[0].part.features as Array<Record<string, any>>;
    // the cabinet: its box, then a cut by the drawer and one by the dial (not by the drawer's front, which is outside it)
    expect(cab.filter((f) => f.type === 'extrude' && f.op !== 'newBody').map((f) => [f.name, f.op])).toEqual([['cabinet', 'add'], ['drawer', 'cut'], ['dial', 'cut']]);
    expect(r.report.notes.join(' ')).not.toMatch(/missed/);
  });
  it('a joint on a frame moved or offset from a face of a part hangs from that part', () => {
    const r = importPyCad(MACHINE);
    expect(r.report.notes.join(' ')).not.toMatch(/was not made live/);
    expect(r.report.built).toContain('slider drawer_slide (0 to 100 mm)');
    expect(r.report.built.some((b) => b.startsWith('hinge dial_turn'))).toBe(true);
    expect([...new Set(feats(r).filter((f) => f.type === 'mate').map((f) => f.name.split(' ')[0]))]).toEqual(['drawer_slide', 'dial_turn']);
  });
});

describe('pycad: the fork and the spoon', () => {
  it('an outline minus slots across its edge is extruded and cut through by each slot; any other use of it is refused', () => {
    const r = importPyCad(PRE + `outline = s3d.poly([(-48, -12), (8, -12), (8, 12), (-48, 12)])
for k in range(1, 4):
    outline = outline - s3d.at(s3d.slot(64, 2.2), x=-48, y=-12 + 6 * k)
head = s3d.extrude("head", outline, 60, both=True)
`);
    expect(r.report.skipped).toEqual([]);
    const cuts = feats(r).filter((f) => f.type === 'extrude' && f.op === 'cut');
    expect(cuts).toHaveLength(3);
    expect(cuts.every((c) => c.depth === '=66')).toBe(true);
    expect(r.report.notes.join(' ')).toMatch(/cut through by an extrude of the second/);
    const rv = importPyCad(PRE + 'o = s3d.rect(20, 20) - s3d.at(s3d.circle(8), x=10)\nb = s3d.box("b", 5, 5, 5)\nr = s3d.revolve("r", o)\n');
    expect(rv.report.skipped.join(' ')).toMatch(/line 4: .*revolve of an outline with cut-outs/);
  });
  it('shell(open="cut") of a split ball, round or stretched, is the ball minus a smaller one; without a split it is refused', () => {
    const r = importPyCad(PRE + `cup = s3d.scale(s3d.sphere("bowl", 1), (62, 42, 26))
s3d.split(cup, s3d.Frame((0, 0, 13)), keep="below")
s3d.shell(cup, 1.4, open="cut")
`);
    expect(r.report.skipped).toEqual([]);
    expect(r.report.built).toContain('shell of bowl (open where it was cut)');
    expect(feats(r).filter((f) => f.type === 'importStep').map((f) => f.name)).toEqual(['bowl', 'bowl inside']);
    const round = importPyCad(PRE + 'b = s3d.sphere("b", 40)\ns3d.split(b, s3d.Frame((0, 0, 20)), keep="below")\ns3d.shell(b, 2, open="cut")\n');
    expect(round.report.skipped).toEqual([]);
    expect(feats(round).filter((f) => f.type === 'sphere')).toHaveLength(2);
    const closed = importPyCad(PRE + 'b = s3d.sphere("b", 40)\ns3d.shell(b, 2, open="cut")\n');
    expect(closed.report.skipped.join(' ')).toMatch(/open="cut" needs the ball to have been split/);
  });
});

describe('pycad: a loft closed into a ring', () => {
  it('loft(loop=True) is two lofts through half the sections each, joined; with follow=True the sections stand square to the ring', () => {
    const src = PRE + `import math
secs = [s3d.at(s3d.rect(10, 4), x=50 * math.cos(math.radians(a)), y=50 * math.sin(math.radians(a)), ry=-90) for a in range(0, 360, 45)]
ring = s3d.loft("ring", *secs, follow=True, loop=True)
`;
    const r = importPyCad(src);
    expect(r.report.skipped).toEqual([]);
    const lofts = feats(r).filter((f) => f.type === 'loft');
    // each half its own body, then the second joined to the first alone (not to every body of the part, which may only touch the ring)
    expect(lofts.map((l) => [l.op, l.sketches.length])).toEqual([['newBody', 5], ['newBody', 5]]);
    const join = feats(r).filter((f) => f.type === 'combine');
    expect(join).toEqual([expect.objectContaining({ op: 'union', target: { body: lofts[0].body }, tools: [{ body: lofts[1].body }] })]);
    expect(r.report.notes.join(' ')).toMatch(/loft\(loop=True\) is made as two lofts/);
  });
});

describe('pycad: the pallet jack, the gear train and the crane', () => {
  it('shell(open="bottom") of an extrude is the shape minus its inside, open below', () => {
    const r = importPyCad(PRE + 'top = s3d.shell(s3d.box("top", w=150, d=200, h=48), t=4, open="bottom")\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.built).toContain('shell of top');
    const cut = feats(r).find((f) => f.type === 'extrude' && f.op === 'cut')!;
    expect(cut.depth).toBe('=45');           // 48 - 4 + 1 (it runs 1 below the bottom)
  });
  it('tube, wire and spline read their arguments by name; a 3D spline with end tangents is followed', () => {
    const r = importPyCad(PRE + `w = s3d.tube('rim', d=190, d_in=135, h=56)
p = s3d.spline([(0, 0, 650), (100, 0, 710), (217, 0, 850), (0, 0, 907)], tangents=((1, 0, 1), (-1, 0, 0)))
loop = s3d.wire('loop', path=p, d=28)
s3d.join(w, loop)
`);
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).toMatch(/end tangents/);
    const sk = feats(r).find((f) => f.type === 'sketch3d')!;
    expect(JSON.stringify(sk).length).toBeGreaterThan(500);
  });
  it('gear(name, teeth, module, width, bore=) is an extruded involute outline with its bore', () => {
    const r = importPyCad(PRE + 's3d.gear("spur", 18, 6, 36, bore=14)\n');
    expect(r.report.skipped).toEqual([]);
    const sk = feats(r).find((f) => f.type === 'sketch')!;
    const lines = sk.entities.filter((e: any) => e.type === 'line');
    expect(lines.length).toBe(18 * 23);   // per tooth: 2 flanks of 9 points, a root point under each, the tip middle, 2 on the root circle
    expect(sk.entities.some((e: any) => e.type === 'circle')).toBe(true);
    const xs = sk.points.map((p: any) => Math.hypot(p.x, p.y));
    expect(Math.max(...xs)).toBeCloseTo(6 * 18 / 2 + 6, 6);           // tip circle
    expect(Math.min(...xs.filter((x: number) => x > 10))).toBeCloseTo(6 * 18 / 2 - 7.5, 6);   // root circle
    expect(feats(r).find((f) => f.type === 'extrude')!.depth).toBe('=36');
    expect(r.report.notes.join(' ')).toMatch(/involute/);
  });
});

describe('pycad: the ventilator', () => {
  it('torus and ring by name, stroke() of a 2D spline, and a sweep that grows along a straight path', () => {
    const r = importPyCad(PRE + `ob = s3d.torus('guard_ring', d=60, d_wire=2)
profile = s3d.stroke(s3d.spline([(-8, -9), (0, 0), (8, 4)]), t=1)
blade = s3d.sweep('blade', profile, path=[(27, 0, 0), (141, 0, 0)], scale=5)
blades = s3d.at(blade, on=s3d.ring(n=6, r=0, start=30))
s3d.assembly('fan', ob, s3d.group('blades', blades))
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['guard_ring', 'blades']);
    const bl = parts[1].part.features as Array<Record<string, any>>;
    expect(bl.filter((f) => f.type === 'loft')).toHaveLength(6);
    expect(r.report.notes.join(' ')).toMatch(/stroke\(\)/);
    expect(r.report.notes.join(' ')).toMatch(/sweep\(scale=\) along a straight path is a loft/);
    // along a bent path it is lofted through scaled stations along the path
    const bent = importPyCad(PRE + 'b = s3d.box("b", 1, 1, 1)\ns = s3d.sweep("s", s3d.rect(2, 2), [(0, 0, 0), (10, 0, 0), (10, 10, 0)], scale=2)\n');
    expect(bent.report.skipped).toEqual([]);
    expect(feats(bent).some((f) => f.type === 'loft')).toBe(true);
  });
});

describe('pycad: casters on a stand', () => {
  it('a joint inside a part that is placed later moves with it, and the piece it moves becomes its own part', () => {
    const r = importPyCad(PRE + `def caster():
    fork = s3d.box('fork', 30, 30, 40)
    wheel = s3d.at(s3d.group('wheel', s3d.at(s3d.cylinder('tyre', 50, 20), x=-10, z=25, ry=90)), z=-30)
    part = s3d.group('caster', fork, wheel)
    s3d.joint('spin', wheel, s3d.local(part, 0, 0, -5), kind='continuous', axis='+X')
    return part

def mirrored(x=5):
    a = s3d.box('m', 10, 10, 10)
    return s3d.transform(a, mirror='x', x=x)

def stand():
    base = s3d.box('base', 400, 100, 20)
    c = s3d.at(caster(), x=150, z=-40)
    s3d.joint('swivel', c, s3d.local(base, 150, 0, 0), kind='continuous', axis='+Z')
    return s3d.assembly('stand', base, c, s3d.at(mirrored(), x=-150))
`);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['base', 'caster', 'm', 'wheel']);
    expect(r.report.built).toContain('hinge spin (-180 to 180 degrees)');
    expect(r.report.notes.join(' ')).toMatch(/joint spin: wheel moves inside caster, so it is made a part of its own/);
    expect(r.report.notes.join(' ')).toMatch(/transform\(mirror=\.\.\., x=\.\.\.\) mirrors the shape first/);
    // the spin joint's pin sits where the caster was placed: x = 150, z = -45
    const wheel = feats(r).find((f) => f.name === 'wheel')!;
    const pin = (wheel.part.features as Array<Record<string, any>>).find((f) => f.type === 'plane' && f.mode === 'frame' && f.origin)!;
    const o = pin.origin.map((v: number, i: number) => v + wheel.place.o[i]);
    expect(o[0]).toBeCloseTo(150, 6);
    expect(o[2]).toBeCloseTo(-45, 6);
  });
});

describe('pycad: a hinge inside a sliding part', () => {
  it('a piece hinged inside a part that slides stays in that part, its joint not live and named in a note; a wheel in a turning caster still becomes its own part', () => {
    const r = importPyCad(PRE + `def boom():
    beam = s3d.box('beam', 40, 400, 40)
    hook = s3d.at(s3d.group('hook', s3d.box('shank', 10, 10, 60)), y=180, z=-60)
    part = s3d.group('boom', beam, hook)
    s3d.joint('swing', hook, s3d.local(beam, 0, 180, 0), kind='revolute', axis='-X', range=(-90, 0))
    return part

def caster():
    fork = s3d.box('fork', 30, 30, 40)
    wheel = s3d.group('wheel', s3d.at(s3d.cylinder('tyre', 50, 20), z=-30, ry=90))
    part = s3d.group('caster', fork, wheel)
    s3d.joint('spin', wheel, s3d.local(fork, 0, 0, -5), kind='continuous', axis='+X')
    return part

def crane():
    base = s3d.box('base', 400, 400, 20)
    b = s3d.at(boom(), z=500)
    c = s3d.at(caster(), x=150, z=-40)
    s3d.joint('slide', b, s3d.local(base, 0, 0, 500), kind='prismatic', axis='+Y', range=(0, 200))
    s3d.joint('swivel', c, s3d.local(base, 150, 0, 0), kind='continuous', axis='+Z')
    return s3d.assembly('crane', base, b, c)
`);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['base', 'boom', 'caster', 'wheel']);
    const notes = r.report.notes.join(' ');
    expect(notes).toMatch(/joint swing was not made live: hook stays fixed inside boom, which slides on slide/);
    expect(notes).toMatch(/joint spin: wheel moves inside caster, so it is made a part of its own/);
    expect([...new Set(feats(r).filter((f) => f.type === 'mate').map((f) => f.name.split(' ')[0]))]).toEqual(['slide', 'swivel', 'spin']);
  });
});

describe('pycad: dent() and a skirt lofted round a seat', () => {
  it('dent() cuts a ball at each frame, depth deep and as curved as the middle of the hollow Sand3D presses, all in one boolean; a snap after it lands in the hollows', () => {
    const r = importPyCad(PRE + `pad = s3d.box('pad', 200, 100, 40)
spots = s3d.snap(pad, [(-50, 0, 100), (50, 0, 100)])
s3d.dent(pad, spots, 30, 10)
again = s3d.snap(pad, spots)
Z = again[0].origin.z
`);
    expect(r.report.skipped).toEqual([]);
    const f = feats(r);
    const balls = f.filter((x) => x.type === 'sphere' && x.name === 'pad dent');
    // r 30 and 10 deep: a ball as curved as the middle of the hollow, radius 30^2 / (4 * 10) = 22.5, its bottom 10 under the top (z = 40)
    expect(balls.map((b) => b.radius)).toEqual([22.5, 22.5]);
    expect(balls.map((b) => b.center)).toEqual([[-50, 0, 52.5], [50, 0, 52.5]]);
    expect(balls.every((b) => b.op === 'newBody')).toBe(true);
    const cuts = f.filter((x) => x.type === 'combine');
    expect(cuts).toHaveLength(1);
    expect(cuts[0]).toMatchObject({ op: 'cut', tools: balls.map((b) => ({ body: b.body })) });
    // the second snap drops into the hollow: 10 under the top
    expect(Number((r.part.variables as Array<{ name: string; expr: string }>).find((v) => v.name === 'Z')!.expr)).toBeCloseTo(30, 6);
  });
  it('dent(points=) reads plain points in the shape\'s own space, or where it stands with coords="parent"; a point further than r presses nothing', () => {
    const r = importPyCad(PRE + `b = s3d.at(s3d.box('b', 40, 40, 20), x=100)
s3d.dent(b, points=[(0, 0, 20), (0, 0, 200)], r=10, depth=2)
c = s3d.at(s3d.box('c', 40, 40, 20), x=-100)
s3d.dent(c, points=[(-100, 5, 20)], r=10, depth=2, coords="parent")
`);
    expect(r.report.skipped).toEqual(['line 3: dent(): 1 point is further than r from the shape and presses nothing']);
    // r 10 and 2 deep: a ball of radius 10^2 / 8 = 12.5, its bottom 2 under the top (z = 20), over the point
    const balls = feats(r).filter((x) => x.type === 'sphere');
    expect(balls.map((x) => [x.center, x.radius])).toEqual([[[100, 0, 30.5], 12.5], [[-100, 5, 30.5], 12.5]]);
    expect(feats(r).filter((x) => x.type === 'combine')).toHaveLength(2);
  });
  it('dent() on a group, or without a radius and a depth, keeps the shape and says so', () => {
    const g = importPyCad(PRE + `g = s3d.group('g', s3d.box('a', 10, 10, 10))\ns3d.dent(g, [s3d.Frame((0, 0, 10))], 3, 1)\n`);
    expect(g.report.skipped).toEqual(['line 3: dent() was not made (it is pressed into a group: the importer dents one shape): the shape is kept without its dents']);
    const z = importPyCad(PRE + `b = s3d.box('a', 10, 10, 10)\ns3d.dent(b, [s3d.Frame((0, 0, 10))], 3, 0)\n`);
    expect(z.report.skipped).toEqual(['line 3: dent() was not made (a radius and a depth above 0 are needed): the shape is kept without its dents']);
  });
  it('loft(follow=True) of upright sections placed facing one way round a closed hem keeps them upright where the hem runs back against them', () => {
    const r = importPyCad(PRE + `import math
hem = s3d.superellipse(500, 460, 6, 0.04).loops[0].pts
drop = lambda x: 60 + 15 * math.cos(math.pi * x / 520) ** 2
skirt = s3d.loft('apron', *[s3d.at(s3d.superellipse(drop(x), 8, 6), x=x, y=y, z=-drop(x) / 2, ry=-90) for x, y in hem], follow=True, loop=True)
`);
    expect(r.report.skipped).toEqual([]);
    const planes = feats(r).filter((x) => x.type === 'plane' && x.mode === 'frame');
    expect(planes.length).toBeGreaterThan(10);
    // each section's tall side (its x) stays within a few degrees of upright all the way round
    for (const p of planes) expect(p.xDir[2]).toBeGreaterThan(0.99);
  });
});

describe('pycad: join() and cut() with a group', () => {
  it('a wire with sharp corners (built as a group of pieces) joined into a shape gives its pieces, each where the group places it', () => {
    const r = importPyCad(PRE + `plate = s3d.box('plate', 100, 100, 10)
rim = s3d.wire('rim', path=[(-50, -50, 10), (50, -50, 10), (50, 50, 10)], d=4)
s3d.join(plate, rim)
`);
    expect(r.report.skipped).toEqual([]);
    // two straight pieces and a ball in the corner, all in the plate's one part
    expect(r.part.kind).not.toBe('assembly');
    expect(feats(r).filter((f) => f.type === 'sweep' || f.type === 'sphere').map((f) => f.type)).toEqual(['sweep', 'sweep', 'sphere']);
    expect(r.report.notes.join(' ')).not.toMatch(/made but not used/);
  });

  it('parses bare * keyword-only parameter separator, off-axis holes, and arc/slot loft outlines', () => {
    const r = importPyCad(PRE + `
def helper(a, *, b=10):
    return a + b
box = s3d.box('b', helper(30, b=10), 40, 20)
s3d.hole(box, d=8, on=s3d.Frame(origin=(0, 20, 10), normal=(0, 1, -0.25)), depth=15)
s0 = s3d.at(s3d.poly([s3d.arc(center=(0, 0), r=12, start=-60, end=240), (-4, -18), (4, -18)]), z=20)
s1 = s3d.at(s3d.poly([s3d.arc(center=(0, 0), r=10, start=-60, end=240), (-3, -15), (3, -15)]), z=35)
lip = s3d.loft('lip', s0, s1)
s3d.join(box, lip)
`);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).some((f) => f.type === 'hole')).toBe(true);
    expect(feats(r).some((f) => f.type === 'loft')).toBe(true);
  });

  it('shells revolved cones open at the bottom, closed hollows, and shapes with existing pockets/fillets', () => {
    const r = importPyCad(PRE + `
cap = s3d.shell(s3d.cone('cap', d=20, h=14, d2=16), t=1.5, open='bottom')
rim = s3d.extrude('rim', s3d.rect(w=60, d=40), h=12)
rim = s3d.pocket(rim, s3d.rect(w=20, d=10))
rim = s3d.shell(rim, t=2, open='top')
s3d.join(rim, s3d.at(cap, z=12))
`);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).filter((f) => f.type === 'revolve')).toHaveLength(2);
  });

  it('maps start/end fillet edge names and builds wires along 2D poly/ellipse outlines and closed filleted polygons', () => {
    const r = importPyCad(PRE + `
foot = s3d.loft('foot', s3d.station(z=0, w=20, d=20), s3d.station(z=15, w=12, d=12))
foot = s3d.fillet(foot, r=2, edges='end')
rail = s3d.wire('rail', path=s3d.poly([(-40, 0), (-20, 20), s3d.arc(center=(0, 0), r=20, start=135, end=45), (40, 0)]), d=6, closed=False)
ring = s3d.wire('ring', path=s3d.ellipse(w=30, d=20), d=4)
bumper = s3d.wire('bumper', path=[(-30, -20, 0), (30, -20, 0), (30, 20, 0), (-30, 20, 0)], d=6, closed=True, fillet=8)
s3d.assembly('a', foot, rail, ring, bumper)
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['foot', 'rail', 'ring', 'bumper']);
    expect((parts[0].part.features as any[]).some((f) => f.type === 'fillet')).toBe(true);
    expect((parts[1].part.features as any[]).some((f) => f.type === 'sweep')).toBe(true);
    expect((parts[2].part.features as any[]).filter((f) => f.type === 'sweep')).toHaveLength(2);
    expect((parts[3].part.features as any[]).filter((f) => f.type === 'sweep')).toHaveLength(2);
  });

  it('scales full-turn revolves, rotated-section lofts, and accepts unplaced profiles in loft()', () => {
    const r = importPyCad(PRE + `
ring = s3d.scale(s3d.torus('ring', d=40, d_wire=6), s=(1, 0.8, 1))
apple = s3d.scale(s3d.revolve('apple', s3d.poly([(0, 0), s3d.spline([(12, 2), (20, 15), (14, 30), (0, 28)])])), s=(1, 0.9, 1))
slab = s3d.loft('slab', s3d.rect(w=40, d=30), s3d.at(s3d.rect(w=30, d=20), z=8))
s3d.assembly('a', ring, apple, slab)
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['ring', 'apple', 'slab']);
    expect((parts[0].part.features as any[]).some((f) => f.type === 'importStep')).toBe(true);
    expect((parts[1].part.features as any[]).some((f) => f.type === 'importStep')).toBe(true);
    expect((parts[2].part.features as any[]).some((f) => f.type === 'loft')).toBe(true);
  });

  it('supports iter/next, tangent_arc after spline, arc(through=, to=), and grid(stagger=True)', () => {
    const r = importPyCad(PRE + `
def val(xs):
    return next(iter(xs), 10)
p1 = s3d.poly([(0, 0), s3d.spline([(10, 0), (20, 4), (30, 12)]), s3d.tangent_arc((30, 24)), (0, 24)])
p2 = s3d.poly([(0, -20), (15, 10), s3d.arc(through=(0, 20), to=(-15, 10))])
b1 = s3d.extrude('b1', p1, h=val([]))
b2 = s3d.extrude('b2', p2, h=val([12]))
pegs = s3d.at(s3d.cylinder('peg', d=4, h=8), on=s3d.grid(2, 2, 10, 10, stagger=True))
s3d.assembly('a', b1, b2, s3d.group('pegs', pegs))
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['b1', 'b2', 'pegs']);
    expect((parts[2].part.features as any[]).filter((f) => f.type === 'extrude')).toHaveLength(4);
  });

  it('mirrors shapes with holes, pockets, bevels, and partial revolves', () => {
    const r = importPyCad(PRE + `
a = s3d.box('a', 30, 20, 10)
a = s3d.hole(a, d=6, on=(8, 0))
a = s3d.pocket(a, s3d.rect(6, 4), depth=4, on=s3d.Frame(origin=(-6, 0, 10)))
b = s3d.transform(s3d.copy(a), mirror='x', x=50)
rev = s3d.revolve('rev', s3d.poly([(5, 0), (15, 0), (15, 8), (5, 8)]), angle=90)
rev_m = s3d.transform(s3d.copy(rev), mirror='x')
s3d.assembly('m', a, b, rev, rev_m)
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['a', 'a_2', 'rev', 'rev_2']);
    expect((parts[1].part.features as any[]).some((f) => f.type === 'hole')).toBe(true);
    expect((parts[3].part.features as any[]).some((f) => f.type === 'revolve')).toBe(true);
  });

  it('supports Group.children, spline duplicate-point dedup, 360-deg arc wire, and sweep/along on 2D outlines', () => {
    const r = importPyCad(PRE + `
g = s3d.group('g', s3d.box('b1', 10, 10, 5), s3d.at(s3d.box('b2', 10, 10, 5), x=20))
u = s3d.join(s3d.box('base', 40, 20, 4), *g.children)
sp = s3d.revolve('bottle', s3d.poly([(0, 0), s3d.spline([(10, 0), (10, 10), (10, 10), (8, 20)]), (0, 20)]))
ring = s3d.wire('ring', s3d.arc(center=(0, 0), r=20, start=0, end=360), d=4)
coil = s3d.sweep('coil', s3d.circle(d=4), s3d.ellipse(w=40, d=24))
pegs = s3d.at(s3d.cylinder('p', d=3, h=5), on=s3d.along(s3d.circle(d=30), count=4))
s3d.assembly('a', u, sp, ring, coil, s3d.group('pegs', pegs))
`);
    expect(r.report.skipped).toEqual([]);
    const parts = feats(r).filter((f) => f.type === 'insertPart');
    expect(parts.map((p) => p.name)).toEqual(['base', 'bottle', 'ring', 'coil', 'pegs']);
    expect((parts[2].part.features as any[]).filter((f) => f.type === 'sweep')).toHaveLength(2);
    expect((parts[3].part.features as any[]).filter((f) => f.type === 'sweep')).toHaveLength(2);
    expect((parts[4].part.features as any[]).filter((f) => f.type === 'extrude')).toHaveLength(4);
  });

  it('joins shapes that already have split() or bevels plus attached solids', () => {
    const r = importPyCad(PRE + `
a = s3d.box('a', 20, 20, 20)
a = s3d.split(a, s3d.Frame(origin=(0, 0, 12), normal=(0, 0, 1)), keep='below')
b = s3d.box('b', 16, 16, 10)
b = s3d.fillet(b, r=2, edges='top')
b = s3d.join(b, s3d.at(s3d.box('lug', 6, 6, 6), x=8))
c = s3d.join(s3d.box('base', 60, 40, 5), s3d.at(a, z=5), s3d.at(b, x=20, z=5))
`);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).some((f) => f.type === 'fillet')).toBe(true);
    expect(feats(r).some((f) => f.type === 'combine')).toBe(true);
  });

  it('fillets and chamfers extruded ellipse rims without skipping', () => {
    const r = importPyCad(PRE + `
e1 = s3d.extrude('e1', s3d.ellipse(w=40, d=24), h=10)
e1 = s3d.fillet(e1, r=2, edges='top')
e1 = s3d.chamfer(e1, d=1.5, edges='bottom')
`);
    expect(r.report.skipped).toEqual([]);
    expect(feats(r).some((f) => f.type === 'fillet')).toBe(true);
    expect(feats(r).some((f) => f.type === 'chamfer')).toBe(true);
  });
});
