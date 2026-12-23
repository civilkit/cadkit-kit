import { describe, expect, it } from 'vitest';
import { frameWires, type Wire } from './frame';
import { surfaceOf, type V3 } from './surface';
import { bendTable, flatten, marks, templateDxf, templatePages, templatePdf, templateSvgs } from './templates';
import { sphere } from './testShapes';

const ball = surfaceOf(sphere(50, 48));
const rings = frameWires(ball, { pattern: 'sections', spacing: 25 }).wires;
const span = (pts: Array<[number, number]>, i: 0 | 1) => Math.max(...pts.map((p) => p[i])) - Math.min(...pts.map((p) => p[i]));

describe('bending templates', () => {
  it('a wire that lies in a plane is drawn exactly, at full size', () => {
    const f = flatten(rings[1]!);   // a ring of radius about 48.4
    expect(f.planar).toBe(true);
    expect(span(f.views[0]!, 0)).toBeCloseTo(96.8, 0);
    expect(span(f.views[0]!, 1)).toBeCloseTo(96.8, 0);
  });
  it('a wire that leaves its plane gets two views and a bend table', () => {
    const w: Wire = { points: [[0, 0, 0], [60, 0, 0], [60, 40, 0], [60, 40, 30]], closed: false };
    const f = flatten(w);
    expect(f.planar).toBe(false);
    expect(f.views).toHaveLength(2);
    const t = bendTable(w, 1);
    expect(t.map((r) => r.length)).toEqual([60, 40, 30]);
    expect(t[0]!.bend).toBeCloseTo(90); expect(t[1]!.bend).toBeCloseTo(90);
    expect(t[1]!.turn).toBeCloseTo(90);   // the second bend is out of the first one's plane
    expect(t[2]!.bend).toBe(0);
  });
  it('marks where the other wires cross, by the distance along', () => {
    const cross: Wire[] = [{ points: [[0, 0, 0], [100, 0, 0]], closed: false }, { points: [[30, -20, 0], [30, 20, 0]], closed: false }];
    expect(marks(cross, 2)[0]).toEqual([{ along: 30, wire: 2 }]);
    expect(marks(cross, 2)[1]).toEqual([{ along: 20, wire: 1 }]);
    expect(marks(rings, 2)[0]!.length).toBeGreaterThanOrEqual(4);
  });
  it('lists a crossing at the start of a closed loop once', () => {
    const loop: Wire = { points: [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0]], closed: true };
    const through: Wire = { points: [[-10, -10, 0], [10, 10, 0]], closed: false };
    expect(marks([loop, through], 2)[0]).toEqual([{ along: 0, wire: 2 }]);
  });
  it('lays them on A4 pages, tiling one too big for a page, and writes SVG, PDF and DXF', () => {
    const long: V3[] = [[0, 0, 0], [500, 0, 0], [500, 400, 0]];
    const pages = templatePages([...rings, { points: long, closed: false }], 2);
    expect(pages.length).toBeGreaterThan(5);
    for (const p of pages) for (const prim of p) if (prim.t === 'poly') for (let i = 0; i < prim.pts.length; i += 2) {
      expect(prim.pts[i]).toBeGreaterThanOrEqual(0); expect(prim.pts[i]).toBeLessThanOrEqual(210);
      expect(prim.pts[i + 1]).toBeGreaterThanOrEqual(0); expect(prim.pts[i + 1]).toBeLessThanOrEqual(297);
    }
    const text = pages.flat().flatMap((p) => (p.t === 'text' ? [p.s] : [])).join('\n');
    expect(text).toContain('Wire 1');
    expect(text).toMatch(/sheet 2 of \d/);
    expect(templateSvgs(pages)).toHaveLength(pages.length);
    expect(templateSvgs(pages)[0]).toContain('210mm');
    const pdf = new TextDecoder('latin1').decode(templatePdf(pages));
    expect(pdf).toContain(`/Count ${pages.length}`);
    expect(templateDxf(pages)).toContain('ENTITIES');
  });
});
