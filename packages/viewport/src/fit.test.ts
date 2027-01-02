import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Viewport } from './viewport';
import { NO_INSETS, type SafeInsets } from './safeArea';

// Fit frames what is drawn, not the sphere around its box: a long part must fill the free area.
type Bare = { camera: THREE.PerspectiveCamera; fit(): void; setSafeInsets(i: SafeInsets, animate?: boolean): void };
const W = 1600, H = 800, L = [300, 80, 60];
const corners = (dx: number, dy: number, dz: number, at = 0): number[] => { const o: number[] = []; for (const x of [-dx, dx]) for (const y of [-dy, dy]) for (const z of [-dz, dz]) o.push(x / 2 + at, y / 2, z / 2); return o; };
const bare = (extra: Record<string, unknown> = {}): Bare => {
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 100000);
  camera.up.set(0, 0, 1);
  camera.position.set(700, -700, 500);
  const controls = { target: new THREE.Vector3(), update: () => { camera.lookAt(controls.target); } };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners(L[0]!, L[1]!, L[2]!)), 3));
  const v = Object.create(Viewport.prototype) as Bare;
  Object.assign(v, { camera, controls, host: { clientWidth: W, clientHeight: H }, dirty: false, anim: null, edges: [], insets: { ...NO_INSETS }, shown: { x: 0, y: 0 }, tween: null,
    sketchEdit: null, poseDraw: null, meshFrame: null, mesh: { geometry }, box: { min: [-L[0]! / 2, -L[1]! / 2, -L[2]! / 2], max: [L[0]! / 2, L[1]! / 2, L[2]! / 2] }, requestRender() {}, updateClip() { camera.updateProjectionMatrix(); } }, extra);
  camera.lookAt(0, 0, 0);
  return v;
};
/** The screen rectangle (px) of the points, as fractions of the free area: -1..1 is exactly its edges. */
const framed = (v: Bare, pts: number[], i: SafeInsets = NO_INSETS) => {
  v.camera.updateMatrixWorld(true);
  const x: number[] = [], y: number[] = [];
  for (let k = 0; k < pts.length; k += 3) {
    const p = new THREE.Vector3(pts[k], pts[k + 1], pts[k + 2]).project(v.camera);
    const sx = ((p.x + 1) / 2) * W, sy = ((1 - p.y) / 2) * H, fw = W - i.left - i.right, fh = H - i.top - i.bottom;
    x.push((sx - i.left - fw / 2) / (fw / 2)); y.push((sy - i.top - fh / 2) / (fh / 2));
  }
  return { x: [Math.min(...x), Math.max(...x)] as const, y: [Math.min(...y), Math.max(...y)] as const };
};
const fill = (r: ReturnType<typeof framed>) => Math.max(-r.x[0], r.x[1], -r.y[0], r.y[1]);

describe('Viewport.fit', () => {
  it('a long part fills 90% of the view on its tight side, centred', () => {
    const v = bare();
    v.fit();
    const r = framed(v, corners(L[0]!, L[1]!, L[2]!));
    expect(fill(r)).toBeCloseTo(0.9, 3);
    expect(r.x[0]).toBeCloseTo(-r.x[1], 3);
    expect(r.y[0]).toBeCloseTo(-r.y[1], 3);
  });
  it('fills the free area beside a floating panel', () => {
    const v = bare(), ins = { left: 400, right: 0, top: 0, bottom: 150 };
    v.setSafeInsets(ins, false);
    v.fit();
    expect(fill(framed(v, corners(L[0]!, L[1]!, L[2]!), ins))).toBeCloseTo(0.9, 3);
  });
  it('a reference mesh beside the body stays in view', () => {
    const v = bare({ meshFrame: { min: [350, -40, -30], max: [450, 40, 30] } });
    v.fit();
    const all = [...corners(L[0]!, L[1]!, L[2]!), ...corners(100, 80, 60, 400)];
    expect(fill(framed(v, all))).toBeCloseTo(0.9, 3);
  });
});

describe('the Home button', () => {
  it('shows the whole model from the iso side, however close the camera was (it kept the sketch zoom and filled past the screen)', () => {
    const v = bare({ upAxis: 'Z', sketchEdit: null, radius: () => Math.hypot(...L) / 2, center: () => new THREE.Vector3() }) as Bare & { homeView(): void; stepAnim(now: number): void };
    v.camera.position.set(0, 0, 150);   // top-down and close in
    v.homeView();
    v.stepAnim(performance.now() + 10_000);
    const f = framed(v, corners(L[0]!, L[1]!, L[2]!));
    expect(Math.max(...f.x.map(Math.abs), ...f.y.map(Math.abs))).toBeLessThanOrEqual(1);
    expect(Math.max(...f.x.map(Math.abs), ...f.y.map(Math.abs))).toBeGreaterThan(0.7);   // and not a speck
    expect(Math.abs(v.camera.position.x)).toBeGreaterThan(1);   // turned off the top
  });
});
