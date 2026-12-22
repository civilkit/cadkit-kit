// Thicken takes one surface per feature, so picking faces of several surfaces makes one Thicken each, in one edit.
import { describe, expect, it } from 'vitest';
import { thickenOps } from './featureCreators';

const surf = (id: string) => ({ type: 'surfaceExtrude', id, sketch: 'S' });
const ctx = (selection: string[], selectedId: string | null = null) =>
  ({ doc: { features: [surf('W1'), surf('W2'), surf('B')] }, selection, selectedId, mode: 'face', edges: [], box: null }) as never;
const surfaces = (ops: unknown) => (ops as Array<{ feature: { surface: string } }>).map((o) => o.feature.surface);

describe('thicken targets', () => {
  it('makes one Thicken for each surface picked', () => {
    expect(surfaces(thickenOps(ctx(['W1.S.e1', 'W2.S.e1'])))).toEqual(['W1', 'W2']);
  });
  it('takes the picked faces over the feature highlighted in the tree', () => {
    expect(surfaces(thickenOps(ctx(['W2.S.e1'], 'B')))).toEqual(['W2']);
  });
  it('with nothing picked takes the highlighted surface, else the last', () => {
    expect(surfaces(thickenOps(ctx([], 'W1')))).toEqual(['W1']);
    expect(surfaces(thickenOps(ctx([])))).toEqual(['B']);
  });
});
