import { describe, expect, it } from 'vitest';
import { flatPanels, mapToPanels, panelPrims } from './flat';
import { area, surfaceOf, type V3 } from './surface';
import { box, cylinder, sphere } from './testShapes';

const tube = surfaceOf(cylinder(50, 120, 144)), ball = surfaceOf(sphere(50, 48));
const size = (uv: Array<[number, number]>) => [0, 1].map((i) => Math.max(...uv.map((p) => p[i as 0])) - Math.min(...uv.map((p) => p[i as 0]))).sort((a, b) => a - b);

describe('flat panels', () => {
  it('a tube unrolls into four quarter sheets with no stretch', () => {
    const r = flatPanels(tube, 'sides');
    expect(r.panels).toHaveLength(4);
    for (const p of r.panels) {
      expect(p.maxStrain).toBeLessThan(0.01);
      const [w, h] = size(p.uv);
      expect(w!).toBeCloseTo((2 * Math.PI * 50) / 4, -0.5);   // within a tessellation step or so
      expect(h!).toBeCloseTo(120, 0);
    }
  });
  it('a ball cannot be flattened: it says how much it stretches, less with more seams', () => {
    const six = flatPanels(ball, 'sides'), two = flatPanels(ball, 'halves');
    expect(six.panels).toHaveLength(6);
    expect(two.panels).toHaveLength(2);
    const worst = (r: typeof six) => Math.max(...r.panels.map((p) => p.meanStrain));
    expect(worst(six)).toBeGreaterThan(0.005);
    expect(worst(two)).toBeGreaterThan(worst(six) * 2);
  });
  it('carries lines on the skin onto the panels at their true length', () => {
    const r = flatPanels(tube, 'sides');
    const ring: V3[] = Array.from({ length: 73 }, (_, i) => [50 * Math.cos((i / 72) * 2 * Math.PI), 50 * Math.sin((i / 72) * 2 * Math.PI), 10]);
    const runs = mapToPanels(r, [{ points: ring, closed: false }]);
    const length = runs.flat().reduce((s, run) => s + run.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - run[i - 1]![0], p[1] - run[i - 1]![1]) : 0), 0), 0);
    expect(length).toBeGreaterThan(0.93 * 2 * Math.PI * 50);
    expect(length).toBeLessThan(1.03 * 2 * Math.PI * 50);
  });
  it('sews hairline cracks, so a panel has one border and no slits', () => {
    // one face of a box split where its neighbour is not: a T-junction
    const soup = Array.from(box(40, 40, 40));
    const a = soup.slice(0, 3), b = soup.slice(3, 6), c = soup.slice(6, 9), m = a.map((x, i) => (x + b[i]!) / 2);
    const r = flatPanels(surfaceOf(new Float32Array([...a, ...m, ...c, ...m, ...b, ...c, ...soup.slice(9)])), 'sides');
    expect(r.panels).toHaveLength(6);
    expect(r.panels.map((p) => p.outline.length)).toEqual([1, 1, 1, 1, 1, 1]);
    const count = new Map<string, number>();   // every side of every panel border meets another panel's
    for (const p of r.panels) p.outline[0]!.forEach((i, k) => { const j = p.outline[0]![(k + 1) % p.outline[0]!.length]!; const key = [p.verts[i]!.join(), p.verts[j]!.join()].sort().join('|'); count.set(key, (count.get(key) ?? 0) + 1); });
    expect([...count.values()].every((n) => n === 2)).toBe(true);
  });
  it('adds a seam allowance round each panel: a cut line that far outside the seam', () => {
    const r = flatPanels(tube, 'sides');
    const { prims } = panelPrims(r, mapToPanels(r, []), false, 10);
    const polys = prims.flatMap((p) => (p.t === 'poly' && p.closed ? [p] : []));
    expect(polys).toHaveLength(8);
    const span = (pts: number[], i: 0 | 1) => { const v = pts.filter((_, k) => k % 2 === i); return Math.max(...v) - Math.min(...v); };
    const cut = polys.filter((p) => p.layer === 'visible'), seam = polys.filter((p) => p.layer === 'center');
    expect(seam).toHaveLength(4);
    for (let i = 0; i < 4; i++) for (const k of [0, 1] as const) expect(span(cut[i]!.pts, k) - span(seam[i]!.pts, k)).toBeCloseTo(20, 0);
  });
  it('does not punch holes in a skin for a scrap of hidden surface', () => {
    // a small flap standing inside a box from one of its edges: hidden, but far too little to be an inner wall
    const soup = [...box(40, 40, 40), -20, -20, -20, 20, -20, -20, 0, -19, -19];
    const s = surfaceOf(new Float32Array(soup));
    expect(area(s.verts, s.tris)).toBeGreaterThan(6 * 1600);
  });
  it('lays the panels out side by side at full size, outlines and numbers', () => {
    const r = flatPanels(tube, 'sides');
    const { prims, size: sheet } = panelPrims(r, mapToPanels(r, []), false);
    expect(prims.filter((p) => p.t === 'text' && /^Panel \d/.test(p.s))).toHaveLength(4);
    expect(prims.filter((p) => p.t === 'poly' && p.closed)).toHaveLength(4);
    expect(sheet[0] * sheet[1]).toBeGreaterThan(4 * 75 * 120);
    expect(panelPrims(r, mapToPanels(r, []), true).prims.filter((p) => p.t === 'poly' && p.fill).length).toBeGreaterThan(100);
  });
});
