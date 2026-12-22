// Boundary surface takes the open edges of sheets (one face each) as well as edges between two faces.
import { describe, expect, it } from 'vitest';
import { boundarySurfaceOps } from './featureCreators';
import { pickValue } from './featureCommands';

const free = (n: number) => ({ key: `W${n}.S.e1#2`, faces: [`W${n}.S.e1`], mid: [n, 0, 0] });
const edges = [free(1), free(2), free(3), free(4)] as never;
const ctx = (selection: string[]) => ({ doc: { features: [] }, selection, selectedId: null, mode: 'edge', edges, box: null }) as never;
const keys = [1, 2, 3, 4].map((n) => free(n).key);
const boundaries = (n: number) => (boundarySurfaceOps(ctx(keys.slice(0, n))) as Array<{ feature: { boundaries: Array<{ faces: string[] }> } }> | null)?.[0].feature.boundaries.map((b) => b.faces[0]);

describe('boundary surface from sheet edges', () => {
  it('takes four open edges in the order picked, or two as profiles', () => {
    expect(boundaries(4)).toEqual(['W1.S.e1', 'W2.S.e1', 'W3.S.e1', 'W4.S.e1']);
    expect(boundaries(2)).toEqual(['W1.S.e1', 'W2.S.e1']);
  });
  it('a side is replaced by an open edge', () => {
    expect(pickValue('boundaries.1', [keys[2]], edges)).toEqual({ kind: 'edge', faces: ['W3.S.e1'], at: [3, 0, 0] });
  });
});
