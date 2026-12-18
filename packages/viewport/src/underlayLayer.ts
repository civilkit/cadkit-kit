// Multi-underlay textured plane manager for Viewport: keeps one textured quad per visible reference image
// (on sketch planes or standard 3D planes) and supports plane-ray intersection for direct viewport dragging.
import * as THREE from 'three';
import { pointInUnderlay, rayPlaneUv, underlayPlacement, type UnderlayShape } from './underlay';

interface Entry {
  mesh: THREE.Mesh;
  url: string;
  shape: UnderlayShape;
}

export class UnderlayLayer {
  private entries = new Map<string, Entry>();
  private draggableId: string | null = null;
  private drag: { id: string; startU: number; startV: number; origX: number; origY: number; curX: number; curY: number; moved: boolean } | null = null;
  constructor(private scene: THREE.Scene, private onChange: () => void) {}

  setDraggable(id: string | null): void { this.draggableId = id; }
  get dragging(): boolean { return this.drag !== null; }

  beginDrag(ray: THREE.Ray): boolean {
    if (!this.draggableId) return false;
    const h = this.hit(this.draggableId, ray);
    if (!h) return false;
    this.drag = { id: this.draggableId, startU: h.u, startV: h.v, origX: h.x, origY: h.y, curX: h.x, curY: h.y, moved: false };
    return true;
  }

  moveDrag(ray: THREE.Ray): { id: string; x: number; y: number } | null {
    const d = this.drag;
    if (!d) return null;
    const uv = this.planeUv(d.id, ray);
    if (!uv) return null;
    d.curX = d.origX + (uv[0] - d.startU);
    d.curY = d.origY + (uv[1] - d.startV);
    d.moved = true;
    return { id: d.id, x: d.curX, y: d.curY };
  }

  endDrag(): { id: string; x: number; y: number; moved: boolean } | null {
    const d = this.drag;
    this.drag = null;
    return d ? { id: d.id, x: d.curX, y: d.curY, moved: d.moved } : null;
  }

  setShapes(shapes: UnderlayShape[]): void {
    const valid = shapes.filter((s) => s.w > 0);
    const keep = new Set<string>();
    let changed = false;
    valid.forEach((s, i) => {
      const key = s.id ?? `_ul_${i}`;
      keep.add(key);
      let e = this.entries.get(key);
      if (!e || e.url !== s.url) {
        if (e) this.removeEntry(key, e);
        const tex = new THREE.TextureLoader().load(s.url, () => { this.onChange(); });
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        mesh.userData.pickable = false;
        mesh.renderOrder = -10;
        mesh.matrixAutoUpdate = false;
        this.scene.add(mesh);
        e = { mesh, url: s.url, shape: s };
        this.entries.set(key, e);
      }
      e.shape = s;
      const p = underlayPlacement(s);
      (e.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0.05, s.opacity));
      e.mesh.matrix
        .makeBasis(
          new THREE.Vector3(...p.right).multiplyScalar(p.width),
          new THREE.Vector3(...p.up).multiplyScalar(p.height),
          new THREE.Vector3(...p.normal),
        )
        .setPosition(p.centre[0], p.centre[1], p.centre[2]);
      e.mesh.matrixWorldNeedsUpdate = true;
      changed = true;
    });
    for (const [k, e] of [...this.entries]) {
      if (!keep.has(k)) { this.removeEntry(k, e); changed = true; }
    }
    if (changed) this.onChange();
  }

  /** Intersect `ray` with the plane of the underlay `id`; returns plane (u, v) if hit. */
  planeUv(id: string, ray: THREE.Ray): [number, number] | null {
    const e = this.entries.get(id);
    if (!e) return null;
    const o = [ray.origin.x, ray.origin.y, ray.origin.z];
    const d = [ray.direction.x, ray.direction.y, ray.direction.z];
    return rayPlaneUv(e.shape.frame, o, d);
  }

  /** Check whether `ray` hits inside the quad of underlay `id`; returns its current centre and hit (u, v). */
  hit(id: string, ray: THREE.Ray): { u: number; v: number; x: number; y: number } | null {
    const e = this.entries.get(id);
    if (!e) return null;
    const uv = this.planeUv(id, ray);
    if (!uv || !pointInUnderlay(e.shape, uv[0], uv[1])) return null;
    return { u: uv[0], v: uv[1], x: e.shape.x, y: e.shape.y };
  }

  dispose(): void {
    const had = this.entries.size > 0;
    for (const [k, e] of [...this.entries]) this.removeEntry(k, e);
    if (had) this.onChange();
  }

  private removeEntry(key: string, e: Entry): void {
    this.scene.remove(e.mesh);
    e.mesh.geometry.dispose();
    const mat = e.mesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
    this.entries.delete(key);
  }
}
