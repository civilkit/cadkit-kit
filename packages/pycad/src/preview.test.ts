import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { importPyCad, importPyCadWithPreview, bodyCount, bodiesMade, type PyCadPreview } from './index';

const worldBox = (pv: PyCadPreview): number[][] => [pv.box.min.map((v) => Math.round(v * 1e6) / 1e6), pv.box.max.map((v) => Math.round(v * 1e6) / 1e6)];
/** the volume inside a part's triangles (they face outwards, so it is above 0) */
const volume = (p: PyCadPreview['parts'][number]): number => {
  let v = 0;
  for (let i = 0; i < p.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const j = p.indices[i + k] * 3; return [p.positions[j], p.positions[j + 1], p.positions[j + 2]]; });
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
};

describe('pycad preview: a rough picture of the program, made without the kernel', () => {
  it('a box is twelve triangles on its exact box, with the line that made it', () => {
    const r = importPyCadWithPreview('import sand3d as s3d\n\nb = s3d.box("Plate", 40, 20, 5)\n', 'plate.py');
    const pv = r.preview;
    expect(pv.triangles).toBe(12);
    expect(worldBox(pv)).toEqual([[-20, -10, 0], [20, 10, 5]]);
    expect(pv.parts).toHaveLength(1);
    const body = pv.parts[0].bodies[0];
    expect(body).toMatchObject({ name: 'Plate', line: 3, first: 0, count: 12 });
    expect(volume(pv.parts[0])).toBeCloseTo(40 * 20 * 5, 6);
    // the same id as the body of the exact part, and the same line in the import's result
    const ex = (r.part.features as Array<{ type: string; id: string }>).find((f) => f.type === 'extrude')!;
    expect(body.id).toBe(ex.id);
    expect(r.lines[ex.id]).toBe(3);
    // the corners of a box are creases: 24 vertices, each normal along an axis
    expect(pv.parts[0].positions.length / 3).toBe(24);
    for (let i = 0; i < pv.parts[0].normals.length; i += 3) expect(Math.max(...[0, 1, 2].map((k) => Math.abs(pv.parts[0].normals[i + k])))).toBeCloseTo(1, 6);
  });
  it('the part for the kernel is the same with and without the preview', () => {
    const src = 'import sand3d as s3d\nb = s3d.box("Base", 40, 20, 5)\nc = s3d.at(s3d.cylinder("Boss", 10, 8), z=5)\ns3d.join(b, c)\ns3d.hole(b, 4, on=[0, 0])\n';
    expect(JSON.stringify(importPyCadWithPreview(src, 'a.py').part)).toBe(JSON.stringify(importPyCad(src, 'a.py').part));
  });
  it('a joined cylinder is drawn; a hole is not (the body is drawn whole) and the preview says so', () => {
    const pv = importPyCadWithPreview('import sand3d as s3d\nb = s3d.box("Base", 40, 20, 5)\nc = s3d.at(s3d.cylinder("Boss", 10, 8), z=5)\ns3d.join(b, c)\ns3d.hole(b, 4, on=[0, 0])\n', 'a.py').preview;
    expect(pv.bodies).toBe(2);
    expect(pv.parts[0].bodies.map((b) => [b.name, b.line])).toEqual([['Base', 2], ['Boss', 3]]);
    expect(worldBox(pv)).toEqual([[-20, -10, 0], [20, 10, 13]]);
    expect(pv.notes.join(' ')).toMatch(/1 cut\(s\), hole\(s\) or pocket\(s\) are not in the preview/);
  });
  it('round shapes: a sphere, a cone, a tube and a wire stay within a few percent of their size and face outwards', () => {
    const r = importPyCadWithPreview(`import sand3d as s3d
a = s3d.sphere("Ball", 100)
b = s3d.at(s3d.cone("Cone", 60, 80), x=200)
c = s3d.at(s3d.tube("Pipe", 50, 40, 120), x=400)
d = s3d.wire("Rope", s3d.spline([(0, 300, 0), (200, 350, 80), (400, 300, 0)]), 12)
s3d.assembly("round", s3d.group("ball", a), s3d.group("cone", b), s3d.group("pipe", c), s3d.group("rope", d))
`, 'round.py');
    const pv = r.preview;
    expect(pv.parts.map((p) => p.label)).toEqual(['ball', 'cone', 'pipe', 'rope']);
    const vol = pv.parts.map(volume);
    expect(vol[0] / ((4 / 3) * Math.PI * 50 ** 3)).toBeGreaterThan(0.93);
    expect(vol[0] / ((4 / 3) * Math.PI * 50 ** 3)).toBeLessThan(1.0001);
    expect(vol[1] / ((Math.PI * 30 ** 2 * 80) / 3)).toBeGreaterThan(0.95);
    expect(vol[2] / (Math.PI * (25 ** 2 - 20 ** 2) * 120)).toBeGreaterThan(0.95);   // the bore is drawn: the volume is the wall's
    expect(vol[2] / (Math.PI * (25 ** 2 - 20 ** 2) * 120)).toBeLessThan(1.0001);
    expect(vol[3]).toBeGreaterThan(0);
    // each part carries the id of its component and the line of its group
    const comps = (r.part.features as Array<{ type: string; id: string; name: string }>).filter((f) => f.type === 'insertPart');
    expect(pv.parts.map((p) => p.id)).toEqual(comps.map((c) => c.id));
    expect(pv.parts.map((p) => p.line)).toEqual([6, 6, 6, 6]);
    expect(pv.parts.map((p) => p.bodies[0].line)).toEqual([2, 3, 4, 5]);
    expect(r.lines[comps[0].id]).toBe(6);
  });
  it('a part of an assembly is placed by its component: the mesh is in the part, the box in the world', () => {
    const pv = importPyCadWithPreview('import sand3d as s3d\ng = s3d.at(s3d.group("leg", s3d.box("Leg", 10, 10, 100)), x=500, rz=90)\ns3d.assembly("t", g)\n', 't.py').preview;
    expect(pv.parts[0].place.o).toEqual([500, 0, 0]);
    expect([...pv.parts[0].positions].every((v, i) => i % 3 === 2 || Math.abs(v) <= 5 + 1e-6)).toBe(true);
    expect(worldBox(pv)).toEqual([[495, -5, 0], [505, 5, 100]]);
  });
  it('the colour of a material comes with the body', () => {
    const pv = importPyCadWithPreview('import sand3d as s3d\nb = s3d.material(s3d.box("Plank", 40, 20, 5), "oak")\n', 'p.py').preview;
    expect(pv.parts[0].bodies[0].color).toBe('#8a5a2b');
  });
  it('a loft through stations inside facets(6) keeps the six-sided polygons; outside it the sections are round', () => {
    const leaf = (facets: boolean): string => `import sand3d as s3d
${facets ? 'with s3d.facets(6):\n    ' : ''}l = s3d.loft("Leaf", [s3d.station(0, 0, 0), s3d.station(40, 30, 6), s3d.station(80, 20, 4), s3d.station(120, 0, 0)])
`;
    const coarse = importPyCadWithPreview(leaf(true), 'l.py').preview, smooth = importPyCadWithPreview(leaf(false), 'l.py').preview;
    expect(coarse.triangles).toBe(6 + 12 + 6);   // a fan to each tip and one band of six quads between the two polygons
    expect(smooth.triangles).toBeGreaterThan(coarse.triangles);
    expect(coarse.box.max[2]).toBeCloseTo(120, 6);
    expect(coarse.box.max[0]).toBeCloseTo(15, 6);
  });
  it('fits the budget by making round outlines coarser', () => {
    const src = 'import sand3d as s3d\nballs = [s3d.at(s3d.sphere("B", 10), x=30 * i) for i in range(40)]\ns3d.assembly("row", s3d.group("balls", balls))\n';
    const fine = importPyCadWithPreview(src, 'b.py').preview, small = importPyCadWithPreview(src, 'b.py', { budget: 3000 }).preview;
    expect(small.triangles).toBeLessThanOrEqual(3000);
    expect(small.tolerance).toBeGreaterThan(fine.tolerance);
    expect(small.bodies).toBe(40);
  });
  it('counts the bodies of an import (what decides whether the preview is shown first)', () => {
    expect(bodyCount(importPyCad('import sand3d as s3d\nballs = [s3d.at(s3d.sphere("B", 10), x=30 * i) for i in range(40)]\ns3d.assembly("row", s3d.group("balls", balls))\n', 'b.py').part)).toBe(40);
  });
});

// the two whole organic programs: given by PYCAD_ORGANIC_DIR (they are not in this repository)
const DIR = process.env.PYCAD_ORGANIC_DIR;
describe.skipIf(!DIR)('pycad preview: the whole organic programs', () => {
  it.each([['treehouse_real.py', 2221], ['bridge.py', 272]])('%s: every body is in the preview, within the budget', (file, bodies) => {
    const r = importPyCadWithPreview(readFileSync(`${DIR}/${file}`, 'utf8'), file);
    expect(r.preview.bodies).toBe(bodies);
    expect(r.preview.bodies).toBe(bodyCount(r.part));
    expect(r.preview.triangles).toBeLessThanOrEqual(300_000);
    expect(r.preview.parts.flatMap((p) => p.bodies).every((b) => b.line! > 0 && b.id)).toBe(true);
  });
});

describe('bodiesMade', () => {
  it('counts the bodies a part makes, not the solids that join them', () => {
    const part = { features: [
      { type: 'extrude', op: 'newBody' }, { type: 'extrude', op: 'add' }, { type: 'revolve', op: 'add' }, { type: 'extrude', op: 'cut' },
    ] };
    expect(bodyCount(part)).toBe(3);
    expect(bodiesMade(part)).toBe(1);
    expect(bodiesMade({ features: [{ type: 'extrude', op: 'add' }, { type: 'extrude', op: 'add' }] })).toBe(1);   // the first one makes the body
    expect(bodiesMade({ features: [{ type: 'sketch' }] })).toBe(0);
    expect(bodiesMade({ features: [{ type: 'insertPart', part: { features: [{ type: 'extrude', op: 'newBody' }, { type: 'extrude', op: 'newBody' }] } }, { type: 'insertPart', part: { features: [{ type: 'extrude', op: 'add' }] } }] })).toBe(3);
  });
});

