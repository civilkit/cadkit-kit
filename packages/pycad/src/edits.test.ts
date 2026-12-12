// material looks, split, fillet, shell on a loft and placement after transform: what the importer writes (no kernel)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { importPyCad } from './index';
import { MATERIALS, SAND3D_PRESETS } from './interpret';

const PRE = 'import sand3d as s3d\n';
type Look = { color?: string; finish?: string; roughness?: number; metallic?: number; clearcoat?: number; opacity?: number };
const looks = (src: string): { body: Record<string, Look>; face: Record<string, Look>; notes: string[] } => {
  const r = importPyCad(PRE + src);
  return { body: (r.part.appearance ?? {}) as Record<string, Look>, face: (r.part.faceAppearance ?? {}) as Record<string, Look>, notes: r.report.notes };
};

describe('material()', () => {
  it('carries colour, roughness, metallic, clear coat and opacity into the look of the body, keyed by the feature that made it', () => {
    const l = looks('b = s3d.box("B", 10, 20, 5)\ns3d.material(b, "glossy_plastic", color="#c4121c", roughness=0.12, clearcoat=1.0)\n');
    expect(l.body).toEqual({ F2: { color: '#c4121c', finish: 'plastic', roughness: 0.12, metallic: 0, clearcoat: 1 } });
    // the faces of the shape carry colour and PBR values too (a face look cannot hold a clear coat)
    expect(l.face).toEqual({ 'F2.*': { color: '#c4121c', finish: 'plastic', roughness: 0.12, metallic: 0 } });
    const m = looks('w = s3d.cylinder("W", 10, 4)\ns3d.material(w, "aluminium", color="#c9ccd0", roughness=0.3, metallic=1.0)\n');
    expect(m.body.F2).toEqual({ color: '#c9ccd0', finish: 'brushed', roughness: 0.3, metallic: 1 });
    const g = looks('w = s3d.cylinder("W", 10, 4)\ns3d.material(w, "plastic", color="#336699", opacity=0.4)\n');
    expect(g.body.F2.opacity).toBe(0.4);
    expect(g.face['F2.*'].opacity).toBeUndefined();
  });
  it('every one of the 22 Sand3D presets has a colour, a finish of the app and PBR values', () => {
    expect(SAND3D_PRESETS).toHaveLength(22);
    for (const kind of SAND3D_PRESETS) {
      const l = looks(`b = s3d.sphere("${kind}", 40)\ns3d.material(b, "${kind}")\n`).body.F1;
      expect(l.color, kind).toMatch(/^#[0-9a-f]{6}$/);
      expect(['matte', 'plastic', 'chrome', 'glass', 'brushed'], kind).toContain(l.finish);
      expect(l.roughness, kind).toBeGreaterThanOrEqual(0);
      expect(l.roughness, kind).toBeLessThanOrEqual(1);
      expect([0, 1], kind).toContain(l.metallic);
      expect(l).toMatchObject(MATERIALS[kind]);
    }
    const of = (kind: string): Look => looks(`b = s3d.sphere("s", 40)\ns3d.material(b, "${kind}")\n`).body.F1;
    expect(of('chrome').metallic).toBe(1);
    expect(of('oak').metallic).toBe(0);
    expect(of('glossy_plastic').clearcoat).toBe(1);
    expect(of('glass').opacity).toBeLessThan(1);
    expect(of('rubber').roughness).toBeGreaterThan(of('glossy_plastic').roughness!);
  });
  it('a value the call gives changes the preset; the nearest call wins on a group', () => {
    const l = looks('a = s3d.box("A", 10, 10, 10)\nb = s3d.at(s3d.box("B", 10, 10, 10), x=30)\ns3d.material(b, "steel", roughness=0.9)\ng = s3d.group("g", a, b)\ns3d.material(g, "oak")\ns3d.assembly("x", g)\n');
    const vals = Object.values(l.body);
    expect(vals.map((v) => v.color).sort()).toEqual([MATERIALS.oak.color, MATERIALS.steel.color].sort());
    expect(vals.find((v) => v.color === MATERIALS.steel.color)).toMatchObject({ roughness: 0.9, metallic: 1 });
  });
  it('in an assembly the look of a body is keyed by its feature and the insert', () => {
    const l = looks('a = s3d.box("A", 10, 10, 10)\ns3d.material(a, "rubber", color="#1b1c1f", roughness=0.6)\nb = s3d.at(s3d.cylinder("B", 10, 10), x=30)\ns3d.material(b, "chrome")\ns3d.assembly("two", a, b)\n');
    expect(l.body['F1002@F1']).toEqual({ color: '#1b1c1f', finish: 'matte', roughness: 0.6, metallic: 0 });
    expect(l.body['F2002@F2']).toMatchObject({ color: MATERIALS.chrome.color, finish: 'chrome', metallic: 1 });
  });
  it('a shape joined into another keeps its own colour on its faces; the body has the look of the shape it started with', () => {
    const l = looks('a = s3d.box("A", 10, 10, 10)\ns3d.material(a, "oak")\nb = s3d.at(s3d.box("B", 4, 4, 4), z=10)\ns3d.material(b, "steel")\ns3d.join(a, b)\n');
    expect(Object.keys(l.body)).toEqual(['F2']);
    expect(l.body.F2.color).toBe(MATERIALS.oak.color);
    expect(Object.values(l.face).map((v) => v.color).sort()).toEqual([MATERIALS.oak.color, MATERIALS.steel.color].sort());
  });
  it('transmission is not drawn and a light is drawn in its colour only, each with a note', () => {
    const l = looks('a = s3d.box("A", 10, 10, 10)\ns3d.material(a, "water", color="#9dcec7", roughness=0.14, transmission=0.3)\n');
    expect(l.body.F2).toMatchObject({ color: '#9dcec7', roughness: 0.14 });
    expect(l.body.F2.opacity).toBeUndefined();
    expect(l.notes.join(' ')).toMatch(/transmission=\) is not drawn/);
    expect(looks('a = s3d.box("A", 10, 10, 10)\ns3d.material(a, "light", emission=5)\n').notes.join(' ')).toMatch(/gives light/);
  });
});

const feats = (src: string): Array<Record<string, any>> => importPyCad(PRE + src).part.features as Array<Record<string, any>>;   // eslint-disable-line @typescript-eslint/no-explicit-any
describe('split()', () => {
  it('keeps one side of the plane: a block on the other side is cut from the body of the shape', () => {
    const f = feats('b = s3d.box("B", 40, 30, 20)\ns3d.split(b, s3d.Frame((0, 0, 8)), keep="below")\n');
    expect(f.filter((x) => x.type !== 'sketch' && x.type !== 'plane').map((x) => `${x.type}/${x.op}`)).toEqual(['extrude/newBody', 'extrude/newBody', 'combine/cut']);
    const [body, block, cut] = f.filter((x) => x.type !== 'sketch' && x.type !== 'plane');
    expect(cut.target).toEqual({ body: body.body });
    expect(cut.tools).toEqual([{ body: block.body }]);
    // the block stands on the plane z = 8 and goes up, past the top of the box
    expect(f.find((x) => x.type === 'plane')!.offset).toBe('=8');
    expect(Number(String(block.depth).replace('=', ''))).toBeGreaterThan(12);
  });
  it('above is the default, and the side the normal of the frame points to', () => {
    const r = importPyCad(PRE + 'b = s3d.box("B", 40, 30, 20)\ns3d.split(b, s3d.Frame((0, 0, 8)))\n');
    expect(r.report.built).toContain('split of B (the part above the plane is kept)');
    const pl = (r.part.features as Array<Record<string, any>>).filter((x) => x.type === 'plane');   // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(pl.some((x) => x.flip === true)).toBe(true);   // the block goes down from z = 8
  });
  it('keep="both" gives both halves as a group; a plane that misses the shape leaves it whole and says so; a wrong keep stops with a reason', () => {
    const r = importPyCad(PRE + 'b = s3d.box("B", 40, 30, 20)\ng = s3d.split(b, s3d.Frame((0, 0, 8)), keep="both")\ns3d.assembly("a", g)\n');
    const part = (r.part.features as Array<Record<string, any>>)[0].part.features as Array<Record<string, any>>;   // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(part.filter((x) => x.type === 'combine')).toHaveLength(2);
    expect(part.filter((x) => x.type === 'extrude' && /^B_(above|below)$/.test(x.name)).map((x) => x.name)).toEqual(['B_above', 'B_below']);
    const miss = importPyCad(PRE + 'b = s3d.box("B", 40, 30, 20)\ns3d.split(b, s3d.Frame((0, 0, 50)), keep="below")\n');
    expect(miss.report.skipped.join(' ')).toMatch(/split\(\): the plane does not cross B/);
    expect((miss.part.features as unknown[]).length).toBe(2);
    const bad = importPyCad(PRE + 'b = s3d.box("B", 40, 30, 20)\ns3d.split(b, s3d.Frame((0, 0, 5)), keep="left")\n');
    expect(bad.report.skipped.join(' ')).toMatch(/keep='left'/);
  });
});

describe('fillet(), chamfer() and soften() on turned and lofted shapes', () => {
  const edgesOf = (src: string, type = 'fillet'): Array<{ faces: string[]; at: number[] }> => (feats(src).find((x) => x.type === type)?.edges ?? []) as Array<{ faces: string[]; at: number[] }>;
  const REV = 'c = s3d.revolve("c", [(0, 0), (20, 0), (20, 10), (8, 10), (8, 25), (0, 25)])\n';
  it('a turned shape: top, bottom and side name its circular edges by the level of the outline; a point on the axis is no edge', () => {
    expect(edgesOf(REV + 's3d.fillet(c, 2, edges="top")\n')).toEqual([{ faces: ['F3.S.e4', 'F3.S.e5'], at: [8, 0, 25] }]);
    expect(edgesOf(REV + 's3d.fillet(c, 2, edges="bottom")\n')).toEqual([{ faces: ['F3.S.e1', 'F3.S.e2'], at: [20, 0, 0] }]);
    expect(edgesOf(REV + 's3d.fillet(c, 2, edges="side")\n').map((e) => e.at)).toEqual([[20, 0, 10], [8, 0, 10]]);
    expect(edgesOf(REV + 's3d.fillet(c, 2)\n')).toHaveLength(4);
    // sides that run on smoothly into an arc make no edge
    const smooth = importPyCad(PRE + 'c = s3d.revolve("c", s3d.poly([(0, 0), (20, 0), s3d.arc(center=(20, 10), r=10, start=-90, end=90), (0, 20)]))\ns3d.fillet(c, 1)\n');
    expect(smooth.report.skipped.join(' ')).toMatch(/fillet of edges that this shape does not have/);
  });
  it('a loft: top is the rim of its last section, bottom of its first; a smooth side is two faces, a side through polygons one face per line', () => {
    const smooth = edgesOf('c = s3d.loft("c", s3d.station(0, 30, 30), s3d.station(20, 40, 40), s3d.station(40, 24, 24))\ns3d.fillet(c, 2, edges="top")\n');
    expect(smooth).toEqual([{ faces: ['F6.C1', 'F6.S.e1~1'], at: [0, 12, 40] }, { faces: ['F6.C1', 'F6.S.e1~2'], at: [0, -12, 40] }]);
    const rect = 'c = s3d.loft("c", s3d.at(s3d.rect(30, 20), z=0), s3d.at(s3d.rect(20, 14), z=25))\n';
    expect(edgesOf(rect + 's3d.fillet(c, 2, edges="bottom")\n').map((e) => e.faces)).toEqual([['F4.C0', 'F4.S.e1'], ['F4.C0', 'F4.S.e2'], ['F4.C0', 'F4.S.e3'], ['F4.C0', 'F4.S.e4']]);
    expect(edgesOf(rect + 's3d.fillet(c, 2, edges="side")\n').map((e) => e.faces)).toEqual([['F4.S.e1', 'F4.S.e2'], ['F4.S.e2', 'F4.S.e3'], ['F4.S.e3', 'F4.S.e4'], ['F4.S.e4', 'F4.S.e1']]);
    expect(edgesOf(rect + 's3d.chamfer(c, 2)\n', 'chamfer')).toHaveLength(12);
    // an end that is a point has no rim
    expect(edgesOf('c = s3d.loft("c", s3d.station(0, 30, 30), s3d.station(20, 40, 40), s3d.station(40, 0, 0))\ns3d.fillet(c, 2)\n').map((e) => e.faces[0])).toEqual(['F6.C0', 'F6.C0']);
  });
  it('what the kernel is known not to do is left out with the reason: a loft after a cut or a split, the chamfer of a smooth rim, a ball', () => {
    const loft = 'c = s3d.loft("c", s3d.station(0, 30, 30), s3d.station(20, 40, 40), s3d.station(40, 24, 24))\n';
    const after = importPyCad(PRE + loft + 's3d.split(c, s3d.Frame((0, 0, 30)), keep="below")\ns3d.fillet(c, 2, edges="bottom")\n');
    expect(after.report.skipped.join(' ')).toMatch(/fillet\(\) of c after it was cut or split was not made: .*EDGE_OFF_SURFACE.*Put the fillet before the cut/);
    expect((after.part.features as Array<{ type: string }>).some((x) => x.type === 'fillet')).toBe(false);
    const before = importPyCad(PRE + loft + 's3d.fillet(c, 2, edges="bottom")\ns3d.split(c, s3d.Frame((0, 0, 30)), keep="below")\n');
    expect(before.report.skipped).toEqual([]);
    expect((before.part.features as Array<{ type: string }>).map((x) => x.type).filter((x) => x !== 'sketch' && x !== 'plane')).toEqual(['loft', 'fillet', 'extrude', 'combine']);
    expect(importPyCad(PRE + loft + 's3d.chamfer(c, 2, edges="top")\n').report.skipped.join(' ')).toMatch(/chamfer\(\) of the rim of the smooth loft c was not made: .*blendUnsupported/);
    expect(importPyCad(PRE + 'b = s3d.fillet(s3d.sphere("b", 30), 2)\n').report.skipped.join(' ')).toMatch(/fillet on a ball \(it has no edges\)/);
  });
  it('soften() is the fillet of every edge', () => {
    const r = importPyCad(PRE + 'c = s3d.soften(s3d.box("c", 30, 20, 10), 2)\n');
    expect(r.report.skipped).toEqual([]);
    expect(((r.part.features as Array<Record<string, any>>).find((x) => x.type === 'fillet')!.edges as unknown[]).length).toBe(12);   // eslint-disable-line @typescript-eslint/no-explicit-any
  });
});

describe('shell() on a loft through stations', () => {
  const LOFT = 'c = s3d.loft("c", s3d.station(0, 30, 30), s3d.station(20, 40, 40), s3d.station(40, 24, 24))\n';
  const lofts = (src: string): Array<Record<string, any>> => feats(src).filter((x) => x.type === 'loft');   // eslint-disable-line @typescript-eslint/no-explicit-any
  const stations = (src: string): Array<{ z: number; r: number }> => {
    const f = feats(src), cut = f.find((x) => x.type === 'loft' && x.op === 'cut')!;
    return (cut.sketches as string[]).map((id) => { const sk = f.find((x) => x.id === id)!, pl = f.find((x) => x.id === sk.plane.id); return { z: pl ? Number(String(pl.offset).replace('=', '')) : 0, r: sk.entities[0].r }; });
  };
  it('closed: a smaller loft through the same stations is cut from it, each outline drawn in by the wall, the ends the wall thick', () => {
    expect(lofts(LOFT + 's3d.shell(c, 2)\n').map((x) => x.op)).toEqual(['add', 'cut']);
    const st = stations(LOFT + 's3d.shell(c, 2)\n');
    expect(st.map((x) => x.r)).toEqual([13, 18, 10]);
    expect(st.map((x) => x.z)).toEqual([2, 20, 38]);
  });
  it('open at the top, the bottom or both: the hollow runs out past that end', () => {
    const top = stations(LOFT + 's3d.shell(c, 2, open="top")\n').map((x) => x.z);
    expect(top[0]).toBe(2);
    expect(top[2]).toBeGreaterThan(40);
    const both = stations(LOFT + 's3d.shell(c, 2, open="top bottom")\n').map((x) => x.z);
    expect(both[0]).toBeLessThan(0);
    expect(both[2]).toBeGreaterThan(40);
  });
  it('the report says the wall is approximate; a wall too thick, or an opening that is not an end, leaves the loft solid with the reason', () => {
    const r = importPyCad(PRE + LOFT + 's3d.shell(c, 2)\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).toMatch(/shell\(\) of the loft c: the wall of 2 is approximate.*measured in the planes of the stations, not square to the surface/);
    expect(r.report.built).toContain('shell of c (closed)');
    const thick = importPyCad(PRE + LOFT + 's3d.shell(c, 13)\n');
    expect(thick.report.skipped.join(' ')).toMatch(/shell\(\) was not made \(the wall is too thick for the shape\): the shape is left solid/);
    expect((thick.part.features as Array<{ type: string }>).filter((x) => x.type === 'loft')).toHaveLength(1);
    expect(importPyCad(PRE + LOFT + 's3d.shell(c, 2, open="+X")\n').report.skipped.join(' ')).toMatch(/a loft is opened at "end" \(its last section\) or "start"/);
  });
  it('a superellipse station keeps its kind: the outline of the hollow is the same curve, narrower and lower by twice the wall', () => {
    const f = feats('c = s3d.loft("c", s3d.station(0, 30, 20, n=2.4), s3d.station(40, 40, 30, n=2.4))\ns3d.shell(c, 2, open="top")\n');
    const cut = f.find((x) => x.type === 'loft' && x.op === 'cut')!, sk = f.find((x) => x.id === cut.sketches[0])!;
    const xs = sk.points.filter((p: { id: string }) => p.id !== 'O').map((p: { x: number }) => p.x), ys = sk.points.filter((p: { id: string }) => p.id !== 'O').map((p: { y: number }) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(26, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(16, 6);
    expect(sk.entities[0].type).toBe('spline');
  });
});

describe('at() after transform()', () => {
  // the features without their ids (the two programs make the same shapes, in the same places)
  const shape = (src: string): string => JSON.stringify(feats(src));
  it('sets its values in the frame the shape was placed in, not along the axes transform() turned: the wheel of the mouse', () => {
    const turnedThenPlaced = shape('w = s3d.cylinder("wheel", 20, 6)\nw = s3d.transform(w, ry=90)\nw = s3d.at(w, y=-50, z=30)\n');
    const inOne = shape('w = s3d.cylinder("wheel", 20, 6)\nw = s3d.transform(w, ry=90, y=-50, z=30)\n');
    expect(turnedThenPlaced).toBe(inOne);
    // before the fix the wheel went along its turned axes: z = 30 moved it along the world's x
    const f = feats('w = s3d.cylinder("wheel", 20, 6)\nw = s3d.transform(w, ry=90)\nw = s3d.at(w, y=-50, z=30)\n');
    // (the circle is drawn on the right plane, whose x is the world's -z and whose y is the world's y)
    const sk = f.find((x) => x.type === 'sketch')!;
    expect(sk.plane).toEqual({ kind: 'std', id: 'right' });
    expect(sk.points.find((p: { id: string }) => p.id === 'p1')).toMatchObject({ x: -30, y: -50 });
  });
  it('keeps the values it is not given, the move of transform() among them', () => {
    expect(shape('b = s3d.transform(s3d.box("b", 10, 20, 5), x=7, rz=90)\nb = s3d.at(b, z=3)\n')).toBe(shape('b = s3d.at(s3d.box("b", 10, 20, 5), x=7, z=3, rz=90)\n'));
    expect(shape('b = s3d.transform(s3d.at(s3d.box("b", 10, 20, 5), x=4), rx=90)\nb = s3d.at(b, y=9)\n')).toBe(shape('b = s3d.at(s3d.box("b", 10, 20, 5), x=4, y=9, rx=90)\n'));
    // two turns folded into the three angles of at()
    expect(shape('b = s3d.transform(s3d.transform(s3d.box("b", 10, 20, 5), rx=90), rz=30)\nb = s3d.at(b, x=12)\n')).toBe(shape('b = s3d.at(s3d.box("b", 10, 20, 5), x=12, rx=90, rz=30)\n'));
  });
  it('transform() after at(), and transform() alone, are as before: the whole thing moves as under a parent', () => {
    const f = feats('d = s3d.at(s3d.box("door", 30, 2, 60), x=15)\nd = s3d.transform(d, rz=90)\n');
    // the door stood from x = 0 to 30; opened by 90 degrees about the hinge at x = 0 it runs along y
    const sk = f.find((x) => x.type === 'sketch')!;
    const xs = sk.points.filter((p: { id: string }) => p.id !== 'O').map((p: { x: number }) => p.x), ys = sk.points.filter((p: { id: string }) => p.id !== 'O').map((p: { y: number }) => p.y);
    expect([Math.min(...xs), Math.max(...xs)].map((v) => Math.round(v))).toEqual([-1, 1]);
    expect([Math.min(...ys), Math.max(...ys)].map((v) => Math.round(v))).toEqual([0, 30]);
  });
  it('a group that was turned and then placed: the same rule', () => {
    const a = importPyCad(PRE + 'g = s3d.group("g", s3d.box("b", 10, 20, 5))\ng = s3d.transform(g, rz=90)\ng = s3d.at(g, x=40)\ns3d.assembly("a", g)\n');
    const b = importPyCad(PRE + 'g = s3d.group("g", s3d.box("b", 10, 20, 5))\ng = s3d.at(g, x=40, rz=90)\ns3d.assembly("a", g)\n');
    expect(JSON.stringify(a.part.features)).toBe(JSON.stringify(b.part.features));
    expect((a.part.features as Array<{ place: { o: number[] } }>)[0].place.o).toEqual([40, 0, 0]);
  });
});

describe('the mouse (samples/mouse.py): shell, fillet, split, material and at() after transform() written as a Sand3D author writes them', () => {
  const r = importPyCad(readFileSync(process.cwd() + '/packages/pycad/samples/mouse.py', 'utf8'), 'mouse.py');
  it('imports whole: six parts, nothing skipped, the approximate walls said', () => {
    const parts = (r.part.features as Array<{ type: string; name: string }>).filter((x) => x.type === 'insertPart');
    expect(parts.map((x) => x.name)).toEqual(['lower_body', 'top_shell', 'scroll_wheel', 'dpi_button', 'side_button_0', 'side_button_1']);
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.filter((n) => /the wall of .* is approximate/.test(n))).toHaveLength(2);
  });
  it('every body has its look: the clear-coated red shell, the dark base, the metal wheel', () => {
    const a = r.part.appearance as Record<string, Look>;
    const of = (insert: string): Look => a[Object.keys(a).find((k) => k.endsWith('@' + insert))!];
    expect(Object.keys(a)).toHaveLength(6);
    expect(of('F1')).toEqual({ color: '#1b1c1f', finish: 'matte', roughness: 0.6, metallic: 0 });
    expect(of('F2')).toEqual({ color: '#c4121c', finish: 'plastic', roughness: 0.12, metallic: 0, clearcoat: 1 });
    expect(of('F3')).toEqual({ color: '#c9ccd0', finish: 'brushed', roughness: 0.3, metallic: 1 });
    expect(of('F4').color).toBe('#2b2d31');
  });
  // (where the wheel stands is checked against the kernel, in edits.kernel.test.ts: its box)
});
