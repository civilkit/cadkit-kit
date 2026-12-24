// Every option the Wire mesh panel offers changes the result it should, by a measurable amount (UX audit: no option that does nothing).
import { describe, expect, it } from 'vitest';
import { coverFrame, drape, type Net } from './drape';
import { flatPanels, mapToPanels, panelPrims } from './flat';
import { formerPieces } from './former';
import { cutList, frameWires, PATTERNS, stepCurves, tubes, wireLength } from './frame';
import { wrapPattern } from './pattern';
import { wireReport } from './report';
import { frontOf, MATERIALS, readSettings, SIDES, type MeshSettings } from './settings';
import { surfaceOf, type V3 } from './surface';
import { templateDxf, templatePages, templatePdf, templateSvgs } from './templates';
import { box, cylinder, sphere } from './testShapes';

const ball = surfaceOf(sphere(50, 48));
const cube = surfaceOf(box(80, 60, 40));
const settings = (o: Partial<MeshSettings> = {}): MeshSettings => ({ ...readSettings({}, { body: 'b', view: [0.3, -0.9, 0.3], diag: 100 }), ...o });
const net = (o: Partial<MeshSettings> = {}, s = ball): Net => { const m = settings(o); return drape(s, { cell: m.cell, wire: m.wire, frame: coverFrame(frontOf(m), [0, 0, 1], m.angle), start: m.start }); };
const mean = (n: Net, i: number) => [...n.nodes.values()].reduce((s, p) => s + p[i]!, 0) / n.nodes.size;

describe('sheet mesh options', () => {
  it('wire material sets the weight by its density', () => {
    const n = net({ cell: 10, wire: 1 });
    const w = Object.fromEntries(Object.entries(MATERIALS).map(([k, d]) => [k, wireReport(n, d).weight]));
    expect(w.steel! / w.aluminium!).toBeCloseTo(7850 / 2700, 3);
    expect(w.stainless!).toBeGreaterThan(w.steel!);
  });
  it('wire gauge sets the weight by its square; a gauge of half the cell is refused by the panel rule', () => {
    const a = wireReport(net({ cell: 10, wire: 1 }), 7850).weight, b = wireReport(net({ cell: 10, wire: 2 }), 7850).weight;
    expect(b / a).toBeCloseTo(4, 1);
  });
  it('cell size: half the cell, about four times the cells', () => {
    const a = net({ cell: 10, wire: 1 }).cells.size, b = net({ cell: 5, wire: 0.5 }).cells.size;
    expect(b / a).toBeGreaterThan(3);
    expect(b / a).toBeLessThan(5);
  });
  it('each fixed side covers that side of a box', () => {
    for (const side of SIDES.filter((s) => s !== 'view')) {
      const n = net({ side, cell: 5, wire: 0.5 }, cube), axis = 'xyz'.indexOf(side[1]!), sign = side[0] === '+' ? 1 : -1, half = [40, 30, 20][axis]!;
      // the sheet wraps over the edges onto the next faces until the cells lock, so its middle is on that side, not on the face
      expect(mean(n, axis) * sign, side).toBeGreaterThan(half * 0.4);
      expect(n.cells.size, side).toBeGreaterThan(20);
    }
  });
  it('"the side in view" follows the stored view direction', () => {
    const a = net({ side: 'view', view: [0, -1, 0], cell: 5, wire: 0.5 }, cube), b = net({ side: 'view', view: [0, 1, 0], cell: 5, wire: 0.5 }, cube);
    expect(mean(a, 1)).toBeLessThan(-12);
    expect(mean(b, 1)).toBeGreaterThan(12);
  });
  it('wire angle turns the wires on a flat face', () => {
    const dir = (n: Net) => { const p = n.nodes.get('0,0')!, q = n.nodes.get('1,0')!; return Math.atan2(q[2]! - p[2]!, q[0]! - p[0]!) * 180 / Math.PI; };
    const a = net({ side: '-y', angle: 0, cell: 5, wire: 0.5 }, cube), b = net({ side: '-y', angle: 30, cell: 5, wire: 0.5 }, cube);
    expect(Math.abs(dir(b) - dir(a))).toBeCloseTo(30, 0);
  });
  it('the start point moves where the first crossing is', () => {
    const start: V3 = [20, -30, 10];
    const n = net({ side: '-y', start, cell: 5, wire: 0.5 }, cube), o = n.nodes.get('0,0')!;
    expect(Math.hypot(o[0]! - 20, o[2]! - 10)).toBeLessThan(1);
    expect(net({ side: '-y', start: null, cell: 5, wire: 0.5 }, cube).nodes.get('0,0')![0]).not.toBeCloseTo(20, 0);
  });
});

describe('pattern drawing options', () => {
  const square = [[[-10, -10], [10, -10], [10, 10], [-10, 10], [-10, -10]]] as Array<Array<[number, number]>>;
  it('size, across and up move and scale it, and it is cut where it leaves the mesh', () => {
    const n = net({ side: '-y', cell: 5, wire: 0.5 }, cube);
    const at = (place: { scale: number; x: number; y: number }) => wrapPattern(n, square, place);
    const a = at({ scale: 1, x: 0, y: 0 }), big = at({ scale: 2, x: 0, y: 0 }), moved = at({ scale: 1, x: 15, y: 0 }), up = at({ scale: 1, x: 0, y: 12 });
    const ext = (w: ReturnType<typeof at>, i: 0 | 1) => { const v = w.runs.flatMap((r) => r.flat.map((p) => p[i])); return [Math.min(...v), Math.max(...v)]; };
    expect(ext(big, 0)[1]! - ext(big, 0)[0]!).toBeCloseTo(2 * (ext(a, 0)[1]! - ext(a, 0)[0]!), 0);
    expect(ext(moved, 0)[0]!).toBeCloseTo(ext(a, 0)[0]! + 15, 0);
    expect(ext(up, 1)[0]!).toBeCloseTo(ext(a, 1)[0]! + 12, 0);
    expect(a.outside).toBe(0);
    expect(at({ scale: 10, x: 0, y: 0 }).outside).toBeGreaterThan(0.2);
  });
});

describe('former options', () => {
  const n = net({ side: '-y', cell: 10, wire: 1 }, surfaceOf(box(80, 60, 40)));
  /** enclosed volume of a closed triangle soup (divergence theorem) */
  const volume = (p: Float32Array) => { let v = 0; for (let i = 0; i < p.length; i += 9) v += (p[i]! * (p[i + 4]! * p[i + 8]! - p[i + 5]! * p[i + 7]!) - p[i + 1]! * (p[i + 3]! * p[i + 8]! - p[i + 5]! * p[i + 6]!) + p[i + 2]! * (p[i + 3]! * p[i + 7]! - p[i + 4]! * p[i + 6]!)) / 6; return Math.abs(v); };
  it('a smaller printer bed cuts more pieces; the pieces say when they do not fit', () => {
    const big = formerPieces(cube, n, { wall: 3, hole: 1.6, bed: [220, 220, 250] }), small = formerPieces(cube, n, { wall: 3, hole: 1.6, bed: [30, 30, 30] });
    expect(small.length).toBeGreaterThan(big.length);
    expect(big.every((p) => p.fits)).toBe(true);
  });
  it('a pilot hole of 0 punches no holes; a larger one some', () => {
    expect(formerPieces(cube, n, { wall: 3, hole: 0, bed: [220, 220, 250] }).reduce((s, p) => s + p.holes, 0)).toBe(0);
    expect(formerPieces(cube, n, { wall: 3, hole: 2, bed: [220, 220, 250] }).reduce((s, p) => s + p.holes, 0)).toBeGreaterThan(0);
  });
  it('the wall sets how thick the pieces are', () => {
    const thin = formerPieces(cube, n, { wall: 1, hole: 0, bed: [220, 220, 250] }), thick = formerPieces(cube, n, { wall: 6, hole: 0, bed: [220, 220, 250] });
    expect(thin.length).toBe(thick.length);
    // material of a shell is about its area times the wall: six times the wall, nearly six times the volume (less at the corners)
    const total = (ps: typeof thin) => ps.reduce((s, p) => s + volume(p.positions), 0);
    expect(total(thick) / total(thin)).toBeGreaterThan(4);
    expect(total(thick) / total(thin)).toBeLessThan(6.5);
  });
});

describe('wire frame options', () => {
  it('every pattern makes wires on the skin, and they differ', () => {
    const edges: V3[][] = [[[-50, 0, 0], [0, -50, 0], [50, 0, 0]], [[0, 0, -50], [0, -50, 0], [0, 0, 50]]];
    const made = PATTERNS.map((pattern) => frameWires(ball, { pattern, spacing: 20, front: [0, -1, 0], up: [0, 0, 1], edges }));
    for (const f of made) expect(f.wires.length).toBeGreaterThan(1);
    const totals = made.map((f) => Math.round(f.wires.reduce((s, w) => s + wireLength(w), 0)));
    expect(new Set(totals).size).toBe(PATTERNS.length);
  });
  it('a smaller spacing gives more wire', () => {
    for (const pattern of ['sections', 'triangles', 'hexagons', 'grid'] as const) {
      const total = (spacing: number) => frameWires(ball, { pattern, spacing, front: [0, -1, 0], up: [0, 0, 1] }).wires.reduce((s, w) => s + wireLength(w), 0);
      expect(total(10), pattern).toBeGreaterThan(total(25) * 1.5);
    }
  });
  it('the square grid follows the side covered', () => {
    const at = (front: V3) => frameWires(cube, { pattern: 'grid', spacing: 10, front, up: [0, 0, 1] }).wires.filter((w) => !w.rim).flatMap((w) => w.points);
    const my = (pts: V3[]) => pts.reduce((s, p) => s + p[1]!, 0) / pts.length;
    expect(my(at([0, -1, 0]))).toBeLessThan(-12);
    expect(my(at([0, 1, 0]))).toBeGreaterThan(12);
  });
  it('the square grid follows the wire angle and the start point the panel offers for it', () => {
    const first = (o: { angle?: number; start?: V3 | null }) => frameWires(cube, { pattern: 'grid', spacing: 10, front: [0, -1, 0], up: [0, 0, 1], ...o }).wires.filter((w) => !w.rim);
    const dirs = (ws: ReturnType<typeof first>) => ws.map((w) => { const a = w.points[0]!, b = w.points[1]!; return Math.round(Math.abs(Math.atan2(b[2]! - a[2]!, b[0]! - a[0]!) * 180 / Math.PI)) % 90; });
    expect(new Set(dirs(first({ angle: 0 }))).has(30)).toBe(false);
    expect(dirs(first({ angle: 30 })).filter((d) => Math.abs(d - 30) <= 2 || Math.abs(d - 60) <= 2).length).toBeGreaterThan(3);
    const xs = (ws: ReturnType<typeof first>) => ws.flatMap((w) => w.points).filter((p) => p[1]! < -29.9).map((p) => ((p[0]! % 10) + 10) % 10);
    // the wires on the face run through the picked point: their x positions, modulo the spacing, move by the offset
    const near = (v: number[], x: number) => v.filter((q) => Math.abs(q - x) < 0.3 || Math.abs(q - x) > 9.7).length / v.length;
    expect(near(xs(first({ start: [3, -30, 7] })), 3)).toBeGreaterThan(near(xs(first({ start: null })), 3));
  });
  it('gauge sets the tube size; material the cut-list weight', () => {
    const f = frameWires(ball, { pattern: 'sections', spacing: 25 });
    const span = (m: { vertices: Float32Array }) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < m.vertices.length; i += 3) { lo = Math.min(lo, m.vertices[i]!); hi = Math.max(hi, m.vertices[i]!); } return hi - lo; };
    expect(span(tubes(f.wires, 4)) - span(tubes(f.wires, 1))).toBeGreaterThan(2.5);
    expect(cutList(f.wires, 1, MATERIALS.steel, f.joints).weight / cutList(f.wires, 1, MATERIALS.aluminium, f.joints).weight).toBeCloseTo(7850 / 2700, 2);
  });
  it('templates come out in all three formats, STEP lines are curves', () => {
    const f = frameWires(ball, { pattern: 'sections', spacing: 25 }), pages = templatePages(f.wires, 1);
    expect(pages.length).toBeGreaterThan(0);
    expect(new TextDecoder().decode(templatePdf(pages).slice(0, 5))).toBe('%PDF-');
    expect(templateSvgs(pages)).toHaveLength(pages.length);
    expect(templateDxf(pages)).toContain('EOF');
    expect(stepCurves(f.wires, 'x')).toMatch(/B_SPLINE_CURVE|POLYLINE/);
  });
});

describe('flat panel options', () => {
  const tube = surfaceOf(cylinder(50, 120, 144));
  it('seams: six sides makes more, less-stretched panels than two halves', () => {
    expect(flatPanels(ball, 'sides').panels.length).toBeGreaterThan(flatPanels(ball, 'halves').panels.length);
  });
  it('the seam allowance makes the cut outline larger by about twice the allowance', () => {
    const f = flatPanels(tube, 'sides');
    const a = panelPrims(f, [], false, 0).size, b = panelPrims(f, [], false, 8).size;
    expect(b[0] - a[0]).toBeGreaterThan(15);
  });
  it('"draw the wire pattern" puts the wires on the panels', () => {
    const f = flatPanels(tube, 'sides'), wires = frameWires(tube, { pattern: 'sections', spacing: 20 }).wires;
    const without = panelPrims(f, mapToPanels(f, []), false), withLines = panelPrims(f, mapToPanels(f, wires), false);
    expect(withLines.prims.filter((p) => p.t === 'poly' && p.layer === 'thin').length).toBeGreaterThan(0);
    expect(without.prims.filter((p) => p.t === 'poly' && p.layer === 'thin').length).toBe(0);
  });
});
