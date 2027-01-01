// Shaders a press or a hover needs for the first time stop the page while the graphics card compiles them, which can take tenths of a second.
// This compiles them ahead, while nothing else happens. The materials have to be kept: the card's program goes with its last material.
import * as THREE from 'three';

export function compileAhead(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, materials: THREE.Material[]): void {
  // lines have no normals, which makes another program of theirs
  const geo = new THREE.BufferGeometry(), bare = new THREE.BufferGeometry();
  for (const n of ['position', 'normal']) geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(9), 3));
  bare.setAttribute('position', geo.getAttribute('position'));
  for (const m of materials) renderer.compile(m instanceof THREE.LineBasicMaterial ? new THREE.LineSegments(bare, m) : new THREE.Mesh(geo, m), camera, scene);
  geo.dispose(); bare.dispose();
  // three.js waits for a program when it is first used: have that happen now as well, once the card has had time to finish
  setTimeout(() => {
    for (const m of materials) (renderer.properties.get(m) as { currentProgram?: { getUniforms(): unknown } }).currentProgram?.getUniforms();
  }, 250);
}
