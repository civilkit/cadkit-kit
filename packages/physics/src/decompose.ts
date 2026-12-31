// Approximate convex decomposition for concave dynamic CAD triangle meshes.
// 1. Detects concavity via reflex-edge dihedral test (zero false positives on convex shapes).
// 2. Voxelizes closed meshes using multi-axis ray-parity so interior cavities (bowls, U-brackets,
//    gears) remain strictly empty, then greedily merges occupied voxels into maximal cuboids.
// 3. Computes exact signed mesh volume so the compound rigid body preserves exact mass = rho * V.
import type { Vec3 } from './types';

export interface DecomposedBox {
  center: Vec3;
  half: Vec3;
}

export interface DecomposeResult {
  boxes: DecomposedBox[];
  /** Exact closed-mesh volume in m³ (0 if open/degenerate). */
  meshVolumeM3: number;
  /** Sum of decomposed cuboid volumes in m³. */
  boxesVolumeM3: number;
}

/** Exact signed volume of a closed triangle mesh (m³) via divergence theorem. */
export function signedMeshVolumeM3(verts: Float32Array, indices: Uint32Array): number {
  let vol6 = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i]! * 3;
    const i1 = indices[i + 1]! * 3;
    const i2 = indices[i + 2]! * 3;
    const ax = verts[i0]!, ay = verts[i0 + 1]!, az = verts[i0 + 2]!;
    const bx = verts[i1]!, by = verts[i1 + 1]!, bz = verts[i1 + 2]!;
    const cx = verts[i2]!, cy = verts[i2 + 1]!, cz = verts[i2 + 2]!;
    vol6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);
  }
  return vol6 / 6;
}

/** Detect whether a closed triangle mesh has reflex (concave) dihedral edges. */
export function isMeshConcave(verts: Float32Array, indices: Uint32Array, halfM: Vec3): boolean {
  const nTris = Math.floor(indices.length / 3);
  if (nTris < 4) return false;

  const vol = signedMeshVolumeM3(verts, indices);
  const sign = vol >= 0 ? 1 : -1;
  const scale = Math.max(halfM[0], halfM[1], halfM[2], 1e-4);
  const tol = scale * 2e-3;

  // Quantize vertex positions so unwelded CAD triangle soups share edges cleanly
  const q = 1e4;
  const keyOf = (vi: number): string =>
    `${Math.round(verts[vi * 3]! * q)},${Math.round(verts[vi * 3 + 1]! * q)},${Math.round(verts[vi * 3 + 2]! * q)}`;

  const vKeyCache = new Map<number, string>();
  const getKey = (vi: number): string => {
    let k = vKeyCache.get(vi);
    if (k === undefined) { k = keyOf(vi); vKeyCache.set(vi, k); }
    return k;
  };

  interface EdgeEntry {
    nx: number; ny: number; nz: number;
    ax: number; ay: number; az: number;
    opp: number;
  }
  const edgeMap = new Map<string, EdgeEntry>();

  for (let t = 0; t < nTris; t++) {
    const i0 = indices[t * 3]!;
    const i1 = indices[t * 3 + 1]!;
    const i2 = indices[t * 3 + 2]!;
    const ax = verts[i0 * 3]!, ay = verts[i0 * 3 + 1]!, az = verts[i0 * 3 + 2]!;
    const bx = verts[i1 * 3]!, by = verts[i1 * 3 + 1]!, bz = verts[i1 * 3 + 2]!;
    const cx = verts[i2 * 3]!, cy = verts[i2 * 3 + 1]!, cz = verts[i2 * 3 + 2]!;
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = (e1y * e2z - e1z * e2y) * sign;
    let ny = (e1z * e2x - e1x * e2z) * sign;
    let nz = (e1x * e2y - e1y * e2x) * sign;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) continue;
    nx /= nl; ny /= nl; nz /= nl;

    const k0 = getKey(i0), k1 = getKey(i1), k2 = getKey(i2);
    const edges: Array<[string, string, number]> = [
      [k0, k1, i2],
      [k1, k2, i0],
      [k2, k0, i1],
    ];
    for (const [ka, kb, opp] of edges) {
      const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const prev = edgeMap.get(ek);
      if (!prev) {
        edgeMap.set(ek, { nx, ny, nz, ax, ay, az, opp });
      } else {
        // Check if this triangle's opposite vertex lies strictly in front of prev's outward plane
        const ox = verts[opp * 3]!, oy = verts[opp * 3 + 1]!, oz = verts[opp * 3 + 2]!;
        const d1 = (ox - prev.ax) * prev.nx + (oy - prev.ay) * prev.ny + (oz - prev.az) * prev.nz;
        if (d1 > tol) return true;
        // Symmetric check: prev's opposite vertex against this triangle's outward plane
        const px = verts[prev.opp * 3]!, py = verts[prev.opp * 3 + 1]!, pz = verts[prev.opp * 3 + 2]!;
        const d2 = (px - ax) * nx + (py - ay) * ny + (pz - az) * nz;
        if (d2 > tol) return true;
      }
    }
  }
  return false;
}

/** 2D point-in-triangle + interpolated depth along the missing axis (0=X, 1=Y, 2=Z). */
function rayAxisCrossings(
  verts: Float32Array,
  indices: Uint32Array,
  u: number,
  v: number,
  uAxis: number,
  vAxis: number,
  wAxis: number,
  out: number[],
): void {
  out.length = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i]! * 3;
    const i1 = indices[i + 1]! * 3;
    const i2 = indices[i + 2]! * 3;
    const u0 = verts[i0 + uAxis]!, v0 = verts[i0 + vAxis]!;
    const u1 = verts[i1 + uAxis]!, v1 = verts[i1 + vAxis]!;
    const u2 = verts[i2 + uAxis]!, v2 = verts[i2 + vAxis]!;

    // Quick 2D bbox reject
    if (u < Math.min(u0, u1, u2) || u > Math.max(u0, u1, u2)) continue;
    if (v < Math.min(v0, v1, v2) || v > Math.max(v0, v1, v2)) continue;

    const du1 = u1 - u0, dv1 = v1 - v0;
    const du2 = u2 - u0, dv2 = v2 - v0;
    const det = du1 * dv2 - dv1 * du2;
    if (Math.abs(det) < 1e-12) continue;

    const du = u - u0, dv = v - v0;
    const a = (du * dv2 - dv * du2) / det;
    const b = (du1 * dv - dv1 * du) / det;
    if (a >= -1e-7 && b >= -1e-7 && a + b <= 1 + 1e-7) {
      const w0 = verts[i0 + wAxis]!;
      const w1 = verts[i1 + wAxis]!;
      const w2 = verts[i2 + wAxis]!;
      out.push(w0 + a * (w1 - w0) + b * (w2 - w0));
    }
  }
  out.sort((x, y) => x - y);
  // Deduplicate grazing vertex/edge double hits
  let write = 0;
  for (let i = 0; i < out.length; i++) {
    if (write === 0 || out[i]! - out[write - 1]! > 1e-6) {
      out[write++] = out[i]!;
    }
  }
  out.length = write;
}

/**
 * Decompose a closed concave triangle mesh (in local centroid-centered metres)
 * into a compact set of solid axis-aligned cuboids via multi-axis ray-parity voxelization
 * and greedy 3D cuboid merging.
 */
export function decomposeConcaveMesh(
  verts: Float32Array,
  indices: Uint32Array,
  halfM: Vec3,
  maxRes = 16,
): DecomposeResult | null {
  const maxHalf = Math.max(halfM[0], halfM[1], halfM[2]);
  if (maxHalf <= 1e-6 || indices.length < 12) return null;

  const nx = Math.max(4, Math.min(maxRes, Math.round((halfM[0] / maxHalf) * maxRes)));
  const ny = Math.max(4, Math.min(maxRes, Math.round((halfM[1] / maxHalf) * maxRes)));
  const nz = Math.max(4, Math.min(maxRes, Math.round((halfM[2] / maxHalf) * maxRes)));

  const dx = (2 * halfM[0]) / nx;
  const dy = (2 * halfM[1]) / ny;
  const dz = (2 * halfM[2]) / nz;
  const ox = -halfM[0], oy = -halfM[1], oz = -halfM[2];

  const total = nx * ny * nz;
  const occZ = new Uint8Array(total);
  const occX = new Uint8Array(total);
  const occY = new Uint8Array(total);
  const hits: number[] = [];
  const idx = (ix: number, iy: number, iz: number) => (iz * ny + iy) * nx + ix;

  // Tiny deterministic jitter off grid planes avoids exact coplanar vertex grazes
  const eps = 1e-6 * maxHalf;

  // Pass 1: Z-rays
  for (let ix = 0; ix < nx; ix++) {
    const x = ox + (ix + 0.5) * dx + eps;
    for (let iy = 0; iy < ny; iy++) {
      const y = oy + (iy + 0.5) * dy + eps * 1.3;
      rayAxisCrossings(verts, indices, x, y, 0, 1, 2, hits);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const z0 = hits[k]!, z1 = hits[k + 1]!;
        for (let iz = 0; iz < nz; iz++) {
          const z = oz + (iz + 0.5) * dz;
          if (z >= z0 && z <= z1) occZ[idx(ix, iy, iz)] = 1;
        }
      }
    }
  }

  // Pass 2: X-rays
  for (let iy = 0; iy < ny; iy++) {
    const y = oy + (iy + 0.5) * dy + eps * 1.7;
    for (let iz = 0; iz < nz; iz++) {
      const z = oz + (iz + 0.5) * dz + eps * 2.1;
      rayAxisCrossings(verts, indices, y, z, 1, 2, 0, hits);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const x0 = hits[k]!, x1 = hits[k + 1]!;
        for (let ix = 0; ix < nx; ix++) {
          const x = ox + (ix + 0.5) * dx;
          if (x >= x0 && x <= x1) occX[idx(ix, iy, iz)] = 1;
        }
      }
    }
  }

  // Pass 3: Y-rays
  for (let ix = 0; ix < nx; ix++) {
    const x = ox + (ix + 0.5) * dx + eps * 2.3;
    for (let iz = 0; iz < nz; iz++) {
      const z = oz + (iz + 0.5) * dz + eps * 2.9;
      rayAxisCrossings(verts, indices, x, z, 0, 2, 1, hits);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const y0 = hits[k]!, y1 = hits[k + 1]!;
        for (let iy = 0; iy < ny; iy++) {
          const y = oy + (iy + 0.5) * dy;
          if (y >= y0 && y <= y1) occY[idx(ix, iy, iz)] = 1;
        }
      }
    }
  }

  // Majority vote across all 3 axes eliminates single-axis grazing artifacts cleanly
  const occ = new Uint8Array(total);
  let occupiedCount = 0;
  for (let i = 0; i < total; i++) {
    if (occX[i]! + occY[i]! + occZ[i]! >= 2) {
      occ[i] = 1;
      occupiedCount++;
    }
  }
  if (occupiedCount === 0) return null;

  // Greedy 3D cuboid merging
  const visited = new Uint8Array(total);
  const boxes: DecomposedBox[] = [];
  let boxesVolumeM3 = 0;

  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const start = idx(ix, iy, iz);
        if (!occ[start] || visited[start]) continue;

        let ex = ix + 1;
        while (ex < nx && occ[idx(ex, iy, iz)] && !visited[idx(ex, iy, iz)]) ex++;

        let ey = iy + 1;
        outerY: while (ey < ny) {
          for (let x = ix; x < ex; x++) {
            if (!occ[idx(x, ey, iz)] || visited[idx(x, ey, iz)]) break outerY;
          }
          ey++;
        }

        let ez = iz + 1;
        outerZ: while (ez < nz) {
          for (let y = iy; y < ey; y++) {
            for (let x = ix; x < ex; x++) {
              if (!occ[idx(x, y, ez)] || visited[idx(x, y, ez)]) break outerZ;
            }
          }
          ez++;
        }

        for (let z = iz; z < ez; z++) {
          for (let y = iy; y < ey; y++) {
            for (let x = ix; x < ex; x++) {
              visited[idx(x, y, z)] = 1;
            }
          }
        }

        const hx = 0.5 * (ex - ix) * dx;
        const hy = 0.5 * (ey - iy) * dy;
        const hz = 0.5 * (ez - iz) * dz;
        const cx = ox + (ix + ex) * 0.5 * dx;
        const cy = oy + (iy + ey) * 0.5 * dy;
        const cz = oz + (iz + ez) * 0.5 * dz;
        boxes.push({ center: [cx, cy, cz], half: [hx, hy, hz] });
        boxesVolumeM3 += 8 * hx * hy * hz;
      }
    }
  }

  if (boxes.length === 0) return null;
  const meshVolumeM3 = Math.abs(signedMeshVolumeM3(verts, indices));
  return { boxes, meshVolumeM3, boxesVolumeM3 };
}
