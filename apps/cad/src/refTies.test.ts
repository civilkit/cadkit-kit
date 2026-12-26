import { describe, expect, it } from 'vitest';
import { tiesOf, tieOps } from './refTies';

const doc = {
  features: [
    { type: 'sketch', id: 'F1' },
    { type: 'shell', id: 'F3', faces: ['F2.S.e1', 'F2.C1'], thickness: 1 },
    { type: 'fillet', id: 'F4', edges: [{ faces: ['F2.S.e1', 'F2.C1'], at: [1, 2, 3] }, { faces: ['F2.S.e2', 'F2.C1'], at: [4, 5, 6] }], radius: 1 },
    { type: 'revolve', id: 'F5', axis: 'e1', sketch: 'F1' },
  ],
};
const face = { code: 'referenceLost', feature: 'F3', ref: 'F2.S.e1', tied: [{ id: 'F2.S.e7', text: 'left' }, { id: 'F2.S.e9', text: 'right' }] };
const edge = { code: 'referenceLost', feature: 'F4', ref: { faces: ['F2.C1', 'F2.S.e1'], at: [1, 2, 3] }, tied: [{ faces: ['F2.C1', 'F2.S.e7'], text: 'top' }] };
const axis = { code: 'referenceLost', feature: 'F5', ref: 'e1', tied: [{ id: 'e7' }] };

describe('tiesOf', () => {
  it('keeps only the warnings that name possible matches', () => {
    const ties = tiesOf([face, { code: 'referenceLost', feature: 'F3', ref: 'F2.S.e2' }, { code: 'referenceChanged', feature: 'F4', ref: 'x', tied: [] }]);
    expect(ties.map((t) => [t.feature, t.options.length])).toEqual([['F3', 2]]);
  });
});

describe('tieOps', () => {
  const feature = (ops: ReturnType<typeof tieOps>, id: string) => (ops.find((o) => (o as { id: string }).id === id) as unknown as { feature: Record<string, unknown> }).feature;

  it('replaces the chosen face, edge and curve, one replace per feature', () => {
    const ties = tiesOf([face, edge, axis]);
    const ops = tieOps(doc, ties, [1, 0, 0]);
    expect(feature(ops, 'F3').faces).toEqual(['F2.S.e9', 'F2.C1']);
    expect((feature(ops, 'F4').edges as Array<{ faces: string[] }>).map((e) => e.faces)).toEqual([['F2.C1', 'F2.S.e7'], ['F2.S.e2', 'F2.C1']]);
    expect(feature(ops, 'F5').axis).toBe('e7');
    expect(ops).toHaveLength(3);
    expect(doc.features[1]).toMatchObject({ faces: ['F2.S.e1', 'F2.C1'] });
  });

  it('leaves a reference with no choice as it was', () => {
    expect(tieOps(doc, tiesOf([face]), [null])).toEqual([]);
  });
});
