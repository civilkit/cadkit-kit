// Native Rhino-style 3D Shrinkwrap for SubD cages: wraps either a fresh proportional all-quad
// box cage or an existing SubD control cage directly onto one or more Reference Meshes via
// iterative closest-point projection, tangential relaxation, convex-only Catmull-Clark limit
// compensation, and gentle tight-bend softening. Pure math (no DOM / WebGL).

export type V3 = [number, number, number];
export type MirrorPlane = 'xz' | 'yz' | 'xy';

export interface NearestHit {
  pos: V3;
  normal: V3;
}

export interface ShrinkwrapOpts {
  iterations?: number;
  /** Outward (+) or inward (-) offset along the mesh surface normal, mm. */
  offsetMm?: number;
  /** If set, vertices already on the mirror plane stay pinned on it. */
  mirrorPlane?: MirrorPlane | null;
  /** Apply convex-only Catmull-Clark limit-surface compensation (default true). */
  limitCompensation?: boolean;
  /** Ignore mesh hits below this coordinate along `upAxis` (e.g. clips messy AI wheels or scan stands). */
  clipFloor?: number | null;
  upAxis?: 'y' | 'z';
}

export interface ShrinkwrapPreset {
  mode: 'solid' | 'halfShell';
  density: 'coarse' | 'medium' | 'fine';
  mirrorPlane: MirrorPlane;
  thickness: number;
  side: 'back' | 'front';
  clipFloor: number | null;
  offsetMm: number;
}

export const DENSITY_MAX_AXIS: Record<ShrinkwrapPreset['density'], number> = { coarse: 6, medium: 10, fine: 16 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

const mirrorAxis = (plane: MirrorPlane): 0 | 1 | 2 => (plane === 'yz' ? 0 : plane === 'xz' ? 1 : 2);

/** Pick proportional quad grid divisions (nx, ny, nz) for a bounding box so quads stay roughly square. */
export function chooseGridDivisions(box: { min: V3; max: V3 }, maxAxis = 10): [number, number, number] {
  const ext: V3 = [
    Math.max(1e-3, box.max[0] - box.min[0]),
    Math.max(1e-3, box.max[1] - box.min[1]),
    Math.max(1e-3, box.max[2] - box.min[2]),
  ];
  const longest = Math.max(ext[0], ext[1], ext[2]);
  const div = (e: number): number => Math.max(4, Math.min(maxAxis, Math.round((e / longest) * maxAxis)));
  return [div(ext[0]), div(ext[1]), div(ext[2])];
}

/** Build a closed, manifold, all-quad bounding box cage with outward CCW face winding. */
export function buildQuadBoxCage(box: { min: V3; max: V3 }, nx: number, ny: number, nz: number): { points: V3[]; faces: number[][] } {
  const xs = Array.from({ length: nx + 1 }, (_, i) => box.min[0] + ((box.max[0] - box.min[0]) * i) / nx);
  const ys = Array.from({ length: ny + 1 }, (_, i) => box.min[1] + ((box.max[1] - box.min[1]) * i) / ny);
  const zs = Array.from({ length: nz + 1 }, (_, i) => box.min[2] + ((box.max[2] - box.min[2]) * i) / nz);

  const map = new Map<string, number>();
  const points: V3[] = [];
  const pt = (ix: number, iy: number, iz: number): number => {
    const k = `${ix},${iy},${iz}`;
    let id = map.get(k);
    if (id === undefined) {
      id = points.length;
      map.set(k, id);
      points.push([xs[ix], ys[iy], zs[iz]]);
    }
    return id;
  };

  const faces: number[][] = [];
  // +Z (top)
  for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++)
    faces.push([pt(ix, iy, nz), pt(ix + 1, iy, nz), pt(ix + 1, iy + 1, nz), pt(ix, iy + 1, nz)]);
  // -Z (bottom)
  for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++)
    faces.push([pt(ix, iy, 0), pt(ix, iy + 1, 0), pt(ix + 1, iy + 1, 0), pt(ix + 1, iy, 0)]);
  // +Y (right)
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++)
    faces.push([pt(ix, ny, iz), pt(ix, ny, iz + 1), pt(ix + 1, ny, iz + 1), pt(ix + 1, ny, iz)]);
  // -Y (left)
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++)
    faces.push([pt(ix, 0, iz), pt(ix + 1, 0, iz), pt(ix + 1, 0, iz + 1), pt(ix, 0, iz + 1)]);
  // +X (rear)
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++)
    faces.push([pt(nx, iy, iz), pt(nx, iy + 1, iz), pt(nx, iy + 1, iz + 1), pt(nx, iy, iz + 1)]);
  // -X (front)
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++)
    faces.push([pt(0, iy, iz), pt(0, iy, iz + 1), pt(0, iy + 1, iz + 1), pt(0, iy + 1, iz)]);

  return { points, faces };
}

/**
 * Build ONE seamless, open-bottom, manifold all-quad half-box-dome on the positive side of `mirrorPlane`
 * (e.g. Y >= 0 for 'xz' symmetry, Z-up). Non-uniform height rows concentrate quads in the upper character-line band.
 */
export function buildHalfShellCage(
  box: { min: V3; max: V3 },
  nx: number,
  ny: number,
  nz: number,
  upAxis: 'y' | 'z' = 'z',
  mirrorPlane: MirrorPlane = 'xz',
): { points: V3[]; faces: number[][] } {
  const mAx = mirrorAxis(mirrorPlane);
  const uAx: 0 | 1 | 2 = upAxis === 'z' ? 2 : 1;
  // Find the remaining horizontal length axis
  const lAx = ([0, 1, 2] as const).find((a) => a !== mAx && a !== uAx) ?? 0;
  const hBox: { min: V3; max: V3 } = {
    min: [box.min[0], box.min[1], box.min[2]],
    max: [box.max[0], box.max[1], box.max[2]],
  };
  hBox.min[mAx] = 0;
  if (hBox.max[mAx] <= 1e-3) hBox.max[mAx] = Math.max(10, Math.abs(box.min[mAx]));

  const nl = lAx === 0 ? nx : lAx === 1 ? ny : nz;
  const nm = Math.max(3, Math.round((mAx === 0 ? nx : mAx === 1 ? ny : nz) / 2));
  const nu = Math.max(4, uAx === 2 ? nz : ny);

  const ls = Array.from({ length: nl + 1 }, (_, i) => hBox.min[lAx] + ((hBox.max[lAx] - hBox.min[lAx]) * i) / nl);
  const ms = Array.from({ length: nm + 1 }, (_, i) => (hBox.max[mAx] * i) / nm);
  // Bias height rows slightly toward the upper 55..90% shoulder/eyebrow band
  const us = Array.from({ length: nu + 1 }, (_, i) => {
    const t = i / nu;
    const biased = t < 0.5 ? t * 1.1 : 0.55 + (t - 0.5) * 0.9;
    return hBox.min[uAx] + (hBox.max[uAx] - hBox.min[uAx]) * Math.min(1, biased);
  });

  const map = new Map<string, number>();
  const points: V3[] = [];
  const pt = (il: number, im: number, iu: number): number => {
    const k = `${il},${im},${iu}`;
    let id = map.get(k);
    if (id === undefined) {
      id = points.length;
      map.set(k, id);
      const p: V3 = [0, 0, 0];
      p[lAx] = ls[il]; p[mAx] = ms[im]; p[uAx] = us[iu];
      points.push(p);
    }
    return id;
  };

  // Orient faces consistently outward (top, outer side, front end, rear end — open bottom and open mirror plane)
  const faces: number[][] = [];
  // Top (iu = nu)
  for (let il = 0; il < nl; il++) for (let im = 0; im < nm; im++)
    faces.push([pt(il, im, nu), pt(il + 1, im, nu), pt(il + 1, im + 1, nu), pt(il, im + 1, nu)]);
  // Outer side (im = nm)
  for (let il = 0; il < nl; il++) for (let iu = 0; iu < nu; iu++)
    faces.push([pt(il, nm, iu), pt(il, nm, iu + 1), pt(il + 1, nm, iu + 1), pt(il + 1, nm, iu)]);
  // Front end (il = 0)
  for (let im = 0; im < nm; im++) for (let iu = 0; iu < nu; iu++)
    faces.push([pt(0, im, iu), pt(0, im, iu + 1), pt(0, im + 1, iu + 1), pt(0, im + 1, iu)]);
  // Rear end (il = nl)
  for (let im = 0; im < nm; im++) for (let iu = 0; iu < nu; iu++)
    faces.push([pt(nl, im, iu), pt(nl, im + 1, iu), pt(nl, im + 1, iu + 1), pt(nl, im, iu + 1)]);

  // Verify outward winding via signed volume relative to shell centroid; flip all if inverted
  const c: V3 = [0, 0, 0];
  for (const p of points) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  c[0] /= points.length; c[1] /= points.length; c[2] /= points.length;
  let orient = 0;
  for (const f of faces) {
    const a = points[f[0]], b = points[f[1]], d = points[f[2]];
    const e1 = sub(b, a), e2 = sub(d, a);
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    orient += dot(n, sub(a, c));
  }
  if (orient < 0) for (const f of faces) f.reverse();
  return { points, faces };
}

function vertexNeighbors(n: number, faces: readonly number[][]): number[][] {
  const sets = Array.from({ length: n }, () => new Set<number>());
  for (const f of faces) {
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      sets[a].add(b);
      sets[b].add(a);
    }
  }
  return sets.map((s) => [...s]);
}

/**
 * Shrinkwrap a SubD cage's vertices onto a target surface defined by `nearestFn(p)`.
 * Returns a new array of wrapped 3D control points (same length and face topology).
 */
export function shrinkwrapCage(
  points: readonly V3[],
  faces: readonly number[][],
  nearestFn: (p: V3) => NearestHit | null,
  opts: ShrinkwrapOpts = {},
): V3[] {
  const n = points.length;
  if (n === 0) return [];
  const iterations = Math.max(1, opts.iterations ?? 6);
  const offsetMm = opts.offsetMm ?? 0;
  const ax = opts.mirrorPlane ? mirrorAxis(opts.mirrorPlane) : null;
  const seam = new Set<number>();
  if (ax !== null) {
    for (let i = 0; i < n; i++) if (Math.abs(points[i][ax]) < 1e-3) seam.add(i);
  }

  const adj = vertexNeighbors(n, faces);
  const cur: V3[] = points.map((p) => [p[0], p[1], p[2]]);
  const normals: V3[] = Array.from({ length: n }, () => [0, 0, 1]);

  const snapAll = (): void => {
    const uAx: 0 | 1 | 2 = opts.upAxis === 'y' ? 1 : 2;
    const clip = opts.clipFloor;
    for (let i = 0; i < n; i++) {
      const q: V3 = [cur[i][0], cur[i][1], cur[i][2]];
      if (clip != null && q[uAx] < clip) q[uAx] = clip;
      const h = nearestFn(q);
      if (!h) continue;
      const p: V3 = offsetMm !== 0 ? add(h.pos, scale(h.normal, offsetMm)) : [h.pos[0], h.pos[1], h.pos[2]];
      if (clip != null && p[uAx] < clip) p[uAx] = clip;
      if (ax !== null && seam.has(i)) p[ax] = 0;
      cur[i] = p;
      normals[i] = h.normal;
    }
  };

  snapAll();

  // Compute bounding diagonal for clamping limit compensation
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of cur) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const maxComp = Math.max(0.5, len(sub(hi, lo)) * 0.015);

  for (let it = 0; it < iterations; it++) {
    const w = 0.45 * (1 - 0.55 * (it / Math.max(iterations - 1, 1)));
    const nxt: V3[] = cur.map((p) => [p[0], p[1], p[2]]);
    for (let i = 0; i < n; i++) {
      const nbrs = adj[i];
      if (nbrs.length < 2) continue;
      const avg: V3 = [0, 0, 0];
      for (const j of nbrs) { avg[0] += cur[j][0]; avg[1] += cur[j][1]; avg[2] += cur[j][2]; }
      avg[0] /= nbrs.length; avg[1] /= nbrs.length; avg[2] /= nbrs.length;
      const step = sub(avg, cur[i]);
      const nr = normals[i];
      // 50% tangential + 50% normal relaxation keeps ridges sharp and concave pockets fold-free
      const tStep = sub(step, scale(nr, 0.5 * dot(step, nr)));
      const p = add(cur[i], scale(tStep, w));
      if (ax !== null && seam.has(i)) p[ax] = 0;
      nxt[i] = p;
    }
    for (let i = 0; i < n; i++) cur[i] = nxt[i];
    snapAll();
  }

  // Convex-only Catmull-Clark limit-surface compensation so smooth B-splines reach the mesh surface
  const out: V3[] = cur.map((p) => [p[0], p[1], p[2]]);
  if (opts.limitCompensation !== false) {
    for (let i = 0; i < n; i++) {
      const nbrs = adj[i];
      if (nbrs.length !== 4) continue;
      const avg: V3 = [0, 0, 0];
      for (const j of nbrs) { avg[0] += cur[j][0]; avg[1] += cur[j][1]; avg[2] += cur[j][2]; }
      avg[0] /= 4; avg[1] /= 4; avg[2] /= 4;
      const diff = sub(cur[i], avg);
      if (dot(diff, normals[i]) <= 0) continue;
      let delta = scale(diff, 0.3);
      const dLen = len(delta);
      if (dLen > maxComp) delta = scale(delta, maxComp / dLen);
      if (ax !== null && seam.has(i)) delta[ax] = 0;
      out[i] = add(cur[i], delta);
    }
  }

  // Gentle tight-bend softening so sheet thickening doesn't self-intersect at sharp cage corners
  for (let pass = 0; pass < 2; pass++) {
    const nxt: V3[] = out.map((p) => [p[0], p[1], p[2]]);
    for (let i = 0; i < n; i++) {
      const nbrs = adj[i];
      if (nbrs.length < 3) continue;
      const avg: V3 = [0, 0, 0];
      let edgeSum = 0;
      for (const j of nbrs) {
        avg[0] += out[j][0]; avg[1] += out[j][1]; avg[2] += out[j][2];
        edgeSum += len(sub(out[j], out[i]));
      }
      avg[0] /= nbrs.length; avg[1] /= nbrs.length; avg[2] /= nbrs.length;
      const meanEdge = edgeSum / nbrs.length;
      const dev = len(sub(out[i], avg));
      if (meanEdge > 1e-6 && dev > 0.25 * meanEdge) {
        const blend = Math.min(0.4, (dev / meanEdge - 0.25) * 1.4);
        const p: V3 = [
          (1 - blend) * out[i][0] + blend * avg[0],
          (1 - blend) * out[i][1] + blend * avg[1],
          (1 - blend) * out[i][2] + blend * avg[2],
        ];
        if (ax !== null && seam.has(i)) p[ax] = 0;
        nxt[i] = p;
      }
    }
    for (let i = 0; i < n; i++) out[i] = nxt[i];
  }

  return out.map((p) => [r3(p[0]), r3(p[1]), r3(p[2])]);
}
