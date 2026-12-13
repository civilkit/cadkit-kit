// The trail of a point (Motion tab): a thin polyline with a dot at its start and an arrowless end dot, drawn over the model.
import * as THREE from 'three';

export function buildTrail(path: ReadonlyArray<number[]>, color: number, diag: number): THREE.Group | null {
  if (path.length < 2) return null;
  const group = new THREE.Group();
  group.userData.pickable = false;
  const mat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
  group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), mat));
  const dotGeo = new THREE.SphereGeometry(Math.max(diag, 1) * 0.006, 10, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color, depthTest: false });
  for (const p of [path[0], path[path.length - 1]]) { const m = new THREE.Mesh(dotGeo, dotMat); m.position.set(p[0], p[1], p[2]); group.add(m); }
  group.renderOrder = 998;
  return group;
}
