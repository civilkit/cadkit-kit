import { describe, expect, it } from 'vitest';
import type { SketchDraft } from './types';
import { annotate } from './annotations';
import { markOffsetsOf, pruneMarkOffsets, resetMarkOffset, setMarkOffset, takesOffset, withMarkOffsets } from './markPlacement';
import { toFeature } from './draft';

const draft = (): SketchDraft => ({
  points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 10, y: 0 }, { id: 'p3', x: 10, y: 5 }],
  entities: [{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }],
  constraints: [{ id: 'k1', type: 'horizontal', refs: ['e1'] }, { id: 'k2', type: 'perpendicular', refs: ['e1', 'e2'] }, { id: 'k3', type: 'distance', refs: ['p1', 'p2'], value: 10 }, { id: 'k4', type: 'pldist', refs: ['p3', 'e1'], value: 5 }],
} as unknown as SketchDraft);

describe('markOffset (view-only offsets of glyph chips and shapeless dimensions)', () => {
  it('stores, reads back, resets and is kept by toFeature without touching the constraints', () => {
    const d0 = draft();
    const d1 = setMarkOffset(d0, 'k1', { du: 1.5, dv: -2 });
    expect(markOffsetsOf(d1)).toEqual({ k1: { du: 1.5, dv: -2 } });
    expect(d1.constraints).toEqual(d0.constraints);
    expect((toFeature(d1) as { markOffset?: unknown }).markOffset).toEqual({ k1: { du: 1.5, dv: -2 } });
    const d2 = resetMarkOffset(d1, 'k1');
    expect(markOffsetsOf(d2)).toEqual({});
    expect(d2.extras).toBeUndefined();
    expect(resetMarkOffset(d0, 'k1')).toBe(d0);
    expect(markOffsetsOf(setMarkOffset(d1, 'k1', { du: 0, dv: 0 }))).toEqual({});   // a zero offset is the automatic place
  });
  it('ignores malformed entries and prunes the ones of deleted constraints', () => {
    const d = { ...draft(), extras: { markOffset: { k1: { du: 1, dv: 1 }, kx: { du: 2, dv: 2 }, k2: { du: 'a', dv: 0 } } } } as unknown as SketchDraft;
    expect(Object.keys(markOffsetsOf(d))).toEqual(['k1', 'kx']);
    expect(Object.keys(markOffsetsOf(pruneMarkOffsets(d)))).toEqual(['k1']);
    expect(pruneMarkOffsets(draft())).toEqual(draft());
  });
  it('moves marks and shapeless dimensions, never a dimension that has a drawn shape', () => {
    const list = annotate(draft(), { upp: 0.05 });
    const by = (id: string) => list.find((a) => a.id === id)!;
    expect(takesOffset(by('k1'))).toBe(true);       // glyph
    expect(takesOffset(by('k2'))).toBe(true);
    expect(takesOffset(by('k3'))).toBe(false);      // a linear dimension: level and side
    expect(takesOffset(by('k4'))).toBe(!by('k4').shape);
    const moved = withMarkOffsets(list, { k1: { du: 2, dv: 3 }, k3: { du: 9, dv: 9 } });
    expect(moved.find((a) => a.id === 'k1')!.at).toEqual({ x: by('k1').at.x + 2, y: by('k1').at.y + 3 });
    expect(moved.find((a) => a.id === 'k3')!.at).toEqual(by('k3').at);
    expect(withMarkOffsets(list, {})).toBe(list);
  });
});
