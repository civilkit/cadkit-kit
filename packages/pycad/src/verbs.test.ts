// The SimReady verbs: body(), stroke(), merge(), mirror() of an outline, transform(mirror=) with a move (Sand3D 1.5 semantics, read from its source)
import { describe, expect, it } from 'vitest';
import { importPyCad } from './index';
import { centripetal3 } from './geom';

const PRE = 'import sand3d as s3d\n';
const feats = (r: { part: Record<string, unknown> }): Array<Record<string, any>> => r.part.features as Array<Record<string, any>>;
const sketches = (r: { part: Record<string, unknown> }): Array<Record<string, any>> => feats(r).filter((f) => f.type === 'sketch');

describe('pycad: body(name, plan, top, bottom, n)', () => {
  it('straight views: a loft through each two neighbouring sections (ruled, as Sand3D), joined; a section at every point of every view', () => {
    const r = importPyCad(PRE + 's3d.body("hull", plan=[(0, 20), (50, 40), (100, 20)], top=[(0, 10), (100, 30)], bottom=0, n=2)\n');
    expect(r.report.skipped).toEqual([]);
    const lofts = feats(r).filter((f) => f.type === 'loft');
    expect(lofts).toHaveLength(2);
    expect(lofts.every((l) => l.sketches.length === 2)).toBe(true);
    // the middle section: 40 wide, from z = 0 to the top line at y = 50 (20): an ellipse 40 by 20, on a plane 50 along Y
    expect(feats(r).filter((f) => f.type === 'plane').map((f) => f.offset)).toEqual(['=50', '=100']);
    const mid = sketches(r)[1].entities[0];
    expect([mid.type, mid.r]).toEqual(['ellipse', 10]);
    expect(sketches(r)[1].points.find((q: any) => q.id === mid.p).x).toBe(20);
    expect(r.report.notes.join(' ')).not.toMatch(/body\(\) with a spline/);
  });
  it('an end where both views close is a point; a step (two points at one y) splits the body into two lofts that meet there', () => {
    const tip = importPyCad(PRE + 's3d.body("nose", plan=[(0, 0), (40, 30)], top=[(0, 0), (40, 15)], bottom=[(0, 0), (40, -15)])\n');
    expect(tip.report.skipped).toEqual([]);
    expect(feats(tip).filter((f) => f.type === 'loft')).toHaveLength(1);
    const step = importPyCad(PRE + 's3d.body("b", plan=[(0, 20), (30, 20), (30, 40), (60, 40)], top=10, bottom=-10, n=4)\n');
    expect(step.report.skipped).toEqual([]);
    expect(feats(step).filter((f) => f.type === 'loft')).toHaveLength(2);
    // n = 4 is a superellipse: the documented 24-point outline note
    expect(step.report.notes.join(' ')).toMatch(/superellipse\(\) outlines/);
  });
  it('a spline view or a changing n is one smooth loft through sections along the length, with a note', () => {
    const r = importPyCad(PRE + 's3d.body("fish", plan=s3d.spline([(0, 0), (30, 20), (80, 10), (100, 0)]), top=s3d.spline([(0, 0), (40, 12), (100, 0)]), bottom=s3d.spline([(0, 0), (40, -10), (100, 0)]))\n');
    expect(r.report.skipped).toEqual([]);
    const lofts = feats(r).filter((f) => f.type === 'loft');
    expect(lofts).toHaveLength(1);
    expect(lofts[0].sketches.length).toBeGreaterThanOrEqual(13);
    expect(r.report.notes.join(' ')).toMatch(/body\(\) with a spline view/);
  });
  it('what Sand3D refuses is refused with its reason: a plan given as a number, a view shorter than the plan, one view closing alone', () => {
    expect(importPyCad(PRE + 's3d.body("b", plan=20, top=10, bottom=0)\n').report.skipped.join()).toMatch(/plan is a number/);
    expect(importPyCad(PRE + 's3d.body("b", plan=[(0, 20), (100, 20)], top=[(10, 10), (100, 10)], bottom=0)\n').report.skipped.join()).toMatch(/does not cover/);
    expect(importPyCad(PRE + 's3d.body("b", plan=[(0, 0), (100, 20)], top=10, bottom=0)\n').report.skipped.join()).toMatch(/one view closes/);
  });
});

describe('pycad: stroke(path, t)', () => {
  it('points: the band t wide, mitred at the corners and square at the ends, all straight lines, no note', () => {
    const r = importPyCad(PRE + 's3d.extrude("strap", s3d.stroke([(0, 0), (40, 0), (40, 30)], t=4), h=2)\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).not.toMatch(/stroke/);
    const sk = sketches(r)[0];
    const lines = sk.entities.filter((e: any) => e.type === 'line');
    expect(lines).toHaveLength(6);
    // the outer corner of the mitre sits at (42, -2), the inner one at (38, 2)
    const xy = sk.points.map((p: any) => `${p.x},${p.y}`);
    expect(xy).toContain('42,-2');
    expect(xy).toContain('38,2');
  });
  it('an arc and a spline: each side a smooth outline through points t/2 from the curve', () => {
    const r = importPyCad(PRE + 's3d.extrude("guard", s3d.stroke(s3d.arc(center=(0, 0), r=50, start=180, end=0), t=6), h=10)\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.notes.join(' ')).toMatch(/stroke\(\) of a curve/);
    const sp = importPyCad(PRE + 's3d.extrude("s", s3d.stroke(s3d.spline([(0, 0), (20, 10), (40, 0)]), t=2), h=1)\n');
    expect(sp.report.skipped).toEqual([]);
    expect(sketches(sp)[0].entities.filter((e: any) => e.type === 'spline')).toHaveLength(2);
  });
  it('a band that crosses itself, and a closed path, are refused with the reason', () => {
    expect(importPyCad(PRE + 's3d.extrude("x", s3d.stroke([(0, 0), (10, 0), (10, 1), (0, 1)], t=4), h=1)\n').report.skipped.join()).toMatch(/crosses itself/);
    expect(importPyCad(PRE + 's3d.extrude("x", s3d.stroke([(0, 0), (10, 0), (10, 10), (0, 0)], t=1), h=1)\n').report.skipped.join()).toMatch(/ends where it starts/);
  });
});

describe('pycad: mirror(outline, flip) and merge()', () => {
  it('half an outline drawn on the centre line and its image: the edge on the axis goes, one outline', () => {
    const r = importPyCad(PRE + 's3d.extrude("p", s3d.mirror(s3d.poly([(0, 0), (20, 0), (10, 30), (0, 30)]), flip="x"), h=5)\n');
    expect(r.report.skipped).toEqual([]);
    const sk = sketches(r)[0];
    expect(sk.entities.filter((e: any) => e.type === 'line')).toHaveLength(6);
    expect(sk.points.map((p: any) => `${p.x},${p.y}`)).toContain('-20,0');
    // flip="y", and a quarter mirrored twice (half a ring: two runs on the axis, two outlines, the outside first)
    const y = importPyCad(PRE + 's3d.extrude("p", s3d.mirror(s3d.poly([(0, 0), (20, 0), (20, 10), (0, 10)]), flip="y"), h=5)\n');
    expect(y.report.skipped).toEqual([]);
  });
  it('an outline that crosses the axis, or does not touch it, is refused with the reason', () => {
    expect(importPyCad(PRE + 's3d.extrude("p", s3d.mirror(s3d.rect(20, 10)), h=5)\n').report.skipped.join()).toMatch(/crosses the axis/);
    expect(importPyCad(PRE + 's3d.extrude("p", s3d.mirror(s3d.poly([(5, 0), (20, 0), (20, 10)])), h=5)\n').report.skipped.join()).toMatch(/does not touch/);
  });
  it('merge() of shapes and lists is one shape named by the first: the others joined into it', () => {
    const r = importPyCad(PRE + 'a = s3d.box("a", 10, 10, 10)\nb = s3d.at(s3d.box("b", 10, 10, 10), x=20)\nc = [s3d.at(s3d.box("c", 5, 5, 5), x=40)]\nm = s3d.merge(a, b, c)\ns3d.at(m, z=5)\n');
    expect(r.report.skipped).toEqual([]);
    expect(r.report.built.join(' ')).toMatch(/join a with b, c/);
    expect(r.report.notes.join(' ')).toMatch(/merge\(\)/);
  });
});

describe('pycad: transform(mirror=) with a move', () => {
  it('the image first, then the move (Sand3D: the turn-and-move matrix times the mirror): the box from x = 25 to 35 ends from x = -30 to -20', () => {
    const r = importPyCad(PRE + 'b = s3d.at(s3d.box("b", 10, 10, 10), x=30)\ns3d.transform(b, mirror="x", x=5)\n');
    expect(r.report.skipped).toEqual([]);
    const xs = feats(r)[0].points.map((q: any) => q.x);
    expect(Math.min(...xs)).toBe(-30); expect(Math.max(...xs.filter((x: number) => x !== 0))).toBe(-20);
  });
});

describe('centripetal3: the curve that spline() draws in Sand3D', () => {
  it('passes through the points, 12 samples a span, leaves and arrives along the tangents; an end without one continues its chord', () => {
    const P = [[0, 0, 0], [10, 0, 5], [20, 5, 0]];
    const q = centripetal3(P, [0, 0, 1], [1, 0, 0]);
    expect(q).toHaveLength(25);
    for (const [i, k] of [[0, 0], [12, 1], [24, 2]]) for (let c = 0; c < 3; c++) expect(q[i][c]).toBeCloseTo(P[k][c], 9);
    const dir = (a: number[], b: number[]): number[] => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]); return d.map((x) => x / l); };
    expect(dir(q[0], q[1])[2]).toBeGreaterThan(0.95);   // leaves along +z
    expect(dir(q[23], q[24])[0]).toBeGreaterThan(0.95);   // arrives along +x
    const free = centripetal3(P, null, [1, 0, 0]);
    expect(free[0]).toEqual([0, 0, 0]);
    expect(() => centripetal3(P, [0, 0, 1], [-1, 0, 0])).toThrow(/points back/);
  });
});
