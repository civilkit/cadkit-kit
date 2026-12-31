// With the kernel's curvature mesh on screen, a face tint has to be cut from that mesh: the display mesh is tessellated
// differently, and a tint made from it breaks into blotches over the colours.
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { readCurvatureBodies } from './analysis';
import { AnalysisLayer } from './analysisLayer';
import { Viewport } from './viewport';

const tri = (z: number) => [0, 0, z, 1, 0, z, 0, 1, z];
/** One body, two faces of one triangle each, at z = 5 and 6 (the display mesh below has them at z = 0 and 1). */
const reply = { bodies: [{ id: null, faces: ['F1.a', 'F1.b'], mesh: { positions: new Float32Array([...tri(5), ...tri(6)]), normals: new Float32Array([...tri(1), ...tri(1)]), k: new Float32Array(12), triFace: new Int32Array([0, 1]) } }] };
const grouped = { positions: new Float32Array([...tri(0), ...tri(1), ...tri(2)]), normals: new Float32Array(27), ranges: [{ name: 'F1.a', start: 0, count: 3 }, { name: 'F1.b', start: 3, count: 3 }, { name: 'F9.sheet', start: 6, count: 3 }] };
const zs = (positions: ArrayLike<number>) => Array.from({ length: positions.length / 9 }, (_, i) => positions[9 * i + 2]);

const layer = () => new AnalysisLayer(new THREE.Scene(), () => {});
const bare = (analysis: AnalysisLayer) => {
  const v = Object.create(Viewport.prototype) as Record<string, any>;
  Object.assign(v, { analysis, grouped, scene: new THREE.Scene(), hoverObj: null, highlight: null, edgeHighlight: null, selectedNames: new Set(), glassFaces: new Set(), edges: [],
    requestRender: vi.fn(), dropFat: vi.fn(), expandNames: (n: string[]) => n, edgeIndex: () => -1 });
  return v;
};
const tinted = (m: THREE.Mesh) => zs(m.geometry.getAttribute('position').array);

describe('face tints over the exact curvature mesh', () => {
  it('the reply keeps which face each triangle belongs to', () => {
    const [b] = readCurvatureBodies(reply);
    expect(b.faces).toEqual(['F1.a', 'F1.b']);
    expect(Array.from(b.triFace!)).toEqual([0, 1]);
  });

  it('hover and selection are cut from the mesh on screen, and from the display mesh without the analysis', () => {
    const a = layer(), v = bare(a);
    v.setHover('F1.b');
    expect(tinted(v.hoverObj)).toEqual([1]);
    a.showExact(null, readCurvatureBodies(reply), 'mean');
    v.setHover('F1.b');
    expect(tinted(v.hoverObj)).toEqual([6]);
    v.setHighlight(['F1.a']);
    expect(tinted(v.highlight)).toEqual([5]);
    a.hideExact();
    v.setHighlight(['F1.a']);
    expect(tinted(v.highlight)).toEqual([0]);
  });

  it('a face the curvature mesh does not have still gets its tint from the display mesh', () => {
    const a = layer(), v = bare(a);
    a.showExact(null, readCurvatureBodies(reply), 'mean');
    v.setHighlight(['F1.a', 'F9.sheet']);
    expect(tinted(v.highlight).sort()).toEqual([2, 5]);
  });
});
