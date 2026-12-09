// Measurement leaders drawn in the 3D view: a line between two points with a dot at each end and the value in a label
// (the same label sprites as the overall-size dimensions).
import * as THREE from 'three';
import { label } from './dimensions';

/** A leader from a to b, or (with `path`) a polyline such as an angle's arc, with its value in a label at the middle. */
export interface MeasureMark { a: number[]; b: number[]; text: string; path?: number[][] }

export function buildMeasureMarks(marks: MeasureMark[], diag: number, color = 0xd1242f): THREE.Group | null {
  if (!marks.length) return null;
  const group = new THREE.Group();
  group.userData.pickable = false;
  const lineMat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
  const dotGeo = new THREE.SphereGeometry(Math.max(diag, 1) * 0.008, 10, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color, depthTest: false });
  for (const m of marks) {
    if (m.path && m.path.length > 1) {   // an arc: no end dots, the label at its middle
      const pts = m.path.map((q) => new THREE.Vector3(...(q as [number, number, number])));
      const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
      arc.renderOrder = 13; arc.userData.pickable = false;
      group.add(arc);
      const s = label(m.text);
      s.position.copy(pts[Math.floor(pts.length / 2)]);
      group.add(s);
      continue;
    }
    const a = new THREE.Vector3(...(m.a as [number, number, number])), b = new THREE.Vector3(...(m.b as [number, number, number]));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), lineMat);
    line.renderOrder = 13; line.userData.pickable = false;
    group.add(line);
    for (const p of [a, b]) {
      const d = new THREE.Mesh(dotGeo, dotMat);
      d.position.copy(p); d.renderOrder = 13; d.userData.pickable = false;
      group.add(d);
    }
    const s = label(m.text);
    s.position.copy(a).add(b).multiplyScalar(0.5);
    group.add(s);
  }
  return group;
}

/** Free everything a group of marks holds on the GPU: geometries, materials and the textures (the label sprites' canvases) they carry. Safe on shared geometry or materials. */
export function disposeMarks(root: THREE.Object3D): void {
  const done = new Set<{ dispose(): void }>();
  const free = (x: { dispose(): void } | null | undefined): void => { if (x && !done.has(x)) { done.add(x); x.dispose(); } };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(o as THREE.Sprite).isSprite) free(m.geometry);   // every sprite shares one module-level quad: not ours to free
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) { if (!mat) continue; free((mat as THREE.MeshBasicMaterial).map); free(mat); }
  });
}
