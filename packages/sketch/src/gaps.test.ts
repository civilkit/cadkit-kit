import { describe, expect, it } from 'vitest';
import type { SketchDraft } from './types';
import { closeGaps, findGaps, removeDuplicates } from './gaps';

const base = (points: SketchDraft['points'], entities: SketchDraft['entities'], constraints: SketchDraft['constraints'] = []): SketchDraft =>
  ({ id: 'F1', plane: { kind: 'std', id: 'front' }, points, entities, constraints, temp: [] });

// a square whose last corner is 0.4 mm short of the first
const open = base(
  [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 10, y: 0 }, { id: 'p3', x: 10, y: 10 }, { id: 'p4', x: 0, y: 10 }, { id: 'p5', x: 0.4, y: 0 }],
  [
    { id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' },
    { id: 'e3', type: 'line', p1: 'p3', p2: 'p4' }, { id: 'e4', type: 'line', p1: 'p4', p2: 'p5' },
  ],
);

describe('findGaps', () => {
  it('a closed loop has no loose ends', () => {
    const closed = base(open.points.slice(0, 4), [...open.entities.slice(0, 3), { id: 'e4', type: 'line', p1: 'p4', p2: 'p1' }]);
    expect(findGaps(closed)).toEqual({ loose: [], pairs: [], duplicates: [] });
  });
  it('names the two loose ends of a 0.4 mm gap and their distance', () => {
    const r = findGaps(open, 1);
    expect(r.loose.map((l) => l.pointId).sort()).toEqual(['p1', 'p5']);
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0].distance).toBeCloseTo(0.4, 9);
  });
  it('a gap wider than the tolerance is listed as loose but not paired', () => {
    const r = findGaps(open, 0.1);
    expect(r.loose).toHaveLength(2);
    expect(r.pairs).toEqual([]);
  });
  it('ends joined by a coincident constraint count as shared', () => {
    const joined = { ...open, constraints: [{ id: 'k1', type: 'coincident', refs: ['p5', 'p1'] }] };
    expect(findGaps(joined).loose).toEqual([]);
  });
  it('finds a line drawn twice over the same ends, in either direction', () => {
    const dup = { ...open, entities: [...open.entities, { id: 'e5', type: 'line', p1: 'p2', p2: 'p1' }] };
    expect(findGaps(dup).duplicates).toEqual(['e5']);
  });
});

describe('duplicates and loose ends together', () => {
  it('a line drawn twice does not hide the loose ends of the gap beside it', () => {
    const dup = { ...open, entities: [...open.entities, { id: 'e5', type: 'line', p1: 'p2', p2: 'p1' }] };
    const r = findGaps(dup, 1);
    expect(r.duplicates).toEqual(['e5']);
    expect(r.pairs).toHaveLength(1);
  });
});

describe('closeGaps / removeDuplicates', () => {
  it('adds one coincident for the near pair and the profile then reports closed', () => {
    const { draft, closed } = closeGaps(open, 1);
    expect(closed).toBe(1);
    expect(draft.constraints.map((c) => [c.type, c.refs])).toEqual([['coincident', ['p1', 'p5']]]);
    expect(findGaps(draft).loose).toEqual([]);
  });
  it('removes the duplicate and the constraints that named it', () => {
    const dup = { ...open, entities: [...open.entities, { id: 'e5', type: 'line', p1: 'p2', p2: 'p1' }], constraints: [{ id: 'k1', type: 'horizontal', refs: ['e5'] }] };
    const { draft, removed } = removeDuplicates(dup);
    expect(removed).toBe(1);
    expect(draft.entities.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(draft.constraints).toEqual([]);
  });
});
