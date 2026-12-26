// Redrawing: a new line or point never takes the id of one the sketch had when it was opened, so features that name the old
// ones are seen as having lost them (and can be relinked) instead of silently meaning something else.
import { describe, expect, it } from 'vitest';
import { fromFeature, toFeature } from './draft';
import { nextId } from './tools/builders';

const opened = fromFeature({ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p7', x: 1, y: 0 }], entities: [{ id: 'e4', type: 'line', p1: 'p1', p2: 'p7' }], constraints: [] });

describe('ids after deleting and redrawing', () => {
  it('carries on past the ids the sketch was opened with', () => {
    const emptied = { ...opened, points: [], entities: [] };
    expect(nextId(emptied, 'e')).toBe('e5');
    expect(nextId(emptied, 'p')).toBe('p8');
  });
  it('still counts from what is in the sketch now', () => {
    expect(nextId({ ...opened, entities: [{ id: 'e9', type: 'line', p1: 'p1', p2: 'p7' }] }, 'e')).toBe('e10');
  });
  it('is not written into the saved sketch', () => {
    expect(Object.keys(toFeature(opened)).sort()).toEqual(['constraints', 'entities', 'id', 'plane', 'points', 'type']);
  });
});
