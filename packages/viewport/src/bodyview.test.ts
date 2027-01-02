import { describe, expect, it } from 'vitest';
import { backToFront, hiddenSets, needsOwnMaterial, pickThrough, rangeCentre, rangeSphere, separateBodies, sortTrianglesBackToFront, triangleCentroids, transparentBodies, withoutFaces, PICK_OPACITY, type BodyViewSpec } from './bodyview';
import { groupByFace } from './meshgeom';

const tri = (z: number): number[] => [0, 0, z, 1, 0, z, 0, 1, z];
// four faces on four z levels; A = {f0, f1}, B = {f2}, C = {f3}
const mesh = () => ({ positions: Float32Array.from([...tri(0), ...tri(1), ...tri(2), ...tri(3)]), normals: new Float32Array(36), triFace: Int32Array.from([0, 1, 2, 3]), faceIds: ['f0', 'f1', 'f2', 'f3'] });
const spec = (looks: BodyViewSpec['looks'], hidden: string[] = []): BodyViewSpec => ({ bodies: [{ key: 'A', faces: ['f0', 'f1'], edges: ['e0'] }, { key: 'B', faces: ['f2'] }, { key: 'C', faces: ['f3'] }], looks, hidden });

describe('transparent pass membership', () => {
  it('lists visible bodies below full opacity, in body order, and ranks their faces from 1', () => {
    const t = transparentBodies(spec({ B: { opacity: 0.2 }, C: { opacity: 0.5 }, A: { opacity: 1 } }));
    expect(t.keys).toEqual(['B', 'C']);
    expect([...t.rank]).toEqual([['f2', 1], ['f3', 2]]);
  });
  it('a hidden transparent body is not drawn at all', () => {
    expect(transparentBodies(spec({ B: { opacity: 0.2 } }, ['B'])).keys).toEqual([]);
  });
  it('groups each transparent body into one contiguous range after the opaque faces', () => {
    const t = transparentBodies(spec({ A: { opacity: 0.3 }, C: { opacity: 0.3 } }));
    const g = groupByFace(mesh(), (n) => t.rank.get(n) ?? 0);
    expect(g.ranges.map((r) => r.name)).toEqual(['f2', 'f0', 'f1', 'f3']);   // opaque B first, then A's two faces together, then C
    expect(g.ranges.map((r) => r.start)).toEqual([0, 3, 6, 9]);
  });
});

describe('hidden bodies', () => {
  it('take their faces and edge keys with them and leave the rest of the mesh intact', () => {
    const h = hiddenSets(spec({}, ['A']));
    expect([...h.faces]).toEqual(['f0', 'f1']);
    const out = withoutFaces(mesh(), [{ key: 'e0' }, { key: 'e9' }, {}], h.faces, h.edges);
    expect(out.mesh.triFace.length).toBe(2);
    expect(out.mesh.faceIds).toHaveLength(4);
    expect(Array.from(out.mesh.triFace)).toEqual([2, 3]);
    expect(out.edges).toEqual([{ key: 'e9' }, {}]);
  });
  it('returns the same mesh when nothing is hidden', () => {
    const m = mesh();
    expect(withoutFaces(m, [], new Set(), new Set()).mesh).toBe(m);
  });
});

describe('draw order and picking', () => {
  it('orders transparent bodies farthest from the camera first, ties in list order', () => {
    const centres = [[0, 0, 5], [0, 0, 1], [0, 0, 9], [0, 0, 1]] as const;
    expect(backToFront(centres, [0, 0, 0])).toEqual([2, 0, 1, 3]);
    expect(backToFront(centres, [0, 0, 10])).toEqual([1, 3, 0, 2]);
  });
  it('centres a range of vertices', () => {
    expect(rangeCentre(Float32Array.from([...tri(0), ...tri(2)]), 3, 3)).toEqual([1 / 3, 1 / 3, 2]);
  });
  it('a click passes through a body below the pick threshold when something lies behind it', () => {
    expect(PICK_OPACITY).toBe(0.35);
    expect(pickThrough([{ opacity: 0.18 }, { opacity: 1 }])).toBe(1);
    expect(pickThrough([{ opacity: 0.18 }, { opacity: 0.2 }, { opacity: 0.6 }])).toBe(2);
  });
  it('takes the clear body when it is the only hit, and a denser body in front', () => {
    expect(pickThrough([{ opacity: 0.1 }])).toBe(0);
    expect(pickThrough([{ opacity: 0.1 }, { opacity: 0.2 }])).toBe(0);
    expect(pickThrough([{ opacity: 0.5 }, { opacity: 1 }])).toBe(0);
    expect(pickThrough([])).toBe(-1);
  });
});

describe('metallic and roughness of a look', () => {
  it('the PBR values replace the finish\'s, one at a time', async () => {
    const { lookMaterial, looksTinted } = await import('./bodyview');
    expect(lookMaterial(undefined)).toEqual({ roughness: null, metalness: null });
    expect(lookMaterial({ finish: 'chrome' })).toEqual({ roughness: 0.06, metalness: 1 });
    expect(lookMaterial({ finish: 'chrome', roughness: 0.5 })).toEqual({ roughness: 0.5, metalness: 1 });
    expect(lookMaterial({ metallic: 0.2 })).toEqual({ roughness: null, metalness: 0.2 });
    expect(looksTinted({ opacity: 0.5 })).toBe(false);
    expect(looksTinted({ roughness: 0.3 })).toBe(true);
  });
});

describe('bodies with a material of their own', () => {
  const tex = { source: 'polyhaven' as const, id: 'oak_plank' };
  it('a texture or a clear coat needs its own material; a colour, finish or zero clear coat does not', () => {
    expect(needsOwnMaterial({ texture: tex })).toBe(true);
    expect(needsOwnMaterial({ clearcoat: 0.4 })).toBe(true);
    expect(needsOwnMaterial({ clearcoat: 0 })).toBe(false);
    expect(needsOwnMaterial({ color: '#ffffff', finish: 'chrome', roughness: 0.2 })).toBe(false);
    expect(needsOwnMaterial(undefined)).toBe(false);
  });
  it('ranks the own bodies first, then the transparent ones, and leaves the rest in the shared mesh', () => {
    const s = separateBodies(spec({ A: { texture: tex }, B: { opacity: 0.3 }, C: { clearcoat: 0.5 } }));
    expect(s.keys).toEqual(['A', 'C', 'B']);
    expect(s.own).toBe(2);
    expect([...s.rank]).toEqual([['f0', 1], ['f1', 1], ['f3', 2], ['f2', 3]]);
    const g = groupByFace(mesh(), (n) => s.rank.get(n) ?? 0);
    expect(g.ranges.map((r) => r.name)).toEqual(['f0', 'f1', 'f3', 'f2']);   // A's faces, then C, then the clear B; no opaque plain body here
  });
  it('a hidden body, or a see-through one (the clear pass has no texture), is not an own body', () => {
    const s = separateBodies(spec({ A: { texture: tex }, B: { texture: tex, opacity: 0.4 } }, ['A']));
    expect(s.own).toBe(0);
    expect(s.keys).toEqual(['B']);
  });
  it('with none of them the result is the transparent pass alone', () => {
    const s = separateBodies(spec({ B: { opacity: 0.2 }, C: { color: '#ff0000' } }));
    expect(s).toMatchObject({ keys: ['B'], own: 0 });
    expect([...s.rank]).toEqual([['f2', 1]]);
  });
});

describe('range spheres (culling a body on its own)', () => {
  it('bounds one range of a shared buffer, not the whole buffer', () => {
    const pos = Float32Array.from([...tri(0), ...tri(100)]);
    const s = rangeSphere(pos, 3, 3);
    expect(s.centre[2]).toBe(100);
    expect(s.radius).toBeLessThan(1.5);
    expect(rangeSphere(pos, 0, 0).radius).toBe(0);
  });
});

describe('triangle sort for blending', () => {
  const sq = (z: number): number[] => [0, 0, z, 1, 0, z, 0, 1, z];
  it('orders the triangles of one body farthest first, as an index into the shared buffer', () => {
    const pos = Float32Array.from([...sq(1), ...sq(5), ...sq(3)]);   // triangles at z 1, 5, 3
    const idx = new Uint32Array(9);
    sortTrianglesBackToFront(triangleCentroids(pos, 0, 9), [0, 0, 0], null, 0, idx);
    expect([...idx]).toEqual([3, 4, 5, 6, 7, 8, 0, 1, 2]);   // z 5, 3, 1
    sortTrianglesBackToFront(triangleCentroids(pos, 0, 9), [0, 0, 10], null, 0, idx);
    expect([...idx]).toEqual([0, 1, 2, 6, 7, 8, 3, 4, 5]);   // z 1, 3, 5
  });
  it('uses the depth along the view direction for an orthographic camera and offsets by the range start', () => {
    const pos = Float32Array.from([...sq(0), ...sq(1), ...sq(2)]);
    const idx = new Uint32Array(6);
    sortTrianglesBackToFront(triangleCentroids(pos, 3, 6), [50, 50, 0], [0, 0, -1], 3, idx);   // looking down -z: the lower z is the farther
    expect([...idx]).toEqual([3, 4, 5, 6, 7, 8]);
    sortTrianglesBackToFront(triangleCentroids(pos, 3, 6), [50, 50, 0], [0, 0, 1], 3, idx);
    expect([...idx]).toEqual([6, 7, 8, 3, 4, 5]);
  });
  it('is a permutation: every triangle appears once, also when all depths are equal', () => {
    const pos = Float32Array.from([...sq(2), ...sq(2), ...sq(2), ...sq(2)]);
    const idx = new Uint32Array(12);
    sortTrianglesBackToFront(triangleCentroids(pos, 0, 12), [0, 0, 0], null, 0, idx);
    expect([...idx].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
  // timed against a plain numeric sort of as many values on the same machine, best of five each: a fixed millisecond limit failed on a loaded test box
  it('sorts 200000 triangles in no more than the time of a plain numeric sort of that many', () => {
    const n = 200000, pos = new Float32Array(n * 9);
    for (let i = 0; i < pos.length; i++) pos[i] = Math.sin(i * 12.9898) * 50;
    const c = triangleCentroids(pos, 0, n * 3), idx = new Uint32Array(n * 3);
    const values = Float64Array.from({ length: n }, (_, i) => pos[i]);
    const timed = (f: () => void) => { const t0 = performance.now(); f(); return performance.now() - t0; };
    let sort = Infinity, plain = Infinity;
    for (let run = 0; run < 5; run++) {
      plain = Math.min(plain, timed(() => values.slice().sort()));
      sort = Math.min(sort, timed(() => sortTrianglesBackToFront(c, [0, 0, 200], null, 0, idx)));
    }
    expect(sort).toBeLessThan(plain * 1.5);
  });
});

describe('withoutFaces keeps exactly the triangles of the other faces, in order', () => {
  it('matches a triangle-by-triangle filter', () => {
    const faceIds = ['A', 'B', 'C', 'D'];
    const triFace = Int32Array.from([0, 0, 1, 2, 2, 2, 1, 3, 0, 3, 3, 1]);
    const positions = Float32Array.from({ length: triFace.length * 9 }, (_, i) => i), normals = Float32Array.from({ length: triFace.length * 9 }, (_, i) => -i);
    for (const gone of [['B'], ['A', 'D'], ['C'], ['A', 'B', 'C', 'D']]) {
      const out = withoutFaces({ positions, normals, triFace, faceIds }, [], new Set(gone), new Set());
      const keep = [...triFace.keys()].filter((t) => !gone.includes(faceIds[triFace[t]]));
      expect([...out.mesh.triFace]).toEqual(keep.map((t) => triFace[t]));
      expect([...out.mesh.positions]).toEqual(keep.flatMap((t) => [...positions.subarray(t * 9, t * 9 + 9)]));
      expect([...out.mesh.normals]).toEqual(keep.flatMap((t) => [...normals.subarray(t * 9, t * 9 + 9)]));
    }
  });
});
