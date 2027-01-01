import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { apart, LiveBody, LiveStage, type StageParts } from './liveLayer';

// a flat square of side s at height z, two triangles
const square = (s: number, z: number) => new Float32Array([0, 0, z, s, 0, z, s, s, z, 0, 0, z, s, s, z, 0, s, z]);
const up = () => new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0));
const grouped = () => ({ positions: new Float32Array([...square(1, 0), ...square(1, 5)]), normals: new Float32Array([...up(), ...up()]), ranges: [{ name: 'low', start: 0, count: 6 }, { name: 'top', start: 6, count: 6 }] }) as never;
const line = (z: number) => [{ key: 'e', pts: [[0, 0, z], [1, 0, z]] }];

function base(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(36), 3));
  g.setAttribute('aSurf', new THREE.BufferAttribute(new Float32Array(24).fill(-1), 2));
  return g;
}

describe('apart', () => {
  it('compares shapes, not how they are cut up', () => {
    const other = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    expect(apart(square(1, 0), other)).toBeLessThan(1e-9);
    expect(apart(square(1, 0), square(1, 0.25))).toBeCloseTo(0.25);
    expect(apart(square(1, 0), square(1.5, 0))).toBeCloseTo(Math.SQRT1_2);
  });
  it('measures lines too', () => { expect(apart(new Float32Array([0, 0, 0, 2, 0, 0]), new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 0, 2, 0, 0]), 6)).toBeLessThan(1e-9); });
});

describe('LiveBody', () => {
  it('copies only what changed into the buffers it has', async () => {
    const b = new LiveBody(grouped(), line(5), base()), at = b.geometry.getAttribute('position');
    const bytes = b.apply({ faces: [{ name: 'top', positions: square(1, 7), normals: up() }], edges: [{ name: 'e', segments: new Float32Array([0, 0, 7, 1, 0, 7]) }] });
    expect(bytes).toBe(6 * 24 + 24);
    expect(b.geometry.getAttribute('position')).toBe(at);
    const want = { faces: new Map([['low', { positions: square(1, 0) }], ['top', { positions: square(1, 7) }]]), edges: new Map([['e', new Float32Array([0, 0, 7, 1, 0, 7])]]) };
    expect(await b.distanceTo(want)).toBeLessThan(1e-6);
    b.apply({ faces: [], edges: [], gone: { faces: ['low'] } });
    expect(await b.distanceTo(want)).toBeNull();
  });
  it('two builds of one part may number their edges differently', async () => {
    const seg = (z: number) => new Float32Array([0, 0, z, 1, 0, z]), b = new LiveBody(grouped(), line(5), base()), faces = new Map([['low', { positions: square(1, 0) }], ['top', { positions: square(1, 7) }]]);
    b.apply({ full: true, faces: [...faces].map(([name, f]) => ({ name, positions: f.positions, normals: up() })), edges: [{ name: 'a|b#1', segments: seg(1) }, { name: 'a|c#2', segments: seg(2) }] });
    expect(await b.distanceTo({ faces, edges: new Map([['a|c#1', seg(2)], ['a|b#2', seg(1)]]) })).toBeLessThan(1e-6);
    expect(await b.distanceTo({ faces, edges: new Map([['a|c#1', seg(2)], ['a|d#2', seg(1)]]) })).toBeNull();
  });
  it('a corner that only cuts a curve in two may be elsewhere on the curve, the curve itself may not', async () => {
    const seg = (x: number, y: number, z = 1) => new Float32Array([x, 0, z, y, 0, z]), faces = new Map([['low', { positions: square(1, 0) }], ['top', { positions: square(1, 7) }]]);
    const b = new LiveBody(grouped(), line(5), base());
    b.apply({ full: true, faces: [...faces].map(([name, f]) => ({ name, positions: f.positions, normals: up() })), edges: [{ name: 'a|b#1', segments: seg(0, 6) }, { name: 'a|b#2', segments: seg(6, 10) }] });
    expect(await b.distanceTo({ faces, edges: new Map([['a|b#1', seg(0, 3.5)], ['a|b#2', seg(3.5, 10)]]) })).toBeLessThan(1e-6);
    expect(await b.distanceTo({ faces, edges: new Map([['a|b#1', seg(0, 10)]]) })).toBeLessThan(1e-6);                                        // cut in one build only
    expect(await b.distanceTo({ faces, edges: new Map([['a|b#1', seg(0, 3.5)], ['a|b#2', seg(3.5, 10, 1.25)]]) })).toBeCloseTo(0.25);         // one piece lies off
    expect(await b.distanceTo({ faces, edges: new Map([['a|b#1', seg(0, 3.5)]]) })).toBeCloseTo(6.5);                                          // one piece is missing
    expect(await b.distanceTo({ faces, edges: new Map([['a|b#1', seg(0, 3.5)], ['a|c#2', seg(3.5, 10)]]) })).toBeNull();                      // between other faces: that corner counts
  });
  it('gives new faces the finish of the others and lets the card draw all lines after the buffers grew', () => {
    const b = new LiveBody(grouped(), line(5), base());
    (b.lines as { _maxInstanceCount?: number })._maxInstanceCount = 1;                    // what three.js notes at the first draw
    b.apply({ faces: [{ name: 'new', positions: new Float32Array(900), normals: new Float32Array(900) }], edges: [{ name: 'n', segments: new Float32Array(6 * 300) }] });
    expect((b.lines as { _maxInstanceCount?: number })._maxInstanceCount).toBeUndefined();
    const s = b.mesh.slots.get('new')!, finish = b.geometry.getAttribute('aSurf');
    expect(finish.getX(s.start + 5)).toBe(-1);
    expect(b.geometry.drawRange.count % 3).toBe(0);
  });
});

describe('LiveStage', () => {
  it('draws an unproven picture lighter and puts everything back at the end', () => {
    const geo = base(), mat = new THREE.MeshStandardMaterial(), mesh = new THREE.Mesh(geo, mat), hull = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()), scene = new THREE.Scene();
    const parts: StageParts = { scene, grouped: grouped(), edges: line(5), mesh, hull, lines: [], hide: [], clearTints: () => {}, redraw: () => {} };
    const st = new LiveStage(() => parts);
    expect(st.begin('top')).toBe(true);
    expect(mesh.geometry).not.toBe(geo);
    st.apply({ faces: [], edges: [] }, false);
    expect(mat.opacity).toBeLessThan(0.5);
    expect(hull.visible).toBe(false);
    st.apply({ faces: [], edges: [] }, true);
    expect(mat.opacity).toBe(1);
    st.apply({ faces: [], edges: [] }, false);
    st.end();
    expect([mat.opacity, mat.transparent, hull.visible, mesh.geometry === geo, scene.children.length]).toEqual([1, false, true, true, 0]);
  });
  it('does not start when the bodies are drawn apart', () => {
    const st = new LiveStage(() => ({ scene: new THREE.Scene(), grouped: null, edges: [], mesh: null, hull: null, lines: [], hide: [], clearTints: () => {}, redraw: () => {} }));
    expect(st.possible).toBe(false);
    expect(st.begin(null)).toBe(false);
  });
});
