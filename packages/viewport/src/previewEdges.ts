// Lines drawn with a preview mesh (the element edges of an analysis): a child of it, so they go when it goes.
import * as THREE from 'three';

export function withEdges<T extends THREE.Mesh>(mesh: T, edges?: ArrayLike<number>): T {
  if (!edges?.length) return mesh;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(edges), 3));
  const m = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.55 });
  const lines = new THREE.LineSegments(g, m);
  lines.frustumCulled = false;
  mesh.geometry.addEventListener('dispose', () => { g.dispose(); m.dispose(); });
  mesh.add(lines);
  return mesh;
}
