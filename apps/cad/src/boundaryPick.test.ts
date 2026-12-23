// Boundary surface takes the open edges of sheets (one face each) as well as edges between two faces.
import { describe, expect, it } from 'vitest';
import { boundarySurfaceOps } from './featureCreators';

const free = (n: number) => ({ key: `W${n}.S.e1#2`, faces: [`W${n}.S.e1`], mid: [n, 0, 0] });
const edges = [free(1), free(2), free(3), free(4)] as never;
const ctx = (selection: string[]) => ({ doc: { features: [] }, selection, selectedId: null, mode: 'edge', edges, box: null }) as never;
const keys = [1, 2, 3, 4].map((n) => free(n).key);
type Made = Array<{ feature: { boundaries: Array<{ faces: string[] } | null>; continuity?: string[]; draftNew?: boolean } }>;
const made = (n: number) => (boundarySurfaceOps(ctx(keys.slice(0, n))) as unknown as Made)[0].feature;
const faces = (n: number) => made(n).boundaries.map((b) => b?.faces[0] ?? null);

describe('boundary surface from sheet edges', () => {
  it('takes four open edges in the order picked, or two as profiles, each tangent to its sheet', () => {
    expect(faces(4)).toEqual(['W1.S.e1', 'W2.S.e1', 'W3.S.e1', 'W4.S.e1']);
    expect(faces(2)).toEqual(['W1.S.e1', 'W2.S.e1']);
    expect(made(2).continuity).toEqual(['G1', 'G1']);
    expect(made(2).draftNew).toBeUndefined();
  });
  it('with nothing or one edge picked it is a draft with slots to fill', () => {
    expect(made(0)).toMatchObject({ draftNew: true, boundaries: [null, null, null, null] });
    expect(faces(1)).toEqual(['W1.S.e1', null, null, null]);
  });
});
