import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AnalysisLayer } from './analysisLayer';
import { DEFAULT_ANALYSIS } from './analysis';

/** An indexed grid (a bowl-ish patch) like the SubD cage preview hands over. */
function previewMesh(): THREE.Mesh {
  const n = 6, pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = i / n - 0.5, y = j / n - 0.5, z = x * x + y * y;
    pos.push(x, y, z);
    const l = Math.hypot(2 * x, 2 * y, 1); nor.push((-2 * x) / l, (-2 * y) / l, 1 / l);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial());
}

describe('AnalysisLayer.applyPreview (the mesh shown during a SubD cage drag)', () => {
  it('zebra needs only the shader hook: the mesh stays indexed and gets no colours', () => {
    const legends: unknown[] = [];
    const layer = new AnalysisLayer(new THREE.Scene(), (l) => legends.push(l));
    const m = previewMesh();
    layer.applyPreview(m, { ...DEFAULT_ANALYSIS, mode: 'zebra' });
    expect(m.geometry.index).not.toBeNull();
    expect(m.geometry.getAttribute('color')).toBeUndefined();
    expect(typeof (m.material as THREE.Material).onBeforeCompile).toBe('function');
    expect((m.material as THREE.Material).onBeforeCompile.toString()).not.toBe('function () {}');
  });
  it('curvature colours are computed from the preview triangles and switch vertex colours on', () => {
    const legends: unknown[] = [];
    const layer = new AnalysisLayer(new THREE.Scene(), (l) => legends.push(l));
    const m = previewMesh();
    layer.applyPreview(m, { ...DEFAULT_ANALYSIS, mode: 'gaussian' });
    const col = m.geometry.getAttribute('color');
    expect(col).toBeDefined();
    expect(col.count).toBe(m.geometry.getAttribute('position').count);
    expect((m.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect(legends.length).toBeGreaterThan(0);
  });
  it('draft colours follow the normals and a changed mesh gives changed colours', () => {
    const layer = new AnalysisLayer(new THREE.Scene(), () => {});
    const m = previewMesh();
    layer.applyPreview(m, { ...DEFAULT_ANALYSIS, mode: 'draft', pull: [0, 0, 1] });
    const a = Array.from(m.geometry.getAttribute('color').array as Float32Array);
    const m2 = previewMesh();
    layer.applyPreview(m2, { ...DEFAULT_ANALYSIS, mode: 'draft', pull: [1, 0, 0] });
    const b = Array.from(m2.geometry.getAttribute('color').array as Float32Array);
    expect(a).not.toEqual(b);
  });
  it('hides the comb while the preview is shown and shows it again after', () => {
    const scene = new THREE.Scene();
    const layer = new AnalysisLayer(scene, () => {});
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
    layer.apply({ mesh: null, grouped: null, faces: true, tints: null, o: { ...DEFAULT_ANALYSIS, comb: true }, lines: [[[0, 0, 0], [1, 0, 0], [2, 1, 0], [3, 3, 0]]], size: 5, combVisible: true });
    const comb = scene.children.find((c) => (c as THREE.LineSegments).isLineSegments);
    expect(comb).toBeDefined();
    layer.applyPreview(previewMesh(), DEFAULT_ANALYSIS);
    expect(comb!.visible).toBe(false);
    layer.endPreview();
    expect(comb!.visible).toBe(true);
  });
  it('a body with no analysis leaves the preview plain', () => {
    const layer = new AnalysisLayer(new THREE.Scene(), () => {});
    const m = previewMesh();
    layer.applyPreview(m, DEFAULT_ANALYSIS);
    expect(m.geometry.getAttribute('color')).toBeUndefined();
    expect(m.geometry.index).not.toBeNull();
  });
});

describe('AnalysisLayer.apply while a handle is dragged', () => {
  function bowl() {
    const m = previewMesh();
    const g = m.geometry.toNonIndexed();
    const pos = g.getAttribute('position').array as Float32Array, nor = g.getAttribute('normal').array as Float32Array;
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
    const grouped = { positions: pos, normals: nor, ranges: [{ name: 'F1', start: 0, count: pos.length / 3 }], triOrder: new Int32Array(0) };
    return { mesh, grouped };
  }
  const run = (layer: AnalysisLayer, b: ReturnType<typeof bowl>, dragging: boolean) =>
    layer.apply({ mesh: b.mesh, grouped: b.grouped, faces: true, tints: null, o: { ...DEFAULT_ANALYSIS, mode: 'gaussian' }, lines: [], size: 1, combVisible: true, dragging });

  it('reuses the colour map of a moment ago for a step of a drag, and computes again when not dragging', () => {
    const layer = new AnalysisLayer(new THREE.Scene(), () => {});
    const b = bowl();
    run(layer, b, true);
    const first = b.mesh.geometry.getAttribute('color').array;
    run(layer, b, true);
    expect(b.mesh.geometry.getAttribute('color').array).toBe(first);
    run(layer, b, false);
    expect(b.mesh.geometry.getAttribute('color').array).not.toBe(first);
  });
  it('computes a fresh map when the vertex count changed, even during a drag', () => {
    const layer = new AnalysisLayer(new THREE.Scene(), () => {});
    const a = bowl();
    run(layer, a, true);
    const first = a.mesh.geometry.getAttribute('color').array;
    const b = bowl();
    b.grouped.positions = b.grouped.positions.slice(0, 90); b.grouped.normals = b.grouped.normals.slice(0, 90); b.grouped.ranges = [{ name: 'F1', start: 0, count: 30 }];
    b.mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.grouped.positions, 3));
    run(layer, b, true);
    expect(b.mesh.geometry.getAttribute('color').array).not.toBe(first);
    expect(b.mesh.geometry.getAttribute('color').count).toBe(30);
  });
});
