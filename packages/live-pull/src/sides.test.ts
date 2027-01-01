import { describe, expect, it } from 'vitest';
import { rect, square } from './fixtures';
import { moveSide, setDim, sideTravel } from './sides';
import { solveSketch } from './solve2d';
import type { Feat, V2 } from './types';

const at = (s: Feat | null, id: string): V2 => { const p = s!.points.find((q: any) => q.id === id); return [p.x, p.y]; };
const near = (a: V2, b: V2): void => { expect(a[0]).toBeCloseTo(b[0], 7); expect(a[1]).toBeCloseTo(b[1], 7); };

describe('moving a side', () => {
  it('stretches its neighbours and leaves the rest', () => {
    const s = moveSide(rect('F1', 0, 0, 60, 40), 'e2', [1, 0], 5);
    near(at(s, 'b'), [65, 0]); near(at(s, 'c'), [65, 40]); near(at(s, 'a'), [0, 0]); near(at(s, 'd'), [0, 40]);
  });
  it('slides along a slanted neighbour, so that one keeps its line', () => {
    const sk = rect('F1', 0, 0, 60, 40); sk.points[3].x = 40;           // c = (40, 40): e2 is slanted
    const s = moveSide(sk, 'e3', [0, 1], 4);
    near(at(s, 'c'), [38, 44]); near(at(s, 'd'), [0, 44]);
  });
  it('carries round corners along and keeps their radius', () => {
    const sk: Feat = { type: 'sketch', id: 'F1', plane: null, constraints: [],
      points: [[0, 0], [20, 0], [25, 5], [20, 5], [25, 30], [0, 30]].map(([x, y], i) => ({ id: 'p' + i, x, y })),
      entities: [{ id: 'e1', type: 'line', p1: 'p0', p2: 'p1' }, { id: 'r', type: 'arc', c: 'p3', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p4' }, { id: 'e3', type: 'line', p1: 'p4', p2: 'p5' }, { id: 'e4', type: 'line', p1: 'p5', p2: 'p0' }] };
    const s = moveSide(sk, 'e2', [1, 0], 3);
    near(at(s, 'p1'), [23, 0]); near(at(s, 'p2'), [28, 5]); near(at(s, 'p3'), [23, 5]); near(at(s, 'p4'), [28, 30]); near(at(s, 'p0'), [0, 0]);
  });
  it('opens a slot from the pulled side only', () => {
    const sk: Feat = { type: 'sketch', id: 'F1', plane: null, constraints: [],
      points: [[0, 0], [20, 0], [20, 10], [0, 10], [20, 5], [0, 5]].map(([x, y], i) => ({ id: 'p' + i, x, y })),
      entities: [{ id: 'e1', type: 'line', p1: 'p0', p2: 'p1' }, { id: 'a1', type: 'arc', c: 'p4', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }, { id: 'a2', type: 'arc', c: 'p5', p1: 'p3', p2: 'p0' }] };
    const s = moveSide(sk, 'e2', [0, 1], 2);
    near(at(s, 'p2'), [20, 12]); near(at(s, 'p4'), [20, 6]); near(at(s, 'p1'), [20, 0]);
  });
  it('refuses to fold over', () => expect(moveSide(rect('F1', 0, 0, 60, 40), 'e2', [1, 0], -61)).toBeNull());
  it('refuses when a dimension holds the side', () => {
    const sk = rect('F1', 0, 0, 60, 40, undefined, [...square, { id: 'o', type: 'coincident', refs: ['O', 'a'] }, { id: 'w', type: 'distance', refs: ['a', 'b'], value: 60 }]);
    expect(moveSide(sk, 'e2', [1, 0], 5)).toBeNull();
    const s = setDim(sk, 'w', 65, ['b', 'c']);
    near(at(s, 'b'), [65, 0]); near(at(s, 'c'), [65, 40]);
    expect(sideTravel(sk, s!, 'e2', [1, 0])).toBeCloseTo(5, 8);
  });
  it('moves a side of a sketch that has a constraint that never held', () => {
    const sk = rect('F1', 0, 0, 60, 40, undefined, [...square, { id: 'w', type: 'distance', refs: ['c', 'd'], value: 55 }]);
    near(at(moveSide(sk, 'e2', [1, 0], 5), 'b'), [65, 0]);
  });
  it('leaves alone what a constraint of an unknown kind ties down', () => {
    const sk = rect('F1', 0, 0, 60, 40, undefined, [{ id: 'g', type: 'g3', refs: ['e4', 'a'] }]);
    near(at(moveSide(sk, 'e2', [1, 0], 5), 'c'), [65, 40]);
    expect(moveSide(sk, 'e4', [-1, 0], 5)).toBeNull();
  });
  it('moves both sides of a symmetric outline', () => {
    const sk = rect('F1', -30, 0, 30, 40, undefined, [...square, { id: 's', type: 'symmetric', refs: ['a', 'b', 'ax'] }]);
    sk.points.push({ id: 'y', x: 0, y: 10, fixed: true }); sk.entities.push({ id: 'ax', type: 'line', p1: 'O', p2: 'y', construction: true });
    const s = moveSide(sk, 'e2', [1, 0], 5);
    near(at(s, 'b'), [35, 0]); near(at(s, 'a'), [-35, 0]);
  });
});

describe('the solver', () => {
  it('moves only what the changed constraint touches', () => {
    const sk = rect('F1', 0, 0, 60, 40, undefined, [...square, { id: 'w', type: 'distance', refs: ['a', 'b'], value: 60 }]);
    sk.points.push({ id: 'z', x: 7, y: 7 });
    const s = solveSketch({ ...sk, constraints: sk.constraints.map((c: any) => (c.id === 'w' ? { ...c, value: 62 } : c)) });
    near(at(s, 'z'), [7, 7]);
    expect(at(s, 'b')[0] - at(s, 'a')[0]).toBeCloseTo(62, 7);
  });
  it('answers null for constraints that cannot hold, and for a kind it does not know', () => {
    expect(solveSketch(rect('F1', 0, 0, 60, 40, undefined, [{ id: 'k', type: 'distance', refs: ['a', 'b'], value: 60 }, { id: 'l', type: 'distance', refs: ['a', 'b'], value: 30 }]))).toBeNull();
    expect(solveSketch(rect('F1', 0, 0, 60, 40, undefined, [{ id: 'k', type: 'g3', refs: ['e1', 'e2'] }]))).toBeNull();
  });
});
