// Display-only changes to the body the viewer draws: hidden components are left out, exploded components are moved. The kernel's
// body, the document and the measure / section / mass queries are untouched; picks keep the kernel's face and edge names.
import { movePoint, type Rigid } from '@kit/motion';
import { instanceOfName, explodeOffsets, copyTurner, isExploded, type DocLike, type ExplodeState, type V3 } from './model';
import { isSubassemblyFlexible } from './linkedComponents';

interface ViewEdge { key?: string; pts: number[][]; mid?: number[] }
export interface ShowBody {
  mesh: { positions: Float32Array; normals: Float32Array; triFace: Int32Array; faceIds: string[] };
  edges: ViewEdge[];
  box: { min: number[]; max: number[] };
  [k: string]: unknown;
}

export interface DisplayOpts { inserts: ReadonlySet<string>; hidden: ReadonlySet<string>; explode: ExplodeState; /** a motion pose: each moved component's rigid motion from its assembled placement (display only) */ pose?: ReadonlyMap<string, Rigid> | null; /** optional per-face rigid poses (e.g. plugin-declared hinge/slide joints on generated bodies) */ facePose?: ReadonlyMap<string, Rigid> | null; /** optional per-edge rigid poses matching `facePose` */ edgePose?: ReadonlyMap<string, Rigid> | null; /** the document, so a pattern's copies turn a component's drag offset with them */ doc?: DocLike | null }

/** The key of the pose entry that moves the face or edge called `name` (its component, or `comp:sub` for a flexible subassembly), or null when nothing moves it.
 *  The same choice `displayBody` makes; the viewer's matrix-only playback uses it to say which rigid motion each vertex follows. */
export function poseKeyOfName(name: string | undefined, inserts: ReadonlySet<string>, pose: ReadonlyMap<string, Rigid>, doc?: DocLike): string | null {
  const i = name ? instanceOfName(name, inserts) : null;
  if (!i || !name) return null;
  if (i.key === i.comp && (!doc || isSubassemblyFlexible(doc, i.comp))) {
    const first = name.split('|')[0].replace(/#\d+$/, '');
    const ids = [...first.matchAll(/@([A-Za-z_]\w*)\.(\d+)/g)].map((m) => m[1]);
    const compIdx = ids.lastIndexOf(i.comp);
    if (compIdx > 0) { const k = `${i.comp}:${ids[compIdx - 1]}`; if (pose.has(k)) return k; }
  }
  return pose.has(i.comp) ? i.comp : null;
}

/** Centre of each component instance's bounding box (a pattern copy is an instance of its own, keyed `F6@F12.1`), and the centre of the box around all of them. Components with no triangles are absent. */
export function componentCentres(body: ShowBody, inserts: ReadonlySet<string>): { centres: Map<string, V3>; middle: V3 } {
  const boxes = new Map<string, { min: V3; max: V3 }>();
  const { positions, triFace, faceIds } = body.mesh;
  const owner = faceIds.map((n) => instanceOfName(n, inserts)?.key ?? null);
  for (let t = 0; t < triFace.length; t++) {
    const c = owner[triFace[t]];
    if (!c) continue;
    let b = boxes.get(c);
    if (!b) boxes.set(c, b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) {
      const x = positions[t * 9 + v * 3 + a];
      if (x < b.min[a]) b.min[a] = x;
      if (x > b.max[a]) b.max[a] = x;
    }
  }
  const centres = new Map<string, V3>();
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const [id, b] of boxes) {
    centres.set(id, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]);
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], b.min[a]); hi[a] = Math.max(hi[a], b.max[a]); }
  }
  return { centres, middle: centres.size ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] : [0, 0, 0] };
}

type Inst = { comp: string; key: string } | null;
/** The component instance of each name, kept per names array and set of inserts: a playing motion study asks for the same few thousand names every frame. */
const instCache = new WeakMap<object, { sig: string; inst: Inst[] }>();
function instancesOf(names: ReadonlyArray<string | undefined>, holder: object, inserts: ReadonlySet<string>): Inst[] {
  const sig = inserts.size + ':' + [...inserts].join(',');
  const hit = instCache.get(holder);
  if (hit && hit.sig === sig && hit.inst.length === names.length) return hit.inst;
  const inst = names.map((n) => (n && inserts.size ? instanceOfName(n, inserts) : null));
  instCache.set(holder, { sig, inst });
  return inst;
}

/** The body as it is shown. Returns the same object when nothing is hidden or exploded. */
export function displayBody<B extends ShowBody>(body: B, o: DisplayOpts): B {
  const moving = isExploded(o.explode);
  const posed = !!o.pose && o.pose.size > 0;
  const facePosed = !!o.facePose && o.facePose.size > 0;
  if (!o.hidden.size && !moving && !posed && !facePosed) return body;
  if (!o.inserts.size && !facePosed) return body;
  const { centres, middle } = o.inserts.size ? componentCentres(body, o.inserts) : { centres: new Map<string, V3>(), middle: [0, 0, 0] as V3 };
  const off = moving && o.inserts.size ? explodeOffsets(centres, middle, o.explode, o.doc ? copyTurner(o.doc.features) : undefined) : new Map<string, V3>();
  const { positions, normals, triFace, faceIds } = body.mesh;
  const inst = instancesOf(faceIds, faceIds, o.inserts);
  // a pose moves the component and the copies a pattern made of it (a copy is rigidly placed from its seed, so it goes with it);
  // flexible subassemblies also resolve `${comp}:${subComp}` poses (for the component itself)
  const rigOf = (i: { comp: string; key: string } | null | undefined, name?: string): Rigid | undefined => {
    if (!posed || !i) return undefined;
    if (i.key !== i.comp) return o.pose!.get(i.comp);
    if (name && (!o.doc || isSubassemblyFlexible(o.doc, i.comp))) {
      const first = name.split('|')[0].replace(/#\d+$/, '');
      const ids = [...first.matchAll(/@([A-Za-z_]\w*)\.(\d+)/g)].map((m) => m[1]);
      const compIdx = ids.lastIndexOf(i.comp);
      if (compIdx > 0) {
        const subRig = o.pose!.get(`${i.comp}:${ids[compIdx - 1]}`);
        if (subRig) return subRig;
      }
    }
    return o.pose!.get(i.comp);
  };
  // everything that depends on the face only is worked out once per face, not once per triangle
  const nf = faceIds.length;
  const keepFace = new Uint8Array(nf), faceRig: Array<Rigid | undefined> = new Array(nf), faceOff: Array<V3 | undefined> = new Array(nf);
  for (let f = 0; f < nf; f++) {
    const c = inst[f]?.comp;
    keepFace[f] = !c || !o.hidden.has(c) ? 1 : 0;
    if (!keepFace[f]) continue;
    faceRig[f] = rigOf(inst[f], faceIds[f]) ?? (facePosed ? o.facePose!.get(faceIds[f]) : undefined);
    if (moving) faceOff[f] = off.get(inst[f]?.key ?? '');
  }
  let n = 0;
  for (let t = 0; t < triFace.length; t++) if (keepFace[triFace[t]]) n++;
  const P = new Float32Array(n * 9), N = new Float32Array(n * 9), F = new Int32Array(n);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let i = 0;
  for (let t = 0; t < triFace.length; t++) {
    const f = triFace[t];
    if (!keepFace[f]) continue;
    const rig = faceRig[f], d = faceOff[f];
    const dx = d ? d[0] : 0, dy = d ? d[1] : 0, dz = d ? d[2] : 0;
    const r = rig?.r, tr = rig?.t;
    for (let v = 0; v < 3; v++) {
      const k = t * 9 + v * 3, q = i * 9 + v * 3;
      const x = positions[k], y = positions[k + 1], z = positions[k + 2];
      let px = x, py = y, pz = z, nx = normals[k], ny = normals[k + 1], nz = normals[k + 2];
      if (r && tr) {
        px = r[0] * x + r[1] * y + r[2] * z + tr[0]; py = r[3] * x + r[4] * y + r[5] * z + tr[1]; pz = r[6] * x + r[7] * y + r[8] * z + tr[2];
        const ax = nx, ay = ny, az = nz, m = rig.n ?? r;   // a stretched part turns its normals by the inverse transpose, then they are made unit again
        nx = m[0] * ax + m[1] * ay + m[2] * az; ny = m[3] * ax + m[4] * ay + m[5] * az; nz = m[6] * ax + m[7] * ay + m[8] * az;
        if (rig.n) { const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
      }
      px += dx; py += dy; pz += dz;
      P[q] = px; P[q + 1] = py; P[q + 2] = pz; N[q] = nx; N[q + 1] = ny; N[q + 2] = nz;
      const bx = P[q], by = P[q + 1], bz = P[q + 2];   // the box of what is drawn (the single-precision values)
      if (bx < lo[0]) lo[0] = bx; if (bx > hi[0]) hi[0] = bx;
      if (by < lo[1]) lo[1] = by; if (by > hi[1]) hi[1] = by;
      if (bz < lo[2]) lo[2] = bz; if (bz > hi[2]) hi[2] = bz;
    }
    F[i] = f;
    i++;
  }
  const edgeInst = instancesOf(body.edges.map((e) => e.key), body.edges, o.inserts);
  const edges: ViewEdge[] = [];
  body.edges.forEach((e0, ei) => {
    let e = e0;
    const inst1 = edgeInst[ei];
    if (inst1 && o.hidden.has(inst1.comp)) return;
    const rig = rigOf(inst1, e.key) ?? (e.key && o.edgePose ? o.edgePose.get(e.key) : undefined);
    if (rig) e = { ...e, pts: e.pts.map((p) => movePoint(rig, p)), ...(e.mid ? { mid: movePoint(rig, e.mid) } : {}) };
    const d = inst1 ? off.get(inst1.key) : undefined;
    edges.push(d ? { ...e, pts: e.pts.map((p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]), ...(e.mid ? { mid: [e.mid[0] + d[0], e.mid[1] + d[1], e.mid[2] + d[2]] } : {}) } : e);
  });
  return { ...body, mesh: { positions: P, normals: N, triFace: F, faceIds }, edges, box: n ? { min: lo, max: hi } : body.box };
}
