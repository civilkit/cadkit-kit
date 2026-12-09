import { describe, expect, it } from 'vitest';
import { continuityColor, continuitySegments } from './continuityLines';

describe('continuityColor', () => {
  it('is green at 0, yellow-ish at the tolerance, red from twice the tolerance, grey for NaN', () => {
    const g = continuityColor(0), y = continuityColor(1), r = continuityColor(2), r2 = continuityColor(9);
    expect(g[1]).toBeGreaterThan(g[0] * 1.5);          // green dominates
    expect(r[0]).toBeGreaterThan(r[1] * 1.5);          // red dominates
    expect(r2).toEqual(r);                             // saturates
    expect(y[0]).toBeGreaterThan(0.3); expect(y[1]).toBeGreaterThan(0.3);   // both channels in the middle
    expect(continuityColor(-3)).toEqual(g);
    const n = continuityColor(NaN);
    expect(n[0]).toBeCloseTo(n[1]); expect(n[1]).toBeCloseTo(n[2]);
  });
  it('moves monotonically from green to red', () => {
    let prev = -1;
    for (let r = 0; r <= 2; r += 0.25) { const c = continuityColor(r); expect(c[0] - c[1]).toBeGreaterThan(prev); prev = c[0] - c[1]; }
  });
});

describe('continuitySegments', () => {
  it('makes one segment per pair of neighbouring points, coloured by the worse end', () => {
    const s = continuitySegments([{ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], ratios: [0, 0, 2] }, { points: [[0, 1, 0], [1, 1, 0]], ratios: [0, 0] }]);
    expect(s.positions.length).toBe(3 * 6);
    expect([...s.positions.slice(0, 6)]).toEqual([0, 0, 0, 1, 0, 0]);
    const first = [...s.colors.slice(0, 3)], second = [...s.colors.slice(6, 9)];
    expect(first[1]).toBeGreaterThan(first[0]);        // green
    expect(second[0]).toBeGreaterThan(second[1]);      // red: the end at ratio 2
  });
  it('ignores a line with fewer than two points and a ratio list shorter than the points', () => {
    expect(continuitySegments([{ points: [[0, 0, 0]], ratios: [0] }]).positions.length).toBe(0);
    expect(continuitySegments([{ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], ratios: [0, 1] }]).positions.length).toBe(6);
  });
});
