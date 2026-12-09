import { describe, it, expect } from 'vitest';
import { groupByFace, faceOfVertexIndex, edgeSegments, visibleEdges, facesGeometry, namesBox, positionsBox } from './meshgeom';

const tri = (z: number) => [0, 0, z, 1, 0, z, 0, 1, z];
const mesh = {
  positions: new Float32Array([...tri(0), ...tri(1), ...tri(2)]),
  normals: new Float32Array(27),
  triFace: new Int32Array([1, 0, 1]),
  faceIds: ['F2.C0', 'F2.C1'],
};

describe('groupByFace', () => {
  it('makes each face one contiguous range', () => {
    const g = groupByFace(mesh);
    expect(g.ranges).toEqual([
      { name: 'F2.C0', start: 0, count: 3 },
      { name: 'F2.C1', start: 3, count: 6 },
    ]);
  });
  it('maps a vertex index back to its face', () => {
    const g = groupByFace(mesh);
    expect(faceOfVertexIndex(g, 1)).toBe('F2.C0');
    expect(faceOfVertexIndex(g, 8)).toBe('F2.C1');
    expect(faceOfVertexIndex(g, 99)).toBeNull();
  });
  it('copes with an empty mesh', () => {
    const g = groupByFace({ positions: new Float32Array(0), normals: new Float32Array(0), triFace: new Int32Array(0), faceIds: [] });
    expect(g.ranges).toEqual([]);
  });
});

describe('edgeSegments', () => {
  it('turns a polyline of n points into n-1 segments', () => {
    const s = edgeSegments([{ pts: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] }]);
    expect(Array.from(s)).toEqual([0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0]);
  });
});
describe('facesGeometry and namesBox', () => {
  const g = groupByFace({
    positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 5, 5, 6, 5, 5, 5, 6, 5]),
    normals: new Float32Array(18), triFace: Int32Array.from([0, 1]), faceIds: ['A', 'B'],
  });
  it('collects only the named faces', () => {
    expect(facesGeometry(g, ['B']).positions).toEqual([5, 5, 5, 6, 5, 5, 5, 6, 5]);
    expect(facesGeometry(g, ['X']).positions).toEqual([]);
  });
  it('boxes faces and edges, null for unknown names', () => {
    expect(namesBox(g, [], ['A'])).toEqual({ min: [0, 0, 0], max: [1, 1, 0] });
    expect(namesBox(g, [{ key: 'A|B#1', pts: [[0, 0, 0], [9, 0, 0]] }], ['B', 'A|B#1'])).toEqual({ min: [0, 0, 0], max: [9, 6, 5] });
    expect(namesBox(g, [], ['nope'])).toBeNull();
    expect(namesBox(null, [], ['A'])).toBeNull();
  });
});

import { nameOwner, withoutOwned } from './meshgeom';

describe('nameOwner / withoutOwned (feature hide)', () => {
  it('reads the feature id from face and edge names', () => {
    expect(nameOwner('F5.S.e1')).toBe('F5');
    expect(nameOwner('F12.C1')).toBe('F12');
    expect(nameOwner('F5.C1|F5.C2#0')).toBe('F5');
    expect(nameOwner('F5')).toBe('F5');
    expect(nameOwner('vertex:1,2,3')).toBeNull();
  });
  it('drops the triangles and edges a hidden feature made and keeps the rest', () => {
    const m = { positions: new Float32Array([...tri(0), ...tri(1), ...tri(2)]), normals: new Float32Array(27), triFace: new Int32Array([1, 0, 1]), faceIds: ['F2.C0', 'F7.C1'] };
    const edges = [{ key: 'F2.C0|F7.C1#0', pts: [[0, 0, 0]] }, { key: 'F7.C1|F7.C2#0', pts: [[1, 1, 1]] }, { pts: [[2, 2, 2]] }];
    const r = withoutOwned(m, edges, new Set(['F7']));
    expect(Array.from(r.mesh.triFace)).toEqual([0]);
    expect(r.mesh.positions.length).toBe(9);
    expect(Array.from(r.mesh.positions)).toEqual(tri(1));
    expect(r.edges.map((e) => e.key)).toEqual(['F2.C0|F7.C1#0', undefined]);
    expect(withoutOwned(m, edges, new Set(['F9'])).mesh).toBe(m);
  });
});

describe('positionsBox', () => {
  it('bounds the vertices', () => {
    expect(positionsBox(new Float32Array([1, 2, 3, -4, 5, 0, 2, -1, 9]))).toEqual({ min: [-4, -1, 0], max: [2, 5, 9] });
  });
  it('is null for nothing', () => { expect(positionsBox(new Float32Array(0))).toBeNull(); });
});

describe('visibleEdges (the Tangent edges layer)', () => {
  const edges = [{ key: 'crease', pts: [[0, 0, 0], [1, 0, 0]] }, { key: 'diagonal', gentle: true, pts: [[0, 0, 0], [1, 1, 0]] }, { key: 'join', smooth: true, gentle: true, pts: [[0, 0, 0], [0, 1, 0]] }];
  it('with the layer on every edge is drawn', () => { expect(visibleEdges(edges, true).map((e) => e.key)).toEqual(['crease', 'diagonal', 'join']); });
  it('with the layer off the gentle and smooth edges are left out, the creases stay (knurl: 8284 -> 6804 segments)', () => {
    expect(visibleEdges(edges, false).map((e) => e.key)).toEqual(['crease']);
    expect(edgeSegments(visibleEdges(edges, false)).length / 6).toBe(1);
  });
});

describe('groupByFace, edgeSegments and withoutFaces give what the plain versions gave', () => {
  // the earlier implementations (a comparison sort, one subarray per triangle), kept here as the reference
  const refGroup = (m: { positions: Float32Array; normals: Float32Array; triFace: Int32Array; faceIds: string[] }, rank?: (f: string) => number) => {
    const n = m.triFace.length, rk = rank ? m.faceIds.map((x) => rank(x)) : null;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (rk ? rk[m.triFace[a]] - rk[m.triFace[b]] : 0) || m.triFace[a] - m.triFace[b] || a - b);
    const positions = new Float32Array(n * 9), normals = new Float32Array(n * 9), ranges: Array<{ name: string; start: number; count: number }> = [];
    order.forEach((t, k) => {
      positions.set(m.positions.subarray(t * 9, t * 9 + 9), k * 9); normals.set(m.normals.subarray(t * 9, t * 9 + 9), k * 9);
      const f = m.triFace[t], last = ranges.at(-1);
      if (last && last.name === m.faceIds[f]) last.count += 3; else ranges.push({ name: m.faceIds[f] ?? `face#${f}`, start: k * 3, count: 3 });
    });
    return { positions, normals, ranges, triOrder: Int32Array.from(order) };
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const randomMesh = (nTri: number, nFace: number) => {
    const triFace = Int32Array.from({ length: nTri }, () => Math.floor(rnd() * nFace));
    const faceIds = Array.from({ length: nFace }, (_, i) => (i % 7 === 3 ? 'F1.C0' : `F${i % 5}.C${i}`));   // some faces share a name
    return { positions: Float32Array.from({ length: nTri * 9 }, () => rnd()), normals: Float32Array.from({ length: nTri * 9 }, () => rnd()), triFace, faceIds };
  };
  it('groups in the same order, with and without ranks', () => {
    for (const [nTri, nFace] of [[0, 0], [1, 1], [50, 6], [2000, 140]]) {
      const m = randomMesh(nTri, nFace);
      expect(groupByFace(m)).toEqual(refGroup(m));
      const rank = (f: string) => (f.startsWith('F2') ? 2 : f.startsWith('F4') ? 1 : 0);
      expect(groupByFace(m, rank)).toEqual(refGroup(m, rank));
    }
  });
  it('edge segments: one pair of points per span, polylines of one point give none', () => {
    const edges = [{ pts: [[0, 0, 0], [1, 2, 3], [4, 5, 6]] }, { pts: [[9, 9, 9]] }, { pts: [] }, { pts: [[1, 1, 1], [2, 2, 2]] }];
    expect([...edgeSegments(edges)]).toEqual([0, 0, 0, 1, 2, 3, 1, 2, 3, 4, 5, 6, 1, 1, 1, 2, 2, 2]);
  });
});
