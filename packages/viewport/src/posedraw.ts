// Drawing a motion pose with matrices only. A moving study asks for a new pose every frame; building the whole mesh again for each (merge, group, new
// buffers) costs far more than the GPU needs. Here every vertex and every edge segment carries the index of the component it belongs to, a small float
// texture holds one rigid motion per component, and the vertex shaders apply it: a new pose is a few kilobytes written into the texture, nothing is rebuilt.
// Index 0 is the identity (what belongs to no component, or to one that does not move).
import * as THREE from 'three';

export interface Rig { r: number[]; t: number[]; /** the matrix that turns normals (a stretched part); absent = `r` */ n?: number[] }

/** The component of each triangle vertex (per vertex, in the grouped order): `ranges` are the face ranges of the shared buffer. Returns the ids (1-based, 0 = none) and the component list. */
export function vertexPartIds(ranges: ReadonlyArray<{ name: string; start: number; count: number }>, vertexCount: number, ownerOf: (name: string) => string | null): { ids: Float32Array; comps: string[] } {
  const ids = new Float32Array(vertexCount);
  const comps: string[] = [];
  const index = new Map<string, number>();
  for (const r of ranges) {
    const c = ownerOf(r.name);
    if (!c) continue;
    let k = index.get(c);
    if (k === undefined) { comps.push(c); k = comps.length; index.set(c, k); }
    ids.fill(k, r.start, Math.min(vertexCount, r.start + r.count));
  }
  return { ids, comps };
}

/** The component of each edge segment, in the order `edgeSegments` writes them (one per point pair of each polyline). A component the triangles did not name is added to `comps`. */
export function segmentPartIds(edges: ReadonlyArray<{ key?: string; pts: unknown[] }>, comps: string[], ownerOf: (key: string) => string | null): Float32Array {
  let n = 0;
  for (const e of edges) if (e.pts.length > 1) n += e.pts.length - 1;
  const ids = new Float32Array(n);
  const index = new Map(comps.map((c, i) => [c, i + 1] as const));
  let k = 0;
  for (const e of edges) {
    if (e.pts.length < 2) continue;
    const c = e.key ? ownerOf(e.key) : null;
    let id = 0;
    if (c) { id = index.get(c) ?? 0; if (!id) { comps.push(c); id = comps.length; index.set(c, id); } }
    for (let i = 0; i + 1 < e.pts.length; i++) ids[k++] = id;
  }
  return ids;
}

/** One motion per component in a 6 x N float texture: texels 0..2 of a component's row are the rows of its 3x4 matrix, texels 3..5 the rows of its normal matrix (the same as the rotation unless the part is stretched). */
export class PoseTexture {
  readonly texture: THREE.DataTexture;
  private readonly data: Float32Array<ArrayBuffer>;
  readonly size: number;
  constructor(parts: number) {
    this.size = Math.max(1, parts + 1);
    this.data = new Float32Array(new ArrayBuffer(6 * 4 * this.size * 4));
    this.texture = new THREE.DataTexture(this.data, 6, this.size, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
    this.clear();
  }
  private put(i: number, m: Rig | undefined): void {
    const d = this.data, o = i * 24;
    const r = m?.r ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], t = m?.t ?? [0, 0, 0], n = m?.n ?? r;
    for (let row = 0; row < 3; row++) {
      d[o + row * 4] = r[row * 3]!; d[o + row * 4 + 1] = r[row * 3 + 1]!; d[o + row * 4 + 2] = r[row * 3 + 2]!; d[o + row * 4 + 3] = t[row]!;
      d[o + 12 + row * 4] = n[row * 3]!; d[o + 12 + row * 4 + 1] = n[row * 3 + 1]!; d[o + 12 + row * 4 + 2] = n[row * 3 + 2]!;
    }
  }
  clear(): void { for (let i = 0; i < this.size; i++) this.put(i, undefined); this.texture.needsUpdate = true; }
  /** The pose of each component (a component not in the map stands still). `comps[k]` is the component of index k + 1. */
  set(pose: ReadonlyMap<string, Rig> | null, comps: ReadonlyArray<string>): void {
    this.put(0, undefined);
    for (let k = 0; k < comps.length; k++) this.put(k + 1, pose?.get(comps[k]));
    this.texture.needsUpdate = true;
  }
  /** The matrix of component index `i` as it stands now (for tests): the 3x3 rotation row-major and the translation. */
  read(i: number): Rig { const d = this.data, o = i * 24; return { r: [d[o], d[o + 1], d[o + 2], d[o + 4], d[o + 5], d[o + 6], d[o + 8], d[o + 9], d[o + 10]], t: [d[o + 3], d[o + 7], d[o + 11]], n: [d[o + 12], d[o + 13], d[o + 14], d[o + 16], d[o + 17], d[o + 18], d[o + 20], d[o + 21], d[o + 22]] }; }
}

export const POSE_GLSL = `
uniform highp sampler2D uPoseTex;
attribute float aPart;
vec3 ckPosePoint(vec3 p, float id) {
  int i = int(id + 0.5);
  vec4 a = texelFetch(uPoseTex, ivec2(0, i), 0), b = texelFetch(uPoseTex, ivec2(1, i), 0), c = texelFetch(uPoseTex, ivec2(2, i), 0);
  return vec3(dot(a.xyz, p) + a.w, dot(b.xyz, p) + b.w, dot(c.xyz, p) + c.w);
}
vec3 ckPoseDir(vec3 v, float id) {
  int i = int(id + 0.5);
  vec4 a = texelFetch(uPoseTex, ivec2(3, i), 0), b = texelFetch(uPoseTex, ivec2(4, i), 0), c = texelFetch(uPoseTex, ivec2(5, i), 0);
  return normalize(vec3(dot(a.xyz, v), dot(b.xyz, v), dot(c.xyz, v)));
}
`;

/** The vertex shader of a mesh material with the pose applied to position and normal. Pure string work (tested). */
export function poseVertexShader(src: string): string {
  return src
    .replace('void main() {', `${POSE_GLSL}\nvoid main() {`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = ckPoseDir(objectNormal, aPart);')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = ckPosePoint(transformed, aPart);');
}

/** The vertex shader of a fat line material (LineMaterial) with the pose applied to both ends of each segment. */
export function poseLineVertexShader(src: string): string {
  return src
    .replace('void main() {', `${POSE_GLSL}\nvoid main() {`)
    .replace('vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );', 'vec4 start = modelViewMatrix * vec4( ckPosePoint( instanceStart, aPart ), 1.0 );')
    .replace('vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );', 'vec4 end = modelViewMatrix * vec4( ckPosePoint( instanceEnd, aPart ), 1.0 );');
}

/** Add the pose hook to a mesh material, after any earlier one (the look shader's): call it before `installLook`'s needsUpdate settles, once per material. */
export function installPose(mat: THREE.MeshStandardMaterial, pose: PoseTexture): void {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uPoseTex = { value: pose.texture };
    sh.vertexShader = poseVertexShader(sh.vertexShader);
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}+pose-v1`;
  mat.needsUpdate = true;
}

/** Make a LineMaterial apply the pose (its shader is rebuilt: the material is made for this body only). */
export function installLinePose(mat: THREE.ShaderMaterial, pose: PoseTexture): void {
  mat.vertexShader = poseLineVertexShader(mat.vertexShader);
  mat.uniforms.uPoseTex = { value: pose.texture };
  mat.needsUpdate = true;
}

/** The silhouette hull's shader (hull.ts) with the pose applied to its positions and normals. */
export function installHullPose(mat: THREE.ShaderMaterial, pose: PoseTexture): void {
  mat.vertexShader = mat.vertexShader
    .replace('void main() {', `${POSE_GLSL}\nvoid main() {`)
    .replace('vec4(position, 1.0)', 'vec4(ckPosePoint(position, aPart), 1.0)')
    .replace('normalMatrix * normal', 'normalMatrix * ckPoseDir(normal, aPart)');
  mat.uniforms.uPoseTex = { value: pose.texture };
  mat.needsUpdate = true;
}
