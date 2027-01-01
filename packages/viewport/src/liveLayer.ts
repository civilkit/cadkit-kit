// The body while a face is being pulled: the drawn mesh and its edge lines get buffers with room to spare once, when the pull starts, and
// every frame then copies only the faces and edges that changed into them. No geometry, material or picking tree is made per frame.
import * as THREE from 'three';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { edgeSegments, facesGeometry, type Grouped } from './meshgeom';
import { SlotBuffer, type SlotInit } from './slotBuffer';

/** What changed since the frame before: whole faces (three corners per triangle) and whole edges (six numbers per segment). */
export interface LiveChange {
  faces: Array<{ name: string; positions: Float32Array; normals: Float32Array }>;
  edges: Array<{ name: string; segments: Float32Array }>;
  /** Faces and edges that no longer exist. */
  gone?: { faces?: string[]; edges?: string[] };
  /** Everything is listed: whatever is not, no longer exists. */
  full?: boolean;
}

const BIG = new THREE.Sphere(new THREE.Vector3(), Infinity);

/** Squared distance from p to the triangle at t[i..i+8]. */
function toTriangle(p: ArrayLike<number>, k: number, t: Float32Array, i: number): number {
  const ax = t[i], ay = t[i + 1], az = t[i + 2], bx = t[i + 3] - ax, by = t[i + 4] - ay, bz = t[i + 5] - az, cx = t[i + 6] - ax, cy = t[i + 7] - ay, cz = t[i + 8] - az, px = p[k] - ax, py = p[k + 1] - ay, pz = p[k + 2] - az;
  const bb = bx * bx + by * by + bz * bz, cc = cx * cx + cy * cy + cz * cz, bc = bx * cx + by * cy + bz * cz, pb = px * bx + py * by + pz * bz, pc = px * cx + py * cy + pz * cz, det = bb * cc - bc * bc;
  const at = (u: number, v: number) => (px - u * bx - v * cx) ** 2 + (py - u * by - v * cy) ** 2 + (pz - u * bz - v * cz) ** 2;
  if (det > 1e-18) { const u = (pb * cc - pc * bc) / det, v = (pc * bb - pb * bc) / det; if (u >= 0 && v >= 0 && u + v <= 1) return at(u, v); }
  const clip = (x: number) => Math.min(1, Math.max(0, x || 0)), w = clip((pc - pb + bb - bc) / (bb + cc - 2 * bc));
  return Math.min(at(clip(pb / bb), 0), at(0, clip(pc / cc)), at(1 - w, w));
}

/** Runs steps to the end, giving the page its turn every few milliseconds. */
async function inPieces<T>(steps: Generator<void, T>, ms = 6): Promise<T> {
  for (;;) {
    for (const t = performance.now(); performance.now() - t < ms;) { const r = steps.next(); if (r.done) return r.value; }
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** How far the points of each set lie from the triangles (`size` 9) or segments (`size` 6) of the other: the shapes are compared, not how they are cut up. */
export function apart(a: Float32Array, b: Float32Array, size: 6 | 9 = 9): number { const s = apartSteps(a, b, size); for (;;) { const r = s.next(); if (r.done) return r.value; } }
function* apartSteps(a: Float32Array, b: Float32Array, size: 6 | 9 = 9): Generator<void, number> {
  function* far(p: Float32Array, of: Float32Array): Generator<void, number> {
    let t = of;
    if (size === 6) { t = new Float32Array((of.length / 6) * 9); for (let i = 0, j = 0; i < of.length; i += 6, j += 9) { t.set(of.subarray(i, i + 6), j); t.set(of.subarray(i + 3, i + 6), j + 6); } }
    // each corner once (triangles share them), and none that the other one has too: what is left is what a curve cut up differently leaves
    const key = (a: Float32Array, k: number): string => `${Math.round(a[k] * 1e4)},${Math.round(a[k + 1] * 1e4)},${Math.round(a[k + 2] * 1e4)}`, seen = new Set<string>();
    for (let k = 0; k < of.length; k += 3) seen.add(key(of, k));
    let worst = 0, last = 0;
    let work = of.length;
    for (let k = 0; k < p.length; k += 3) {
      if ((work += 30) > 20000) { work = 0; yield; }
      const id = key(p, k);
      if (seen.has(id)) continue;
      seen.add(id);
      work += t.length / 2;
      let best = t.length ? toTriangle(p, k, t, last) : Infinity;                       // the next point is usually near the triangle the last one was near
      for (let i = 0; i < t.length && best > worst; i += 9) { const d = toTriangle(p, k, t, i); if (d < best) { best = d; last = i; } }
      if (best > worst) worst = best;
    }
    return Math.sqrt(worst);
  }
  return Math.max(yield* far(a, b), yield* far(b, a));
}

/** The edges by the two faces they lie between, all pieces of one curve together. The kernel ends a name with its place in the list (`#44`), which can differ
 *  between two builds of the same part, and where a curve is cut in two between the same two faces says nothing about the shape: a live frame may have that
 *  corner millimetres further along the curve. So nothing is measured from it. */
function curves(m: Iterable<readonly [string, Float32Array]>): Map<string, Float32Array> {
  const out = new Map<string, Float32Array>();
  for (const [name, x] of m) {
    if (!x.length) continue;
    const n = name.replace(/#\d+$/, ''), old = out.get(n), all = old ? new Float32Array(old.length + x.length) : x;
    if (old) { all.set(old); all.set(x, old.length); }
    out.set(n, all);
  }
  return out;
}

/** Attributes that say something about a face as a whole (its tint, whether it is a sheet): the same value on every corner. */
interface PerFace { name: string; size: number; of: Map<string, number[]>; any: number[] }

export class LiveBody {
  readonly geometry = new THREE.BufferGeometry();
  readonly lines = new LineSegmentsGeometry();
  readonly mesh: SlotBuffer;
  readonly edges: SlotBuffer;
  private perFace: PerFace[] = [];
  private inter: THREE.InstancedInterleavedBuffer | null = null;
  private seenGrown = [0, 0];

  constructor(g: Grouped, edges: Array<{ key?: string; pts: number[][] }>, base: THREE.BufferGeometry) {
    this.mesh = new SlotBuffer([3, 3], [g.positions, g.normals], g.ranges, 3);
    for (const [name, at] of Object.entries(base.attributes)) {
      if (name === 'position' || name === 'normal') continue;
      const a = at as THREE.BufferAttribute, of = new Map<string, number[]>();
      const read = (i: number) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k] as number);
      for (const r of g.ranges) if (r.count) of.set(r.name, read(r.start));
      this.perFace.push({ name, size: a.itemSize, of, any: a.count ? read(0) : [] });
    }
    let at = 0;
    const init: SlotInit[] = [], segs: Float32Array[] = [];
    edges.forEach((e, i) => { const s = edgeSegments([e]); init.push({ name: e.key ?? `edge#${i}`, start: at, count: s.length / 6 }); segs.push(s); at += s.length / 6; });
    const all = new Float32Array(at * 6);
    let k = 0;
    for (const s of segs) { all.set(s, k); k += s.length; }
    this.edges = new SlotBuffer([6], [all], init);
    this.bindMesh();
    this.bindEdges();
    // the part moves out of the box it had when the pull began: never culled
    this.geometry.boundingSphere = BIG.clone();
    this.lines.boundingSphere = BIG.clone();
  }

  private bindMesh(): void {
    const put = (name: string, arr: Float32Array, size: number) => { const a = new THREE.BufferAttribute(arr, size); a.setUsage(THREE.DynamicDrawUsage); this.geometry.setAttribute(name, a); };
    put('position', this.mesh.arrays[0], 3);
    put('normal', this.mesh.arrays[1], 3);
    for (const p of this.perFace) {
      const arr = new Float32Array(this.mesh.capacity * p.size);
      put(p.name, arr, p.size);
      for (const [name, s] of this.mesh.slots) this.paint(p, arr, name, s.start, s.cap);
    }
    this.geometry.setDrawRange(0, this.mesh.used);
  }

  private paint(p: PerFace, arr: Float32Array, name: string, start: number, count: number): void {
    const v = p.of.get(name.split('\u0000')[0]) ?? p.any;
    for (let i = start; i < start + count; i++) for (let k = 0; k < p.size; k++) arr[i * p.size + k] = v[k];
  }

  private bindEdges(): void {
    this.inter = new THREE.InstancedInterleavedBuffer(this.edges.arrays[0], 6, 1);
    this.inter.setUsage(THREE.DynamicDrawUsage);
    this.lines.setAttribute('instanceStart', new THREE.InterleavedBufferAttribute(this.inter, 3, 0));
    // three.js remembers how many instances the first buffers held and draws no more than that, also after they were replaced by larger ones
    delete (this.lines as { _maxInstanceCount?: number })._maxInstanceCount;
    this.lines.setAttribute('instanceEnd', new THREE.InterleavedBufferAttribute(this.inter, 3, 3));
    this.lines.instanceCount = this.edges.used;
  }

  /** Copy one frame's changes in. Returns the bytes handed to the card. */
  apply(c: LiveChange): number {
    let bytes = 0;
    const before = new Map<string, number>();
    for (const f of c.faces) { before.set(f.name, this.mesh.slots.get(f.name)?.start ?? -1); this.mesh.write(f.name, [f.positions, f.normals]); }
    for (const n of c.gone?.faces ?? []) this.mesh.drop(n);
    for (const e of c.edges) this.edges.write(e.name, [e.segments]);
    for (const n of c.gone?.edges ?? []) this.edges.drop(n);
    if (c.full) { this.mesh.keepOnly(new Set(c.faces.map((f) => f.name))); this.edges.keepOnly(new Set(c.edges.map((e) => e.name))); }
    if (this.mesh.grown !== this.seenGrown[0]) { this.seenGrown[0] = this.mesh.grown; this.bindMesh(); bytes += this.mesh.capacity * 24; } else {
      const d = this.mesh.takeDirty();
      if (d.length) for (const [name, size] of [['position', 3], ['normal', 3]] as const) {
        const a = this.geometry.getAttribute(name) as THREE.BufferAttribute;
        for (const r of d) { a.addUpdateRange(r.start * size, r.count * size); bytes += r.count * size * 4; }
        a.needsUpdate = true;
      }
      // a face that moved to a new place in the buffer takes its tint along
      for (const p of this.perFace) for (const [name, at] of before) {
        const s = this.mesh.slots.get(name)!;
        if (s.start === at) continue;
        const a = this.geometry.getAttribute(p.name) as THREE.BufferAttribute;
        this.paint(p, a.array as Float32Array, name, s.start, s.cap);
        a.addUpdateRange(s.start * p.size, s.cap * p.size);
        a.needsUpdate = true;
      }
      this.geometry.setDrawRange(0, this.mesh.used);
    }
    if (this.edges.grown !== this.seenGrown[1]) { this.seenGrown[1] = this.edges.grown; this.bindEdges(); bytes += this.edges.capacity * 24; } else {
      const d = this.edges.takeDirty();
      if (d.length && this.inter) { for (const r of d) { this.inter.addUpdateRange(r.start * 6, r.count * 6); bytes += r.count * 24; } this.inter.needsUpdate = true; }
      this.lines.instanceCount = this.edges.used;
    }
    return bytes;
  }

  /** The largest distance between the faces and edges drawn and the same ones in a full build of the same part, both ways. Null when a face or edge is missing in either.
   *  Two builds may cut a curve at other places, so a few hundredths (the drawing tolerance) are not a difference of shape. */
  distanceTo(b: { faces: Map<string, { positions: Float32Array }>; edges: Map<string, Float32Array> }): Promise<number | null> {
    // the picture as it is now: the check goes on while the next one is drawn
    const live = (buf: SlotBuffer, stride: number) => new Map([...buf.slots].filter(([, s]) => s.count > 0).map(([n, s]) => [n, buf.arrays[0].slice(s.start * stride, (s.start + s.count) * stride)] as const));
    const f = live(this.mesh, 3), e = curves(live(this.edges, 6)), edges = curves(b.edges);
    return inPieces((function* (): Generator<void, number | null> {
      if (f.size !== b.faces.size || e.size !== edges.size) return null;
      let worst = 0;
      for (const [n, x] of b.faces) { const y = f.get(n); if (!y) return null; worst = Math.max(worst, yield* apartSteps(x.positions, y)); yield; }
      for (const [n, x] of edges) { const y = e.get(n); if (!y) return null; worst = Math.max(worst, yield* apartSteps(x, y, 6)); yield; }
      return worst;
    })());
  }

  /** A mesh over one face of the same buffers (no copy): the tint on the face being pulled. */
  faceRange(name: string): { start: number; count: number } | null { const s = this.mesh.slots.get(name); return s && s.count ? { start: s.start, count: s.count } : null; }

  dispose(): void { this.geometry.dispose(); this.lines.dispose(); }
}

/** What the live body needs from the viewport: the objects now drawn, and a few of its habits. `grouped` is null when the body cannot be pulled live (bodies drawn apart: glass, textures, a posed study). */
export interface StageParts {
  scene: THREE.Scene;
  grouped: Grouped | null;
  edges: Array<{ key?: string; pts: number[][] }>;
  mesh: THREE.Mesh | null;
  hull: THREE.Mesh | null;
  lines: Array<THREE.Mesh | null>;
  /** Things that belong to the body as it was: hidden while it moves. */
  hide: Array<THREE.Object3D | null>;
  clearTints(): void;
  redraw(): void;
  /** Draw now what redraw() asked for, instead of at the next refresh. */
  now?(): void;
  /** Compile these, and the handles', before they are needed. */
  compile?(m: THREE.Material[]): void;
}

/** How light a picture that is not proven is drawn. */
const UNSURE = 0.45;

/** Puts a LiveBody on screen in place of the drawn body and takes it off again. */
export class LiveStage {
  private on: { body: LiveBody; swaps: Array<{ o: THREE.Mesh; geo: THREE.BufferGeometry }>; tint: THREE.Mesh | null; hid: THREE.Object3D[]; sure: boolean; before: Array<{ m: THREE.Material; opacity: number; transparent: boolean; depthWrite: boolean }>; hull: THREE.Mesh | null } | null = null;
  /** Kept from pull to pull: throwing it away would make the card compile it again at every press, which can take over 100 ms. */
  private readonly blue = new THREE.MeshStandardMaterial({ color: 0x0b74dc, emissive: 0x0b74dc, emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  /** Drawn like the light on a face under the pointer (viewport.setHover), only to keep its program. */
  private readonly hover = new THREE.MeshStandardMaterial({ emissive: 0x7fc1ff, transparent: true, opacity: 0.55, polygonOffset: true, side: THREE.DoubleSide, depthWrite: false });
  /** The faces that move along with the one under the pointer, softly lit. */
  private readonly soft = new THREE.MeshStandardMaterial({ color: 0x0b74dc, emissive: 0x0b74dc, emissiveIntensity: 0.25, transparent: true, opacity: 0.32, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide, depthWrite: false });
  /** Like the sizes of a picked part and the ground grid, which is made anew as the view changes: only to keep their programs. */
  private readonly plainLines = [new THREE.LineBasicMaterial({ transparent: true, depthTest: false }), new THREE.LineBasicMaterial({ transparent: true, vertexColors: true })];
  private lit: { names: string; mesh: THREE.Mesh } | null = null;
  private plate: THREE.Mesh | null = null;
  private warmed = false;
  constructor(private readonly parts: () => StageParts) {}

  /** Before the first pull, while nothing else happens: what a press draws for the first time. */
  warm(): void {
    if (this.warmed || this.on) return;
    this.warmed = true;
    this.parts().compile?.([this.blue, this.hover, this.soft, ...this.plainLines]);
  }

  /** Light these faces of the resting part softly (an empty list puts the light out). */
  glow(faces: string[]): void {
    const p = this.parts(), names = faces.join('\n');
    if ((this.lit?.names ?? '') === names) return;
    if (this.lit) { p.scene.remove(this.lit.mesh); this.lit.mesh.geometry.dispose(); this.lit = null; }
    const g = names && p.grouped ? facesGeometry(p.grouped, faces) : null;
    if (g?.positions.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.normals, 3));
      const mesh = new THREE.Mesh(geo, this.soft);
      mesh.raycast = () => { /* drawn only */ };
      p.scene.add(mesh);
      this.lit = { names, mesh };
    }
    p.redraw();
  }

  get active(): boolean { return this.on !== null; }
  /** The drawn body can follow a pull (not when bodies are drawn apart: clear or textured ones, a posed study). */
  get possible(): boolean { const p = this.parts(); return !!p.mesh && !!p.grouped; }

  /** Get the drawn body ready to follow a pull; `face` stays tinted. False when it cannot. */
  begin(face: string | null): boolean {
    this.end();
    const p = this.parts();
    if (!p.mesh || !p.grouped) return false;
    const body = new LiveBody(p.grouped, p.edges, p.mesh.geometry), swaps: Array<{ o: THREE.Mesh; geo: THREE.BufferGeometry }> = [];
    p.clearTints();
    for (const o of [p.mesh, p.hull]) if (o) { swaps.push({ o, geo: o.geometry }); o.geometry = body.geometry; }
    for (const o of p.lines) if (o) { swaps.push({ o, geo: o.geometry }); o.geometry = body.lines; }
    const hid = p.hide.filter((o): o is THREE.Object3D => !!o?.visible);
    for (const o of hid) o.visible = false;
    let tint: THREE.Mesh | null = null;
    if (face) {
      const geo = new THREE.BufferGeometry();
      geo.boundingSphere = BIG.clone();
      tint = new THREE.Mesh(geo, this.blue);
      tint.name = face;
      tint.raycast = () => { /* drawn only */ };
      p.scene.add(tint);
    }
    this.on = { body, swaps, tint, hid, sure: true, before: [], hull: null };
    this.followTint();
    p.redraw();
    return true;
  }

  /** The tint shares the buffers of the body and draws only the pulled face's run of them. */
  private followTint(): void {
    const l = this.on;
    if (!l?.tint) return;
    const g = l.tint.geometry, r = l.body.faceRange(l.tint.name);
    for (const n of ['position', 'normal'] as const) if (g.getAttribute(n) !== l.body.geometry.getAttribute(n)) g.setAttribute(n, l.body.geometry.getAttribute(n));
    l.tint.visible = !!r;
    if (r) g.setDrawRange(r.start, r.count);
  }

  /** Where the hand has the pulled face while the part on screen is not there yet: the face alone, see-through, this far from where it is drawn. null: the part is there. */
  ghost(by: [number, number, number] | null): void {
    const l = this.on, p = this.parts();
    if (!by || !l?.tint) { if (this.plate?.visible) { this.plate.visible = false; p.redraw(); } return; }
    if (!this.plate) { this.plate = new THREE.Mesh(l.tint.geometry, this.soft); this.plate.raycast = () => { /* drawn only */ }; this.plate.frustumCulled = false; }
    if (this.plate.parent !== p.scene) p.scene.add(this.plate);
    this.plate.geometry = l.tint.geometry;
    this.plate.position.set(...by);
    this.plate.visible = true;
    p.redraw();
  }

  /** One frame: the faces and edges that changed. `sure` false draws the part lighter (a picture that is not proven). Returns the bytes copied to the card. */
  apply(change: LiveChange, sure = true): number {
    const l = this.on;
    if (!l) return 0;
    const p = this.parts(), bytes = l.body.apply(change);
    this.followTint();
    if (sure !== l.sure) { l.sure = sure; this.lighten(!sure); }
    p.redraw();
    return bytes;
  }

  /** Hand the picture to the graphics card now, in the refresh that asked for it. */
  draw(): void { if (this.on) this.parts().now?.(); }

  /** Draw the part lighter, or as usual again. Only the materials' opacity: going through the display settings would repaint every corner. */
  private lighten(on: boolean): void {
    const l = this.on;
    if (!l) return;
    const p = this.parts();
    if (on) {
      l.before = [p.mesh, ...p.lines].filter((o): o is THREE.Mesh => !!o).map((o) => { const m = o.material as THREE.Material; return { m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite }; });
      for (const x of l.before) { x.m.transparent = true; x.m.opacity = x.opacity * UNSURE; x.m.needsUpdate = true; }
      if (p.hull?.visible) { l.hull = p.hull; p.hull.visible = false; }
    } else {
      for (const x of l.before) { x.m.transparent = x.transparent; x.m.opacity = x.opacity; x.m.depthWrite = x.depthWrite; x.m.needsUpdate = true; }
      l.before = [];
      if (l.hull) { l.hull.visible = true; l.hull = null; }
    }
  }

  /** How far the picture on screen is from a full build of the same part, in mm (LiveBody.distanceTo). */
  distanceTo(b: Parameters<LiveBody['distanceTo']>[0]): Promise<number | null> { return this.on ? this.on.body.distanceTo(b) : Promise.resolve(null); }

  /** The body as it was comes back (after a commit, setBody then shows the new one). */
  end(): void {
    const l = this.on;
    if (!l) return;
    if (!l.sure) this.lighten(false);
    this.ghost(null);
    this.on = null;
    const p = this.parts();
    for (const s of l.swaps) s.o.geometry = s.geo;
    if (l.tint) { p.scene.remove(l.tint); l.tint.geometry.dispose(); }
    for (const o of l.hid) o.visible = true;
    l.body.dispose();
    p.redraw();
  }
}
