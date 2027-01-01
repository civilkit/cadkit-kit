import { describe, expect, it } from 'vitest';
import { part, plate } from './fixtures';
import { fieldDrives, getPath, root, rootVariables, setPath, valueOf } from './fields';
import { Amounts, opsBetween } from './plan';
import { parseName } from './drives';

describe('numbers of a document', () => {
  it('finds a root of a curved formula', () => expect(root((x) => x * x, 3, 16)).toBeCloseTo(4, 9));
  it('goes behind an expression to the plain variables', () => {
    const d = part(plate(), [{ name: 'a', expr: '4' }, { name: 'b', expr: 'a*2' }]);
    expect(rootVariables(d, '=b+a')).toEqual(['a']);
    expect(valueOf(d, '=b+a')).toBe(12);
  });
  it('writes a path without touching the original', () => {
    const o = { a: [{ b: 1 }, 2] }, p = setPath(o, 'a.0.b', 5);
    expect([getPath(o, 'a.0.b'), getPath(p, 'a.0.b'), p.a[1]]).toEqual([1, 5, 2]);
  });
  it('stops a depth above zero', () => {
    const d = part(plate()), [w] = fieldDrives(d, 'F2', 'depth', 1, { kind: 'size', name: 'Depth', min: 0 });
    expect(w.apply(d, -10)).toBeNull();
    expect(opsBetween(d, w.apply(d, 0.1)!)).toEqual([{ op: 'set', id: 'F2', path: 'depth', value: 10.1 }]);
  });
  it('reads names', () => {
    const d = part(plate());
    expect(parseName(d, 'F2.S.e1~2@F5.1@F9.3')).toEqual({ feature: 'F2', role: 'S.e1', entity: 'e1', tail: undefined, copies: [{ feature: 'F5', k: 1 }, { feature: 'F9', k: 3 }] });
    expect(parseName(d, 'F2.S.e1.W0')).toMatchObject({ entity: 'e1', tail: 'W0' });
  });
  it('maps travel to amount through measured points', () => {
    const a = new Amounts();
    expect(a.amount(3)).toBe(3);
    a.add(2, 1);
    expect(a.amount(6)).toBeCloseTo(3, 12);
    for (const x of [1, 3, 4]) a.add(x * x, x);                 // travel = amount squared, plus the point (2, 1) far off
    expect(a.amount(0)).toBe(0);
  });
});
