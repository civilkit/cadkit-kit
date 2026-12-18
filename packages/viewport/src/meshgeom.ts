export interface BodyMesh { positions: Float32Array; normals: Float32Array; triFace: Int32Array; faceIds: string[]; }
export interface FaceRange { name: string; start: number; count: number }
export interface Grouped { positions: Float32Array; normals: Float32Array; ranges: FaceRange[]; triOrder: Int32Array }

/** Triangles grouped by face. `rank` (face name -> number, default 0) is the major sort key: the transparent bodies get a rank each so
 *  every one of them is one contiguous range of the vertex buffer (drawn by its own mesh, back to front). */
export function groupByFace(m: BodyMesh, rank?: (face: string) => number): Grouped {
  // a counting sort by (rank, face index), stable in the triangle index: the order a comparison sort by those three keys gives, without sorting
  // 186k triangles (that sort and a subarray per triangle were ~90 ms of every rebuild of a 7500-face part)
  const nTri = m.triFace.length, tf = m.triFace;
  let nFace = m.faceIds.length;
  for (let t = 0; t < nTri; t++) if (tf[t] >= nFace) nFace = tf[t] + 1;   // a triangle whose face has no name is still drawn (as face#N)
  const rk = rank ? Array.from({ length: nFace }, (_, f) => rank(m.faceIds[f] ?? `face#${f}`)) : null;
  const faceOrder = Array.from({ length: nFace }, (_, i) => i);
  if (rk) faceOrder.sort((a, b) => rk[a] - rk[b] || a - b);
  const slot = new Int32Array(nFace);
  faceOrder.forEach((f, i) => { slot[f] = i; });
  const start = new Int32Array(nFace + 1);
  for (let t = 0; t < nTri; t++) start[slot[tf[t]] + 1]++;
  for (let i = 0; i < nFace; i++) start[i + 1] += start[i];
  const order = new Int32Array(nTri), next = start.slice(0, nFace);
  for (let t = 0; t < nTri; t++) order[next[slot[tf[t]]]++] = t;
  const positions = new Float32Array(nTri * 9);
  const normals = new Float32Array(nTri * 9);
  const sp = m.positions, sn = m.normals;
  const ranges: FaceRange[] = [];
  let last: FaceRange | undefined;
  for (let k = 0; k < nTri; k++) {
    const t = order[k], a = t * 9, b = k * 9;
    for (let j = 0; j < 9; j++) { positions[b + j] = sp[a + j]; normals[b + j] = sn[a + j]; }
    const f = tf[t], name = m.faceIds[f];
    if (last && last.name === name) last.count += 3;
    else { last = { name: name ?? `face#${f}`, start: k * 3, count: 3 }; ranges.push(last); }
  }
  return { positions, normals, ranges, triOrder: order };
}

/** The edges the visible lines draw: all of them, or (Tangent edges off) without those whose faces meet without a crease (`gentle`: within 10 degrees, `smooth` implies it). */
export function visibleEdges<E extends { smooth?: boolean; gentle?: boolean }>(edges: E[], tangentOn: boolean): E[] {
  return tangentOn ? edges : edges.filter((e) => !e.smooth && !e.gentle);
}

export function edgeSegments(edges: Array<{ pts: number[][] }>): Float32Array {
  let n = 0;
  for (const e of edges) if (e.pts.length > 1) n += (e.pts.length - 1) * 6;
  const out = new Float32Array(n);
  let k = 0;
  for (const e of edges) for (let i = 0; i + 1 < e.pts.length; i++) {
    const a = e.pts[i], b = e.pts[i + 1];
    out[k++] = a[0]; out[k++] = a[1]; out[k++] = a[2]; out[k++] = b[0]; out[k++] = b[1]; out[k++] = b[2];
  }
  return out;
}

export function faceOfVertexIndex(g: Grouped, vertexIndex: number): string | null {
  for (const r of g.ranges) if (vertexIndex >= r.start && vertexIndex < r.start + r.count) return r.name;
  return null;
}

/** The triangles of the named faces (positions and normals, three numbers per vertex). */
export function facesGeometry(g: Grouped, names: Iterable<string>): { positions: number[]; normals: number[] } {
  const want = new Set(names);
  const positions: number[] = [], normals: number[] = [];
  for (const r of g.ranges) {
    if (!want.has(r.name)) continue;
    for (let i = r.start * 3; i < (r.start + r.count) * 3; i++) { positions.push(g.positions[i]); normals.push(g.normals[i]); }
  }
  return { positions, normals };
}

/** The box around the named faces and edges (null when none of the names is on the body). */
export function namesBox(g: Grouped | null, edges: Array<{ key?: string; pts: number[][] }>, names: string[]): { min: number[]; max: number[] } | null {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number, z: number) => { const v = [x, y, z]; for (let k = 0; k < 3; k++) { if (v[k] < min[k]) min[k] = v[k]; if (v[k] > max[k]) max[k] = v[k]; } };
  const want = new Set(names);
  if (g) for (const r of g.ranges) if (want.has(r.name)) for (let i = r.start; i < r.start + r.count; i++) add(g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]);
  edges.forEach((e, i) => { if (want.has(e.key ?? `edge#${i}`)) for (const p of e.pts) add(p[0], p[1], p[2]); });
  return min[0] === Infinity ? null : { min, max };
}

/** Feature id that owns a face or edge name: `F5.S.e1` -> `F5`, `F5.C1|F5.C2#0` -> `F5`; null for anything else. */
export function nameOwner(name: string): string | null {
  const m = /^(F\d+)(?:[.:|#]|$)/.exec(name);
  return m ? m[1] : null;
}

/** The mesh and edges without the faces and edges that features in `ids` made (the viewer-only hide of a tree row;
 *  nothing is rebuilt, the kernel body is untouched). Edges without a key and faces of other features stay. */
export function withoutOwned<E extends { key?: string }>(mesh: BodyMesh, edges: E[], ids: ReadonlySet<string>, owner: (name: string) => string | null = nameOwner): { mesh: BodyMesh; edges: E[] } {
  const match = (n: string): boolean => ids.has(owner(n) ?? '') || ids.has(nameOwner(n) ?? '');
  const hideFace = mesh.faceIds.map(match);
  const keptEdges = edges.filter((e) => !(e.key && match(e.key)));
  if (!hideFace.some(Boolean)) return { mesh, edges: keptEdges };
  const keep: number[] = [];
  for (let t = 0; t < mesh.triFace.length; t++) if (!hideFace[mesh.triFace[t]]) keep.push(t);
  const positions = new Float32Array(keep.length * 9), normals = new Float32Array(keep.length * 9), triFace = new Int32Array(keep.length);
  keep.forEach((t, k) => {
    positions.set(mesh.positions.subarray(t * 9, t * 9 + 9), k * 9);
    normals.set(mesh.normals.subarray(t * 9, t * 9 + 9), k * 9);
    triFace[k] = mesh.triFace[t];
  });
  return { mesh: { positions, normals, triFace, faceIds: mesh.faceIds }, edges: keptEdges };
}

/** The box around a position array (x, y, z triples), or null when it is empty. */
export function positionsBox(p: ArrayLike<number>): { min: [number, number, number]; max: [number, number, number] } | null {
  if (p.length < 3) return null;
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < p.length; i += 3) for (let a = 0; a < 3; a++) { const v = p[i + a]; if (v < min[a]) min[a] = v; if (v > max[a]) max[a] = v; }
  return min.every(Number.isFinite) ? { min, max } : null;
}
