import { describe, expect, it } from 'vitest';
import { drape, coverFrame } from './drape';
import { blankDxf, blankSvg, blankLayout } from './blank';
import { wireReport } from './report';
import { formerPieces, type Piece } from './former';
import { surfaceOf } from './surface';
import { box, cylinder, sphere } from './testShapes';

const frame = coverFrame([0, -1, 0], [0, 0, 1], 0);
const net = (s = surfaceOf(cylinder()), cell = 10, wire = 1) => drape(s, { cell, wire, frame });

describe('wire list', () => {
  it('counts straight wires and adds up their length and weight', () => {
    const n = net(), r = wireReport(n, 7850);
    expect(r.wires).toBeGreaterThan(20);
    expect(r.length % 10).toBeCloseTo(0, 6);
    expect(r.weight).toBeCloseTo((Math.PI * 0.25 * r.length * 7850) / 1e6, 3);   // grams
    expect(r.cells).toBe(n.cells.size);
    expect(r.worstSkew).toBeLessThan(2);
    expect(r.over40).toBe(0);
  });
});

describe('flat blank', () => {
  it('is true size in mm, with the start marked', () => {
    const n = net(), l = blankLayout(n);
    expect(l.width % 10).toBe(0);
    expect(l.height).toBeGreaterThanOrEqual(110);
    const svg = blankSvg(n, { caption: 'Print at 100%' });
    expect(svg).toMatch(/width="[\d.]+mm"/);
    expect(svg).toContain('Print at 100%');
  });
  it('DXF has the mesh and the cut outline on their own layers, in mm', () => {
    const d = blankDxf(net());
    expect(d).toContain('\nMESH\n');
    expect(d).toContain('\nCUT\n');
    expect(d).toContain('\nSTART\n');
    expect(d.trimEnd().endsWith('EOF')).toBe(true);
  });
});

/** Every edge of a closed solid is walked once each way. */
const openEdges = (p: Piece) => {
  const id = new Map<string, number>(), seen = new Map<string, number>();
  const v = (i: number) => { const k = [0, 1, 2].map((a) => Math.round(p.positions[i + a]! * 1e4)).join(); let n = id.get(k); if (n === undefined) { n = id.size; id.set(k, n); } return n; };
  for (let i = 0; i < p.positions.length; i += 9) {
    const t = [v(i), v(i + 3), v(i + 6)];
    for (let k = 0; k < 3; k++) { const a = t[k]!, b = t[(k + 1) % 3]!; seen.set(a < b ? `${a},${b}` : `${b},${a}`, (seen.get(a < b ? `${a},${b}` : `${b},${a}`) ?? 0) + (a < b ? 1 : -1)); }
  }
  return [...seen.values()].filter((n) => n !== 0).length;
};
const radii = (p: Piece) => { const r: number[] = []; for (let i = 0; i < p.positions.length; i += 3) r.push(Math.hypot(p.positions[i]!, p.positions[i + 1]!, p.positions[i + 2]!)); return r; };

describe('former', () => {
  const s = surfaceOf(sphere());
  it('cuts closed hollow pieces that fit the bed, one wire inside the design', () => {
    const n = net(s, 5, 2);
    const pieces = formerPieces(s, n, { wall: 3, hole: 1.6, bed: [60, 60, 60] });
    expect(pieces.length).toBeGreaterThanOrEqual(8);
    for (const p of pieces) {
      expect(openEdges(p), p.name).toBe(0);
      expect(p.fits, `${p.name} ${p.size}`).toBe(true);
    }
    const r = pieces.flatMap(radii);
    expect(r.reduce((m, x) => Math.max(m, x), 0)).toBeCloseTo(48, 0);   // too many to spread into Math.max
    expect(r.reduce((m, x) => Math.min(m, x), Infinity)).toBeGreaterThan(44.5);
  });
  it('drills pilot holes', () => {
    const n = net(s, 5, 2);
    const plain = formerPieces(s, n, { wall: 3, hole: 0, bed: [220, 220, 250] }), holed = formerPieces(s, n, { wall: 3, hole: 3, bed: [220, 220, 250] });
    expect(plain.every((p) => p.holes === 0)).toBe(true);
    for (const p of holed) { expect(p.holes, p.name).toBeGreaterThan(0); expect(openEdges(p), p.name).toBe(0); }
  });
  it('copes with sharp edges', () => {
    const b = surfaceOf(box());
    for (const p of formerPieces(b, net(b, 6, 0.8), { wall: 3, hole: 1.6, bed: [220, 220, 250] })) {
      expect(openEdges(p), p.name).toBe(0);
      expect(Math.max(...p.size)).toBeLessThan(81);
    }
  });
});
