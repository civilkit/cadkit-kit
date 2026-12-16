// Reference meshes (an imported STL) in the viewport: one indexed THREE mesh each, shaded, optionally translucent and with its triangle
// edges, placed by a 4 x 4 matrix. The vertex and index arrays are shared with the caller (no copy); normals are computed once per
// geometry. Never picked by the body picker: the app asks the mesh's own BVH.
import * as THREE from 'three';

export interface MeshView {
  id: string;
  /** changes when the vertex or index arrays do: the geometry is rebuilt then, and only then */
  key: string;
  vertices: Float32Array;
  indices: Uint32Array;
  /** column-major local -> world */
  matrix: number[];
  /** `#rrggbb` */
  color: string;
  /** 0 to 1 */
  opacity: number;
  wire: boolean;
  selected?: boolean;
  /** one entry per run of triangles of the same material (a SketchUp or GLB import): triangles `start` .. `start + count`, drawn in `color` at `opacity` (times the mesh's), with the material's finish and base colour texture when the file stated them. Absent: the whole mesh in `color`. Fixed for a `key`. */
  groups?: ReadonlyArray<{ start: number; count: number; color: string; opacity: number; metallic?: number; roughness?: number; clearcoat?: number; tex?: { mime: string; image: string } }>;
  /** per corner UV pairs (6 per triangle, triangle order) for a base colour texture; with uvs the triangles are drawn unshared */
  uvs?: Float32Array;
  /** world box, for framing */
  box?: { min: number[]; max: number[] };
}

interface Item { key: string; geo: THREE.BufferGeometry; solid: THREE.Mesh; wire: THREE.Mesh; group: THREE.Group; mats: THREE.MeshPhysicalMaterial[]; texs: THREE.Texture[]; dead?: boolean }

export class MeshLayer {
  readonly group = new THREE.Group();
  private items = new Map<string, Item>();
  /** Called when a texture image has finished loading and been put on its material: the picture is out of date until it is drawn again. */
  onTexture: (() => void) | null = null;

  constructor() { this.group.name = 'reference-meshes'; }

  /** Show exactly these meshes. Returns whether anything changed on screen. */
  set(list: readonly MeshView[]): boolean {
    let changed = false;
    const keep = new Set(list.map((m) => m.id));
    for (const [id, it] of this.items) if (!keep.has(id)) { this.drop(it); this.items.delete(id); changed = true; }
    for (const m of list) {
      let it = this.items.get(m.id);
      if (it && it.key !== m.key) { this.drop(it); this.items.delete(m.id); it = undefined; }
      if (!it) { it = this.make(m); this.items.set(m.id, it); }
      changed = true;
      it.group.matrix.fromArray(m.matrix);
      it.group.matrixWorldNeedsUpdate = true;
      it.mats.forEach((solid, k) => {
        const g = m.groups?.[k];
        const op = (g ? g.opacity : 1) * m.opacity;
        solid.color.set(g ? g.color : m.color);
        solid.opacity = op;
        solid.transparent = op < 1;
        solid.depthWrite = op >= 1;
        solid.roughness = g?.roughness ?? 0.75;
        solid.metalness = g?.metallic ?? 0;
        solid.clearcoat = g?.clearcoat ?? 0;
        solid.emissive.set(m.selected ? '#223a5e' : '#000000');
        solid.needsUpdate = true;
      });
      it.wire.visible = m.wire;
      (it.wire.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.25 + 0.5 * m.opacity);
    }
    return changed;
  }

  private make(m: MeshView): Item {
    const geo = new THREE.BufferGeometry();
    // with per-corner UVs (a textured GLB) the triangles are unshared so each corner carries its own UV
    const fullUv = !!m.uvs && m.uvs.length === m.indices.length * 2;
    if (fullUv) {
      const n = m.indices.length;
      const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const v = m.indices[i] * 3;
        pos[i * 3] = m.vertices[v]; pos[i * 3 + 1] = m.vertices[v + 1]; pos[i * 3 + 2] = m.vertices[v + 2];
        uv[i * 2] = m.uvs![i * 2]; uv[i * 2 + 1] = m.uvs![i * 2 + 1];
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1));
    } else {
      geo.setAttribute('position', new THREE.BufferAttribute(m.vertices, 3));
      geo.setIndex(new THREE.BufferAttribute(m.indices, 1));
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const item: Item = { key: m.key, geo, solid: null as unknown as THREE.Mesh, wire: null as unknown as THREE.Mesh, group: new THREE.Group(), mats: [], texs: [] };
    const mk = (color: string, finish?: { metallic?: number; roughness?: number; clearcoat?: number; tex?: { mime: string; image: string } }) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color, roughness: finish?.roughness ?? 0.75, metalness: finish?.metallic ?? 0, clearcoat: finish?.clearcoat ?? 0,
        side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      });
      const tx = finish?.tex;
      if (tx && typeof Image !== 'undefined') {
        const img = new Image();
        img.onload = () => {
          if (item.dead) return;
          const tex = new THREE.Texture(img);
          tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.needsUpdate = true;
          mat.map = tex; mat.needsUpdate = true; item.texs.push(tex);
          this.onTexture?.();
        };
        img.src = `data:${tx.mime};base64,${tx.image}`;
      }
      return mat;
    };
    // a material per run of triangles: three.js draws each geometry group with its own material (and sorts the translucent ones apart)
    const mats = m.groups?.length ? m.groups.map((g) => mk(g.color, g)) : [mk(m.color)];
    if (m.groups?.length) m.groups.forEach((g, k) => geo.addGroup(g.start * 3, g.count * 3, k));
    const solid = new THREE.Mesh(geo, m.groups?.length ? mats : mats[0]);
    const wm = new THREE.MeshBasicMaterial({ color: '#2b2b2b', wireframe: true, transparent: true, opacity: 0.6 });
    const wire = new THREE.Mesh(geo, wm);
    wire.visible = false;
    for (const o of [solid, wire]) { o.raycast = () => { /* picked through the BVH, not by three.js */ }; }   // frustum culling stays on: a mesh out of view is left out of the draw (its sphere is computed above)
    item.group.matrixAutoUpdate = false;
    item.group.add(solid, wire);
    this.group.add(item.group);
    item.solid = solid; item.wire = wire; item.mats = mats;
    return item;
  }

  private drop(it: Item): void {
    it.dead = true;
    this.group.remove(it.group);
    it.geo.dispose();
    for (const m of it.mats) m.dispose();
    for (const t of it.texs) t.dispose();
    it.texs.length = 0;
    (it.wire.material as THREE.Material).dispose();
  }

  dispose(): void { for (const it of this.items.values()) this.drop(it); this.items.clear(); }
}
