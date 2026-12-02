import { describe, expect, it } from 'vitest';
import { familyNesting, featureRows } from './treeModel';

const part = [
  { type: 'plane', id: 'F1', mode: 'offset', base: { kind: 'std', id: 'top' }, offset: 5, visible: false },
  { type: 'sketch', id: 'F2', plane: { kind: 'feature', id: 'F1' } },
  { type: 'extrude', id: 'F3', op: 'newBody', sketch: 'F2', name: 'Upright', body: 'Knuckle' },
  { type: 'plane', id: 'F4', mode: 'offset', base: { kind: 'std', id: 'top' }, offset: 9, visible: false },
  { type: 'sketch', id: 'F5', plane: { kind: 'feature', id: 'F4' } },
  { type: 'extrude', id: 'F6', op: 'newBody', sketch: 'F5', name: 'Boss', body: '__tool6' },
  { type: 'combine', id: 'F7', name: 'Boss', op: 'union', target: { body: 'Knuckle' }, tools: [{ body: '__tool6' }], keepTools: false },
];

describe('familyNesting', () => {
  it('puts a hidden plane under its sketch and a helper extrude under its combine; the families start folded at their root', () => {
    const n = familyNesting(part);
    expect(n.under).toEqual({ F1: 'F2', F4: 'F5', F6: 'F7' });
    expect([...n.roots].sort()).toEqual(['F3', 'F7']);
  });
  it('leaves a user plane (visible) and a plane two sketches stand on alone', () => {
    const user = part.map((f) => (f.id === 'F1' ? { ...f, visible: true } : f));
    expect(familyNesting(user).under.F1).toBeUndefined();
    const shared = [...part, { type: 'sketch', id: 'F8', plane: { kind: 'feature', id: 'F4' } }, { type: 'extrude', id: 'F9', sketch: 'F8', body: 'Knuckle', op: 'add' }];
    expect(familyNesting(shared).under.F4).toBeUndefined();
  });
  it('a part with none of this has no nesting', () => {
    const n = familyNesting([{ type: 'sketch', id: 'F1' }, { type: 'extrude', id: 'F2', sketch: 'F1', body: 'A' }]);
    expect(n.under).toEqual({}); expect(n.roots.size).toBe(0);
  });
  it('featureRows carries under and foldedAtStart; a thread parent wins over a family', () => {
    const rows = featureRows({ features: part as never });
    expect(rows.find((r) => r.id === 'F6')!.under).toBe('F7');
    expect(rows.find((r) => r.id === 'F7')!.foldedAtStart).toBe(true);
    expect(rows.find((r) => r.id === 'F5')!.foldedAtStart).toBeUndefined();
  });
});
