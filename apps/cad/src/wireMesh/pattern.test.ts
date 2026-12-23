import { describe, expect, it } from 'vitest';
import { drape, coverFrame } from './drape';
import { readPattern, wrapPattern } from './pattern';
import { blankDxf, blankSvg } from './blank';
import { surfaceOf } from './surface';
import { cylinder } from './testShapes';

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="20mm" viewBox="0 0 40 20">${body}</svg>`;
const net = drape(surfaceOf(cylinder()), { cell: 6, wire: 0, frame: coverFrame([0, -1, 0], [0, 0, 1], 0) });
const length = (p: number[][]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, a) => v - p[i]![a]!)), 0);

describe('pattern', () => {
  it('reads lines and curves as polylines in mm, centred', () => {
    const r = readPattern(svg('<rect x="0" y="0" width="40" height="20"/><circle cx="20" cy="10" r="5"/><path d="M0 0 C 10 0 10 10 20 10"/>'));
    expect(r.error).toBeUndefined();
    const all = r.lines.flat();
    expect(Math.min(...all.map((p) => p[0]))).toBeCloseTo(-20); expect(Math.max(...all.map((p) => p[0]))).toBeCloseTo(20);
    expect(Math.max(...all.map((p) => p[1]))).toBeCloseTo(10);
    const circle = r.lines.find((l) => l.length > 20 && l.every((p) => Math.abs(Math.hypot(p[0], p[1]) - 5) < 0.05));
    expect(circle).toBeTruthy();
  });
  it('says when a file has nothing it can draw', () => {
    expect(readPattern('<svg xmlns="http://www.w3.org/2000/svg"/>').error).toBe('nothing');
    expect(readPattern('hello').error).toBe('notSvg');
  });
  it('wraps onto the mesh keeping its lengths where the surface is developable', () => {
    const w = wrapPattern(net, [[[-20, 3], [20, 3]]], { scale: 1, x: 0, y: 0 });
    expect(w.outside).toBe(0);
    expect(w.runs).toHaveLength(1);
    expect(length(w.runs[0]!.on)).toBeCloseTo(40, 0);
    for (const p of w.runs[0]!.on) expect(Math.hypot(p[0], p[1])).toBeCloseTo(50, 0);
  });
  it('scales and moves, and cuts what falls off the mesh', () => {
    const w = wrapPattern(net, [[[0, 0], [1000, 0]]], { scale: 1, x: 0, y: 0 });
    expect(w.outside).toBeGreaterThan(0.8);
    expect(length(w.runs[0]!.flat)).toBeLessThan(120);
    expect(wrapPattern(net, [[[0, 0], [10, 0]]], { scale: 2, x: 5, y: 1 }).runs[0]!.flat[0]).toEqual([5, 1]);
  });
  it('goes onto the flat blank in its own layer', () => {
    const w = wrapPattern(net, [[[0, 0], [10, 0]]], { scale: 1, x: 0, y: 0 });
    const flat = w.runs.map((r) => r.flat);
    expect(blankSvg(net, { caption: 'c', pattern: flat })).toContain('id="pattern"');
    expect(blankSvg(net, { caption: 'c' })).not.toContain('id="pattern"');
    expect(blankDxf(net, flat)).toContain('\nPATTERN\n');
  });
});
