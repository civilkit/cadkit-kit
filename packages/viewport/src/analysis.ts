// Surface analysis, all on the client from the mesh the kernel sends: curvature maps (Gaussian and mean) from the kernel's
// vertex normals, draft analysis against a pull direction, and a curvature comb for edges. Zebra stripes are a shader (see
// viewport.ts); the numbers here are pure so they are tested without WebGL.
import type { FaceRange } from './meshgeom';

export type AnalysisMode = 'off' | 'zebra' | 'gaussian' | 'mean' | 'draft' | 'deviation';
export const ANALYSIS_MODES: readonly AnalysisMode[] = ['off', 'zebra', 'gaussian', 'mean', 'draft', 'deviation'];

export interface AnalysisOptions {
  mode: AnalysisMode;
  /** Curvature comb on the edges. */
  comb: boolean;
  /** Comb tooth length multiplier (1 = the longest tooth is 12 percent of the model size). */
  combScale: number;
  /** Pull direction for draft analysis (unit-ish; normalised on use). */
  pull: [number, number, number];
  /** Smallest draft angle in degrees that counts as enough. */
  draftMin: number;
  /** Zebra stripes per unit of reflected direction. */
  zebraDensity: number;
}
export const DEFAULT_ANALYSIS: AnalysisOptions = { mode: 'off', comb: false, combScale: 1, pull: [0, 1, 0], draftMin: 1, zebraDensity: 12 };

/** What the legend shows: the colour bar's ends and unit. `bands` lists the discrete classes for draft. */
export interface Legend { mode: AnalysisMode; min: number; max: number; unit: string; bands?: Array<{ color: [number, number, number]; label: string }> }

export function sanitizeAnalysis(raw: unknown): AnalysisOptions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const pull = Array.isArray(r.pull) && r.pull.length === 3 && r.pull.every((x) => typeof x === 'number' && isFinite(x)) && Math.hypot(...(r.pull as number[])) > 1e-9 ? (r.pull as [number, number, number]) : DEFAULT_ANALYSIS.pull;
  return {
    mode: (ANALYSIS_MODES as readonly unknown[]).includes(r.mode) ? (r.mode as AnalysisMode) : 'off',
    comb: r.comb === true,
    combScale: num(r.combScale, 1, 0.1, 10),
    pull,
    draftMin: num(r.draftMin, 1, 0, 45),
    zebraDensity: num(r.zebraDensity, 12, 2, 60),
  };
}

// ---- curvature ----

/**
 * Principal curvatures at each vertex of a non-indexed triangle soup from its vertex normals. Per triangle the shape operator
 * S (dn = S dp, symmetric 2x2 in the triangle's tangent frame) is solved by least squares from two edges; a vertex takes the
 * area-weighted mean of the triangles that meet at it within the same face (faces are welded by position inside their range).
 * A sphere of radius R with outward normals gives k1 = k2 = 1/R.
 */
export function vertexCurvatures(positions: ArrayLike<number>, normals: ArrayLike<number>, ranges: FaceRange[]): { k1: Float32Array; k2: Float32Array } {
  const nv = positions.length / 3;
  const k1 = new Float32Array(nv), k2 = new Float32Array(nv);
  const faces = ranges.length ? ranges : [{ name: '', start: 0, count: nv }];
  // This runs on every step of a handle or cage drag while a curvature map is on, so it works on typed arrays: no string keys, no array per vertex.
  for (const r of faces) {
    const nTri = Math.floor(r.count / 3);
    if (nTri <= 0) continue;
    const one = new Float64Array(6);
    const tm = new Float64Array(nTri * 6), tw = new Float64Array(nTri);   // each triangle's tensor (xx, xy, xz, yy, yz, zz) and area; 0 = degenerate
    for (let t = 0; t < nTri; t++) {
      tw[t] = shapeOperator(positions, normals, r.start + t * 3, one);
      if (tw[t] > 0) for (let q = 0; q < 6; q++) tm[t * 6 + q] = one[q];
    }
    // weld the vertices of this face by position (millimetre thousandths): group id per vertex, open addressing on an int32 hash
    const n = nTri * 3;
    let size = 16; while (size < n * 2) size <<= 1;
    const table = new Int32Array(size).fill(-1), gid = new Int32Array(n), qx = new Int32Array(n), qy = new Int32Array(n), qz = new Int32Array(n);
    let ng = 0;
    for (let i = 0; i < n; i++) {
      const v = r.start + i;
      const x = Math.round(positions[v * 3] * 1e3) | 0, y = Math.round(positions[v * 3 + 1] * 1e3) | 0, z = Math.round(positions[v * 3 + 2] * 1e3) | 0;
      qx[i] = x; qy[i] = y; qz[i] = z;
      let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
      for (;;) {
        const j = table[h];
        if (j < 0) { table[h] = i; gid[i] = ng++; break; }
        if (qx[j] === x && qy[j] === y && qz[j] === z) { gid[i] = gid[j]; break; }
        h = (h + 1) & (size - 1);
      }
    }
    // area-weighted mean tensor per welded vertex (tensors of different triangles live in different frames, so they are averaged as 3x3 matrices)
    const acc = new Float64Array(ng * 7);
    for (let t = 0; t < nTri; t++) {
      const w = tw[t];
      if (w === 0) continue;
      for (let c = 0; c < 3; c++) {
        const o = gid[t * 3 + c] * 7;
        for (let q = 0; q < 6; q++) acc[o + q] += tm[t * 6 + q] * w;
        acc[o + 6] += w;
      }
    }
    for (let t = 0; t < nTri; t++) {
      if (tw[t] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const v = r.start + t * 3 + c, o = gid[t * 3 + c] * 7, iw = 1 / acc[o + 6];
        const m0 = acc[o] * iw, m1 = acc[o + 1] * iw, m2 = acc[o + 2] * iw, m3 = acc[o + 3] * iw, m4 = acc[o + 4] * iw, m5 = acc[o + 5] * iw;   // xx, xy, xz, yy, yz, zz
        let nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const hx = Math.abs(nx) < 0.9 ? 1 : 0, hy = hx ? 0 : 1;   // helper axis (1,0,0) or (0,1,0), hz = 0
        let ux = ny * 0 - nz * hy, uy = nz * hx - nx * 0, uz = nx * hy - ny * hx;
        const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
        const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
        const a = ux * (m0 * ux + m1 * uy + m2 * uz) + uy * (m1 * ux + m3 * uy + m4 * uz) + uz * (m2 * ux + m4 * uy + m5 * uz);
        const b = ux * (m0 * wx + m1 * wy + m2 * wz) + uy * (m1 * wx + m3 * wy + m4 * wz) + uz * (m2 * wx + m4 * wy + m5 * wz);
        const cc = wx * (m0 * wx + m1 * wy + m2 * wz) + wy * (m1 * wx + m3 * wy + m4 * wz) + wz * (m2 * wx + m4 * wy + m5 * wz);
        const mean = (a + cc) / 2, d = Math.hypot((a - cc) / 2, b);
        k1[v] = mean + d; k2[v] = mean - d;
      }
    }
  }
  return { k1, k2 };
}

/** The shape operator of the triangle starting at vertex `v` as a symmetric 3x3 written to `out` (xx, xy, xz, yy, yz, zz); returns its area, 0 for a degenerate triangle. No allocation: it runs per triangle on every drag step. */
function shapeOperator(p: ArrayLike<number>, n: ArrayLike<number>, v: number, out: Float64Array): number {
  const i0 = v * 3, i1 = i0 + 3, i2 = i0 + 6;
  const e1x = p[i1] - p[i0], e1y = p[i1 + 1] - p[i0 + 1], e1z = p[i1 + 2] - p[i0 + 2];
  const e2x = p[i2] - p[i0], e2y = p[i2 + 1] - p[i0 + 1], e2z = p[i2 + 2] - p[i0 + 2];
  const d1x = n[i1] - n[i0], d1y = n[i1 + 1] - n[i0 + 1], d1z = n[i1 + 2] - n[i0 + 2];
  const d2x = n[i2] - n[i0], d2y = n[i2 + 1] - n[i0 + 1], d2z = n[i2 + 2] - n[i0 + 2];
  const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(cx, cy, cz);
  if (len < 1e-12) return 0;
  const fx = cx / len, fy = cy / len, fz = cz / len;
  const l1 = Math.hypot(e1x, e1y, e1z);
  const t1x = e1x / l1, t1y = e1y / l1, t1z = e1z / l1;
  const t2x = fy * t1z - fz * t1y, t2y = fz * t1x - fx * t1z, t2z = fx * t1y - fy * t1x;
  // S a_i = b_i for the two edges, S = [[A, B], [B, C]] in the (t1, t2) frame: least squares on the unknowns (A, B, C)
  let s00 = 0, s01 = 0, s11 = 0, s12 = 0, s22 = 0, r0 = 0, r1 = 0, r2 = 0;
  for (let i = 0; i < 2; i++) {
    const ex = i ? e2x : e1x, ey = i ? e2y : e1y, ez = i ? e2z : e1z, dx = i ? d2x : d1x, dy = i ? d2y : d1y, dz = i ? d2z : d1z;
    const x = ex * t1x + ey * t1y + ez * t1z, y = ex * t2x + ey * t2y + ez * t2z;
    const bx = dx * t1x + dy * t1y + dz * t1z, by = dx * t2x + dy * t2y + dz * t2z;
    s00 += x * x; s01 += x * y; s11 += y * y + x * x; s12 += x * y; s22 += y * y;
    r0 += x * bx; r1 += y * bx + x * by; r2 += y * by;
  }
  const det = s00 * (s11 * s22 - s12 * s12) - s01 * (s01 * s22 - s12 * 0) + 0;
  if (!(Math.abs(det) > 1e-24)) return 0;
  // Cramer's rule on [[s00 s01 0], [s01 s11 s12], [0 s12 s22]]
  const dA = r0 * (s11 * s22 - s12 * s12) - s01 * (r1 * s22 - s12 * r2);
  const dB = s00 * (r1 * s22 - s12 * r2) - r0 * (s01 * s22);
  const dC = s00 * (s11 * r2 - r1 * s12) - s01 * (s01 * r2 - r1 * 0) + r0 * (s01 * s12);
  const A = dA / det, B = dB / det, C = dC / det;
  if (!Number.isFinite(A + B + C)) return 0;
  // S = A t1 t1' + B (t1 t2' + t2 t1') + C t2 t2'
  out[0] = A * t1x * t1x + 2 * B * t1x * t2x + C * t2x * t2x;
  out[1] = A * t1x * t1y + B * (t1x * t2y + t2x * t1y) + C * t2x * t2y;
  out[2] = A * t1x * t1z + B * (t1x * t2z + t2x * t1z) + C * t2x * t2z;
  out[3] = A * t1y * t1y + 2 * B * t1y * t2y + C * t2y * t2y;
  out[4] = A * t1y * t1z + B * (t1y * t2z + t2y * t1z) + C * t2y * t2z;
  out[5] = A * t1z * t1z + 2 * B * t1z * t2z + C * t2z * t2z;
  return len / 2;
}

export const gaussianOf = (k1: Float32Array, k2: Float32Array): Float32Array => k1.map((k, i) => k * k2[i]);
export const meanOf = (k1: Float32Array, k2: Float32Array): Float32Array => k1.map((k, i) => (k + k2[i]) / 2);

/** The value below which `q` (0..1) of the absolute values lie: the colour scale's end, so a few sharp spots do not wash out the rest. */
export function percentileAbs(values: ArrayLike<number>, q = 0.95): number {
  const a = Array.from(values, (v) => Math.abs(v)).filter((v) => isFinite(v)).sort((x, y) => x - y);
  return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0;
}

/** Blue (negative) through white (zero) to red (positive) for t in [-1, 1]. */
export function diverging(t: number): [number, number, number] {
  const x = Math.max(-1, Math.min(1, t));
  const end = x < 0 ? [0.12, 0.33, 0.85] : [0.88, 0.18, 0.14];
  const u = Math.abs(x);
  return [1 + (end[0] - 1) * u, 1 + (end[1] - 1) * u, 1 + (end[2] - 1) * u];
}

/** Per-vertex colours for a curvature map, and its legend. Zero curvature is white. */
export function curvatureColors(values: ArrayLike<number>, mode: 'gaussian' | 'mean'): { colors: Float32Array; legend: Legend } {
  const range = percentileAbs(values) || 1e-9;
  const colors = new Float32Array(values.length * 3);
  for (let i = 0; i < values.length; i++) {
    const c = diverging(values[i] / range);
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  return { colors, legend: { mode, min: -range, max: range, unit: mode === 'mean' ? '1/mm' : '1/mm²' } };
}

// ---- draft ----

export const DRAFT_COLORS = { up: [0.25, 0.7, 0.35], down: [0.25, 0.5, 0.9], low: [0.9, 0.25, 0.2] } as const;

/** Draft angle in degrees of a face with unit normal `n` against pull direction `d` (the angle of the face to the pull; 90 is perpendicular to it). */
export function draftAngle(n: ArrayLike<number>, i: number, d: number[]): number {
  const dot = n[i] * d[0] + n[i + 1] * d[1] + n[i + 2] * d[2];
  const len = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
  return (Math.asin(Math.max(-1, Math.min(1, dot / len))) * 180) / Math.PI;
}
/** Colours by draft: green faces look along the pull with at least `min` degrees, blue the opposite way, red too steep (too little draft). */
export function draftColors(normals: ArrayLike<number>, pull: [number, number, number], min: number): { colors: Float32Array; legend: Legend } {
  const l = Math.hypot(...pull) || 1;
  const d = [pull[0] / l, pull[1] / l, pull[2] / l];
  const nv = normals.length / 3;
  const colors = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const a = draftAngle(normals, v * 3, d);
    const c = a >= min ? DRAFT_COLORS.up : a <= -min ? DRAFT_COLORS.down : DRAFT_COLORS.low;
    colors[v * 3] = c[0]; colors[v * 3 + 1] = c[1]; colors[v * 3 + 2] = c[2];
  }
  return {
    colors,
    legend: { mode: 'draft', min: -90, max: 90, unit: '°', bands: [
      { color: [...DRAFT_COLORS.up], label: `draft ≥ ${min}°` }, { color: [...DRAFT_COLORS.low], label: `|draft| < ${min}°` }, { color: [...DRAFT_COLORS.down], label: `draft ≤ -${min}° (other half)` },
    ] },
  };
}

// ---- curvature comb ----

/**
 * Line segments of a curvature comb over polylines: at each vertex a tooth of length |k| * scale pointing away from the centre
 * of curvature, and a segment joining the tooth tips. The longest tooth is `0.12 * size * scaleFactor`, so any model size reads
 * the same. Straight stretches draw nothing. `step` keeps every n-th vertex.
 */
export function combSegments(polys: number[][][], size: number, scaleFactor = 1, step = 1): { segments: Float32Array; maxCurvature: number } {
  const teeth: Array<{ line: number; i: number; p: number[]; k: number[] }> = [];
  let maxK = 0;
  polys.forEach((pts, line) => {
    for (let i = 1; i + 1 < pts.length; i += step) {
      const a = pts[i - step < 0 ? 0 : i - step], b = pts[i], c = pts[Math.min(pts.length - 1, i + step)];
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), bc = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
      if (ab < 1e-9 || bc < 1e-9) continue;
      const f = 2 / (ab + bc);
      const k = [0, 1, 2].map((q) => f * ((c[q] - b[q]) / bc - (b[q] - a[q]) / ab));
      const m = Math.hypot(k[0], k[1], k[2]);
      if (m > maxK) maxK = m;
      teeth.push({ line, i, p: b, k });
    }
  });
  if (maxK < 1e-9) return { segments: new Float32Array(0), maxCurvature: 0 };
  const unit = (0.12 * size * scaleFactor) / maxK;
  const out: number[] = [];
  let prev: { line: number; tip: number[] } | null = null;
  for (const t of teeth) {
    const tip = [t.p[0] - t.k[0] * unit, t.p[1] - t.k[1] * unit, t.p[2] - t.k[2] * unit];
    if (Math.hypot(t.k[0], t.k[1], t.k[2]) > maxK * 1e-3) out.push(...t.p, ...tip);
    if (prev && prev.line === t.line) out.push(...prev.tip, ...tip);
    prev = { line: t.line, tip };
  }
  return { segments: Float32Array.from(out), maxCurvature: maxK };
}

// ---- exact curvature from the kernel ----

/** One body of the kernel's `curvatureMap` reply: a triangle soup (3 floats per vertex in `positions` and `normals`, two per vertex in `k`: the principal curvatures k1 and k2). */
export interface ExactCurvatureBody { id: string | null; positions: Float32Array; normals: Float32Array; k: Float32Array; /** face names, and the face of each triangle (an index into them; -1 for none) */ faces?: string[]; triFace?: Int32Array }

/** Read the `bodies` of a `curvatureMap` reply (buffers may arrive as typed arrays or plain number arrays); entries that are not whole soups are left out. */
export function readCurvatureBodies(raw: unknown): ExactCurvatureBody[] {
  const bodies = (raw as { bodies?: unknown } | null)?.bodies;
  if (!Array.isArray(bodies)) return [];
  // a buffer arrives from the kernel client as { $buf, type, len, data } (data a typed array), or as a typed array or number array
  const f32 = (v: unknown): Float32Array | null => {
    const d = v && typeof v === 'object' && '$buf' in (v as object) ? (v as { data?: unknown }).data : v;
    return d instanceof Float32Array ? d : ArrayBuffer.isView(d) || Array.isArray(d) ? Float32Array.from(d as unknown as ArrayLike<number>) : null;
  };
  const out: ExactCurvatureBody[] = [];
  for (const b of bodies) {
    const m = (b as { mesh?: Record<string, unknown>; id?: unknown } | null)?.mesh;
    if (!m) continue;
    const positions = f32(m.positions), normals = f32(m.normals), k = f32(m.k);
    if (!positions || !normals || !k) continue;
    const nv = positions.length / 3;
    if (nv === 0 || !Number.isInteger(nv) || normals.length !== positions.length || k.length !== nv * 2) continue;
    const d = (m.triFace as { data?: unknown } | undefined)?.data ?? m.triFace, names = (b as { faces?: unknown }).faces;
    const triFace = d instanceof Int32Array ? d : Array.isArray(d) || ArrayBuffer.isView(d) ? Int32Array.from(d as unknown as ArrayLike<number>) : null;
    const tints = triFace && triFace.length === nv / 3 && Array.isArray(names) ? { faces: names.map(String), triFace } : {};
    out.push({ id: typeof (b as { id?: unknown }).id === 'string' ? ((b as { id: string }).id) : null, positions, normals, k, ...tints });
  }
  return out;
}

/** Colours and legend of the exact curvature of all `bodies` together (one scale, so two bodies are comparable): positions of every body joined in order. */
export function exactCurvatureMap(bodies: ExactCurvatureBody[], mode: 'gaussian' | 'mean'): { positions: Float32Array; normals: Float32Array; colors: Float32Array; legend: Legend } | null {
  const nv = bodies.reduce((a, b) => a + b.positions.length / 3, 0);
  if (nv === 0) return null;
  const positions = new Float32Array(nv * 3), normals = new Float32Array(nv * 3), k1 = new Float32Array(nv), k2 = new Float32Array(nv);
  let at = 0;
  for (const b of bodies) {
    const n = b.positions.length / 3;
    positions.set(b.positions, at * 3); normals.set(b.normals, at * 3);
    for (let i = 0; i < n; i++) { k1[at + i] = b.k[i * 2]!; k2[at + i] = b.k[i * 2 + 1]!; }
    at += n;
  }
  const r = curvatureColors(mode === 'gaussian' ? gaussianOf(k1, k2) : meanOf(k1, k2), mode);
  return { positions, normals, colors: r.colors, legend: r.legend };
}

/** Per-vertex heatmap of distance (mm) from the model to a Reference Mesh: green <= tol, yellow <= 4*tol, red > 4*tol. */
export function deviationColors(
  positions: ArrayLike<number>,
  distFn: (p: [number, number, number]) => number,
  tolMm = 2,
): { colors: Float32Array; legend: Legend } {
  const nv = Math.floor(positions.length / 3);
  const colors = new Float32Array(nv * 3);
  const green: [number, number, number] = [0.16, 0.72, 0.36];
  const yellow: [number, number, number] = [0.95, 0.76, 0.14];
  const red: [number, number, number] = [0.88, 0.22, 0.22];
  const hi = tolMm * 4;
  let maxD = 0;
  for (let i = 0; i < nv; i++) {
    const d = distFn([positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]);
    if (d > maxD) maxD = d;
    const c = d <= tolMm ? green : d <= hi ? yellow : red;
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  return {
    colors,
    legend: {
      mode: 'deviation', min: 0, max: maxD, unit: 'mm',
      bands: [
        { color: green, label: `<= ${tolMm} mm` },
        { color: yellow, label: `${tolMm}–${hi} mm` },
        { color: red, label: `> ${hi} mm` },
      ],
    },
  };
}
