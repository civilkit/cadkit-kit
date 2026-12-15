// The picture of a control net's surface from the kernel's `netCurvature` answer: the grid of points as triangles, each vertex coloured by its
// exact curvature (Gaussian or mean) on the blue to red scale of the other curvature maps. Pure (no three, no DOM) so it is tested alone.
import { curvatureColors, diverging, percentileAbs, type Legend } from './analysis';

type P3 = [number, number, number];
/** The parts of a `netCurvature` answer the picture needs (arrays row by row: sample [i, j] at i * size[1] + j; null where the kernel has no value). */
export interface NetGridData {
  size: [number, number];
  points: Array<P3 | null>;
  normals: Array<P3 | null>;
  gaussian: Array<number | null>;
  mean: Array<number | null>;
}
export interface NetMesh {
  positions: Float32Array; normals: Float32Array; indices: Uint32Array; colors: Float32Array;
  legend: Legend;
  /** samples drawn grey: the kernel gave no value there (a pole, a refused sample) */
  gaps: number;
}

const NO_VALUE: P3 = [0.62, 0.62, 0.62];

/** True when `r` has what `netMesh` reads (the answer of a refused net does not). */
export function isNetGrid(r: unknown): r is NetGridData {
  const g = r as Partial<NetGridData> | null;
  return !!g && Array.isArray(g.size) && g.size.length === 2 && Array.isArray(g.points) && Array.isArray(g.normals) && Array.isArray(g.gaussian) && Array.isArray(g.mean)
    && g.points.length === g.size[0] * g.size[1] && g.size[0] >= 2 && g.size[1] >= 2;
}

/**
 * Triangles over the grid (two per cell, skipping cells with a missing point), normals from the kernel (a missing normal is taken from the
 * triangles around it), colours from the exact curvature. `range` fixes the colour scale (the legend's largest value) so a drag keeps one
 * scale; without it the scale is the 95th percentile of the values, as in the other curvature maps.
 */
export function netMesh(g: NetGridData, mode: 'gaussian' | 'mean', range?: number): NetMesh {
  const [nu, nv] = g.size, n = nu * nv;
  const positions = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { const p = g.points[k]; if (p) positions.set(p, k * 3); }
  const idx: number[] = [];
  for (let i = 0; i + 1 < nu; i++) {
    for (let j = 0; j + 1 < nv; j++) {
      const a = i * nv + j, b = a + 1, c = a + nv, d = c + 1;
      if (!g.points[a] || !g.points[b] || !g.points[c] || !g.points[d]) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  const indices = Uint32Array.from(idx);
  // normals: the kernel's where it has them, else the sum of the face normals of the triangles around the sample
  const normals = new Float32Array(n * 3);
  const have = new Uint8Array(n);
  for (let k = 0; k < n; k++) { const q = g.normals[k]; if (q) { normals.set(q, k * 3); have[k] = 1; } }
  const acc = new Float64Array(n * 3);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]!, b = indices[t + 1]!, c = indices[t + 2]!;
    const ux = positions[b * 3]! - positions[a * 3]!, uy = positions[b * 3 + 1]! - positions[a * 3 + 1]!, uz = positions[b * 3 + 2]! - positions[a * 3 + 2]!;
    const vx = positions[c * 3]! - positions[a * 3]!, vy = positions[c * 3 + 1]! - positions[a * 3 + 1]!, vz = positions[c * 3 + 2]! - positions[a * 3 + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { acc[k * 3] += nx; acc[k * 3 + 1] += ny; acc[k * 3 + 2] += nz; }
  }
  for (let k = 0; k < n; k++) {
    if (have[k]) continue;
    const l = Math.hypot(acc[k * 3]!, acc[k * 3 + 1]!, acc[k * 3 + 2]!) || 1;
    normals[k * 3] = acc[k * 3]! / l; normals[k * 3 + 1] = acc[k * 3 + 1]! / l; normals[k * 3 + 2] = acc[k * 3 + 2]! / l;
  }
  // colours
  const vals = mode === 'gaussian' ? g.gaussian : g.mean;
  const known: number[] = [];
  for (const v of vals) if (typeof v === 'number' && Number.isFinite(v)) known.push(v);
  const colors = new Float32Array(n * 3);
  let legend: Legend;
  if (range !== undefined && range > 0) {
    legend = { mode, min: -range, max: range, unit: mode === 'mean' ? '1/mm' : '1/mm²' };
    for (let k = 0; k < n; k++) {
      const v = vals[k];
      const c = typeof v === 'number' && Number.isFinite(v) ? diverging(v / range) : NO_VALUE;
      colors[k * 3] = c[0]; colors[k * 3 + 1] = c[1]; colors[k * 3 + 2] = c[2];
    }
  } else {
    const r = curvatureColors(Float32Array.from(known), mode);   // for the scale; the per-sample colours below keep the gaps grey
    legend = r.legend;
    const range0 = legend.max || 1e-9;
    for (let k = 0; k < n; k++) {
      const v = vals[k];
      const c = typeof v === 'number' && Number.isFinite(v) ? diverging(v / range0) : NO_VALUE;
      colors[k * 3] = c[0]; colors[k * 3 + 1] = c[1]; colors[k * 3 + 2] = c[2];
    }
  }
  return { positions, normals, indices, colors, legend, gaps: n - known.length };
}

/** The scale a drag keeps: the 95th percentile of the values of the net as it was when the drag began (0 when there is none). */
export function netRange(g: NetGridData, mode: 'gaussian' | 'mean'): number {
  const vals = (mode === 'gaussian' ? g.gaussian : g.mean).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return percentileAbs(Float32Array.from(vals)) || 0;
}
