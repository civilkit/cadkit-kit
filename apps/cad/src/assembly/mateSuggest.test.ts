import { describe, expect, it } from 'vitest';
import { suggestMates, blockedMates } from './mateSuggest';
import { mateKind } from './mateKinds';

const plane = (n: [number, number, number]) => ({ type: 'plane' as const, normal: n });
const cyl = (axis: [number, number, number], radius = 4) => ({ type: 'cylinder' as const, radius, axis });

describe('suggestMates', () => {
  it('two planes: coincident first, whatever their directions now (the mate squares them)', () => {
    expect(suggestMates(plane([0, 0, 1]), plane([0, 0, -1]))[0]).toBe('coincident');
    expect(suggestMates(plane([0, 0, 1]), plane([1, 0, 0]))[0]).toBe('coincident');
    expect(suggestMates(plane([0, 0, 1]), plane([1, 0, 0]))).toContain('perpendicular');
  });
  it('two cylinders (a bolt and its hole), parallel or not: concentric first, then hinge', () => {
    expect(suggestMates(cyl([0, 1, 0], 3), cyl([0, -1, 0], 3.2)).slice(0, 2)).toEqual(['concentric', 'hinge']);
    expect(suggestMates(cyl([0, 1, 0]), cyl([1, 0, 0]))[0]).toBe('concentric');
  });
  it('a plane and a cylinder, and an unknown face', () => {
    expect(suggestMates(plane([0, 1, 0]), cyl([0, 1, 0]))[0]).toBe('tangent');
    expect(suggestMates(cyl([1, 0, 0]), plane([0, 1, 0]))[0]).toBe('tangent');
    expect(suggestMates({ type: 'other' }, plane([0, 1, 0]))[0]).toBe('coincident');
  });
  it('only kinds the editor offers and takes two faces for; at most five', () => {
    for (const [a, b] of [[plane([0, 0, 1]), plane([0, 0, 1])], [cyl([0, 1, 0]), cyl([0, 1, 0])], [{ type: 'other' as const }, { type: 'other' as const }], [plane([0, 0, 1]), cyl([0, 0, 1])]]) {
      const s = suggestMates(a, b);
      expect(s.length).toBeGreaterThan(0);
      expect(s.length).toBeLessThanOrEqual(5);
      for (const id of s) { const k = mateKind(id)!; expect(k.pending).toBe(false); expect(k.refs.filter((r) => !r.optional).length).toBe(2); }
    }
  });
});

describe('blockedMates', () => {
  const part = (n: string) => n.split('.')[0];
  const same = (x: string, y: string) => part(x) === part(y);
  it('blocks every kind when the two faces already have a mate', () => {
    const f = [{ type: 'mate', kind: 'coincident', a: 'P1.F2.top', b: 'P2.F3.side' }];
    expect(Object.keys(blockedMates(f, 'P2.F3.side', 'P1.F2.top', ['coincident', 'distance'], same))).toEqual(['coincident', 'distance']);
  });
  it('blocks when the parts are locked, and not otherwise', () => {
    const f = [{ type: 'mate', kind: 'lock', a: 'P1.F1.x', b: 'P2.F1.y' }];
    expect(blockedMates(f, 'P1.F2.a', 'P2.F2.b', ['coincident'], same).coincident).toBe('asm.mate.blocked.locked');
    expect(blockedMates([{ type: 'mate', kind: 'coincident', a: 'P1.F1.x', b: 'P2.F1.y' }], 'P1.F2.a', 'P2.F2.b', ['coincident'], same)).toEqual({});
  });
});
