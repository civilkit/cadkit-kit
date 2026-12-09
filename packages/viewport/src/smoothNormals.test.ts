import { describe, it, expect } from 'vitest';
import { smoothNormals } from './smoothNormals';

// two triangles sharing the edge (0,0,0)-(1,0,0), folded by `deg` about it
function fold(deg: number): { p: Float32Array; n: Float32Array } {
  const a = (deg * Math.PI) / 180;
  const p = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, Math.cos(a), -Math.sin(a)]);
  const n = new Float32Array(18);
  const f = (o: number, x: number, y: number, z: number): void => { for (let k = 0; k < 3; k++) { n[o + k * 3] = x; n[o + k * 3 + 1] = y; n[o + k * 3 + 2] = z; } };
  f(0, 0, 0, 1); f(9, 0, Math.sin(a), Math.cos(a));
  return { p, n };
}
describe('smoothNormals', () => {
  it('blends a gentle fold and keeps a hard crease', () => {
    const g = fold(15), s = smoothNormals(g.p, g.n, 30);
    expect(s[2]).toBeLessThan(0.999);          // corner 0 of triangle 0 now leans toward its neighbour
    expect(s[2]).toBeGreaterThan(0.95);
    const h = fold(80), t = smoothNormals(h.p, h.n, 30);
    expect(Array.from(t)).toEqual(Array.from(h.n));
  });
  it('leaves corners that already carry a smooth normal alone and does not mutate the input', () => {
    const g = fold(15); g.n[0] = 0.1; g.n[2] = Math.sqrt(1 - 0.01);
    const before = Array.from(g.n), s = smoothNormals(g.p, g.n, 30);
    expect(s[0]).toBe(g.n[0]); expect(Array.from(g.n)).toEqual(before);
  });
});
