import { describe, expect, it } from 'vitest';
import { importPyCad } from './index';

const PRE = 'import sand3d as s3d\n';
const same = (kw: string, pos: string): void => {
  const a = importPyCad(PRE + kw, 'a'), b = importPyCad(PRE + pos, 'a');
  expect(a.report.skipped).toEqual([]);
  expect(a.part.features).toEqual(b.part.features);
};

describe('keyword spelling of the shape verbs (Sand3D 1.5 programs)', () => {
  it('box, cylinder, tube, cone, sphere take their sizes as keywords', () => {
    same('s3d.box("B", w=40, d=20, h=5)\n', 's3d.box("B", 40, 20, 5)\n');
    same('s3d.cylinder("C", d=10, h=8)\n', 's3d.cylinder("C", 10, 8)\n');
    same('s3d.tube("T", d=10, d_in=6, h=8)\n', 's3d.tube("T", 10, 6, 8)\n');
    same('s3d.cone("K", d=10, h=8, d2=4)\n', 's3d.cone("K", 10, 8, 4)\n');
    same('s3d.sphere("S", d=12)\n', 's3d.sphere("S", 12)\n');
  });
  it('outlines (rect, circle, slot, ellipse, polygon) and extrude(profile=, h=)', () => {
    same('s3d.extrude("E", s3d.rect(w=30, d=10, r=2), h=4)\n', 's3d.extrude("E", s3d.rect(30, 10, 2), 4)\n');
    same('s3d.extrude("E", profile=s3d.circle(d=6), h=4)\n', 's3d.extrude("E", s3d.circle(6), 4)\n');
    same('s3d.extrude("E", s3d.slot(l=20, d=6), h=4)\n', 's3d.extrude("E", s3d.slot(20, 6), 4)\n');
    same('s3d.extrude("E", s3d.ellipse(w=20, d=6), h=4)\n', 's3d.extrude("E", s3d.ellipse(20, 6), 4)\n');
    same('s3d.extrude("E", s3d.polygon(n=6, d=10), h=4)\n', 's3d.extrude("E", s3d.polygon(6, 10), 4)\n');
  });
  it('hole, fillet, chamfer, grid and ring take keywords', () => {
    same('b = s3d.box("B", w=40, d=20, h=5)\ns3d.hole(b, d=4, on=s3d.grid(nx=2, ny=2, px=10, py=6))\ns3d.fillet(b, r=1, edges="top")\n',
      'b = s3d.box("B", 40, 20, 5)\ns3d.hole(b, 4, on=s3d.grid(2, 2, 10, 6))\ns3d.fillet(b, 1, edges="top")\n');
    same('b = s3d.box("B", w=40, d=20, h=5)\ns3d.hole(b, d=3, on=s3d.ring(n=6, r=8))\ns3d.chamfer(b, d=0.5)\n',
      'b = s3d.box("B", 40, 20, 5)\ns3d.hole(b, 3, on=s3d.ring(6, 8))\ns3d.chamfer(b, 0.5)\n');
  });
  it('a positional argument wins over the same keyword spelled twice never happens: mixed spelling gives the same part', () => {
    same('s3d.box("B", 40, d=20, h=5)\n', 's3d.box("B", 40, 20, 5)\n');
  });
});

describe('wire and sweep take path= and profile=', () => {
  it('wire(name, path=[...], d=) is wire(name, [...], d)', () => {
    same('s3d.wire("W", path=[(0, 0, 0), (10, 0, 0), (10, 10, 0)], d=2)\n', 's3d.wire("W", [(0, 0, 0), (10, 0, 0), (10, 10, 0)], 2)\n');
  });
  it('sweep(name, profile, path=[...])', () => {
    same('s3d.sweep("S", s3d.rect(w=2, d=2), path=[(0, 0, 0), (10, 0, 0)])\n', 's3d.sweep("S", s3d.rect(2, 2), [(0, 0, 0), (10, 0, 0)])\n');
  });
});

describe('poly(pts=) and spline(pts=); a closed 2D spline is an outline', () => {
  it('poly(pts=[...]) is poly([...])', () => {
    same('s3d.extrude("E", s3d.poly(pts=[(0, 0), (10, 0), (10, 5), (0, 5)], fillet=1), h=3)\n', 's3d.extrude("E", s3d.poly([(0, 0), (10, 0), (10, 5), (0, 5)], fillet=1), 3)\n');
  });
  it('a closed spline extrudes and revolves as one periodic spline loop', () => {
    for (const make of ['s3d.revolve("R", p)', 's3d.extrude("E", p, h=3)']) {
      const r = importPyCad('import sand3d as s3d\np = s3d.spline([(10, 0), (14, 4), (10, 8), (6, 4)], closed=True)\n' + make + '\n');
      expect(r.report.skipped).toEqual([]);
      const sk = (r.part.features as Array<{ type: string; entities?: Array<{ type: string; closed?: boolean }> }>).filter((f) => f.type === 'sketch');
      expect(sk).toHaveLength(1);
      expect(sk[0].entities?.some((e) => e.type === 'spline' && e.closed)).toBe(true);
    }
  });
  it('a closed spline with other outline pieces is still refused with a reason', () => {
    const r = importPyCad('import sand3d as s3d\ns3d.extrude("E", s3d.poly([(0, 0), s3d.spline([(1, 0), (2, 1), (3, 0)], closed=True)]), h=3)\n');
    expect(r.report.skipped.join()).toMatch(/closed 2D spline/);
  });
});

describe('tangent_arc(to=)', () => {
  it('tangent_arc(to=(x, y)) is tangent_arc((x, y)) in an outline', () => {
    same('s3d.revolve("R", s3d.poly([(0, 0), (10, 0), s3d.tangent_arc(to=(14, 4)), (14, 10), (0, 10)]))\n', 's3d.revolve("R", s3d.poly([(0, 0), (10, 0), s3d.tangent_arc((14, 4)), (14, 10), (0, 10)]))\n');
  });
});
