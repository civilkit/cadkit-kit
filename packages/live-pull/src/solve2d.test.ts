import { describe, expect, it } from 'vitest';
import { moveSide, sound } from './sides';
import { solveSketch, type Con } from './solve2d';
import type { Feat } from './types';

const P = (id: string, x: number, y: number, fixed = false) => ({ id, x, y, ...(fixed ? { fixed } : {}) });
const L = (id: string, p1: string, p2: string) => ({ id, type: 'line', p1, p2 });
const C = (id: string, type: string, refs: string[], value?: number): Con => ({ id, type, refs, ...(value === undefined ? {} : { value }) });
const at = (f: Feat | null, id: string): [number, number] => { const p = f!.points.find((q: { id: string }) => q.id === id); return [p.x, p.y]; };
const set = (f: Feat, id: string, value: number): Feat => ({ ...f, constraints: f.constraints.map((c: Con) => (c.id === id ? { ...c, value } : c)) });

/** Steps of 5 by 3, each corner held by its neighbour. */
function stairs(n: number): Feat {
  const pts = [P('p0', 0, 0, true), P('p1', 5 * n, 0)], cons: Con[] = [];
  for (let k = 0; k < n; k++) pts.push(P(`a${k}`, 5 * (n - k), 3 * (k + 1)), P(`b${k}`, 5 * (n - k - 1), 3 * (k + 1)));
  const lines = pts.map((p, i) => L(`e${i}`, p.id, pts[(i + 1) % pts.length].id));
  lines.forEach((l, i) => cons.push(C(`o${i}`, i % 2 ? 'vertical' : 'horizontal', [l.id])));
  cons.pop();
  for (let k = 0; k < n; k++) cons.push(C(`v${k}`, 'distance', [k ? `b${k - 1}` : 'p1', `a${k}`], 3), C(`h${k}`, 'distance', [`a${k}`, `b${k}`], 5));
  cons.push(C('w', 'hdist', ['p0', 'p1'], 5 * n));
  return { id: 'F', type: 'sketch', points: pts, entities: lines, constraints: cons };
}

describe('solving a drawing', () => {
  it('level and upright lines only: exact places', () => {
    const s = solveSketch(set(stairs(20), 'v3', 7.5));
    expect(at(s, 'b2')).toEqual([85, 9]);
    expect(at(s, 'a3')).toEqual([85, 16.5]);
    expect(at(s, 'b19')).toEqual([0, 64.5]);
  });
  it('a tilted outline of the same kind', () => {
    const t = 0.3, f = stairs(8), r = (x: number, y: number): [number, number] => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
    const tilted: Feat = { ...f, points: [...f.points.map((p: any) => { const [x, y] = r(p.x, p.y); return { ...p, x, y }; }), P('X', 9, 0, true)], entities: [...f.entities, L('x', 'p0', 'X')],
      constraints: [...f.constraints.filter((c: Con) => c.type === 'distance'), C('w', 'distance', ['p0', 'p1'], 40), C('t', 'angle', ['x', 'e0'], (t * 180) / Math.PI), ...f.entities.slice(1, -1).map((e: any, i: number) => C(`q${i}`, i % 2 ? 'parallel' : 'perpendicular', ['e0', e.id]))] };
    const s = solveSketch(set(tilted, 'h2', 6)), want = r(24, 12);
    expect(at(s, 'a3')[0]).toBeCloseTo(want[0], 8);
    expect(at(s, 'a3')[1]).toBeCloseTo(want[1], 8);
  });
  it('dimensions that contradict each other have no answer', () => {
    const f = stairs(3);
    expect(solveSketch({ ...f, constraints: [...f.constraints, C('all', 'vdist', ['p1', 'b2'], 9.5)] })).toBeNull();
    expect(solveSketch(set(f, 'v1', -2))).toBeNull();
  });
  it('a loose drawing gives way as little as it can', () => {
    const f: Feat = { id: 'F', type: 'sketch', points: [P('a', 0, 0), P('b', 10, 0)], entities: [L('e', 'a', 'b')], constraints: [C('h', 'horizontal', ['e']), C('d', 'distance', ['a', 'b'], 12)] };
    const s = solveSketch(f);
    expect(at(s, 'a')[0]).toBeCloseTo(-1, 9);
    expect(at(s, 'b')[0]).toBeCloseTo(11, 9);
  });
  it('a round corner never turns inside out: that is another drawing', () => {
    // a side with a round of 4 at its end; the far point is held 40 to the right, the height is loose
    const f: Feat = { id: 'F', type: 'sketch', points: [P('O', 0, 0, true), P('a', 0, 0), P('b', 36, 0), P('c', 40, 4), P('m', 36, 4), P('d', 40, 30)],
      entities: [L('e1', 'a', 'b'), { id: 'r', type: 'arc', p1: 'b', p2: 'c', c: 'm' }, L('e2', 'c', 'd')],
      constraints: [C('1', 'horizontal', ['e1']), C('2', 'vertical', ['e2']), C('3', 'tangent', ['e1', 'r']), C('4', 'tangent', ['e2', 'r']), C('5', 'radius', ['r'], 4), C('6', 'hdist', ['O', 'd'], 40), C('7', 'vdist', ['O', 'd'], 30)] };
    let last = 4;
    for (let s = 1; s <= 24; s++) {
      const g = moveSide(f, 'e1', [0, 1], s, 'stiff');
      if (!g) continue;
      expect(at(g, 'm')[1] - at(g, 'b')[1]).toBeCloseTo(4, 8);          // the round stays on its side of the line
      expect(at(g, 'm')[1]).toBeGreaterThanOrEqual(last);
      last = at(g, 'm')[1];
    }
    const over = { ...f, points: f.points.map((p: any) => (p.id === 'm' ? { ...p, y: -4 } : p)) };
    expect(sound(f, f)).toBe(true);
    expect(sound(f, over)).toBe(false);
  });
  it('two hundred constraints take a few milliseconds', () => {
    const f = stairs(50), t = performance.now();
    for (let i = 1; i <= 20; i++) expect(solveSketch(set(f, 'v3', 3 + i / 10))).not.toBeNull();
    expect((performance.now() - t) / 20).toBeLessThan(15);
  });
});
