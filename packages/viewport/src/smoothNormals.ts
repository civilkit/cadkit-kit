// Display-side smoothing of flat-shaded triangles: a corner whose normal is just its triangle's own face normal (a flat strip of a
// curved surface that the kernel meshed as separate planar faces, e.g. the blade of a lever) gets the area-weighted average of the
// face normals of the triangles that touch the same point and lie within `creaseDeg` of it. Real creases (angle above the threshold)
// stay hard. Corners that already carry a smooth kernel normal are left alone. Positions, triangle order and face ranges do not
// change, so picking and face grouping are unaffected.
export function smoothNormals(positions: Float32Array, normals: Float32Array, creaseDeg = 30): Float32Array {
  const nTri = Math.floor(positions.length / 9);
  const out = new Float32Array(normals);
  if (nTri === 0) return out;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = positions[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const eps = diag * 1e-6;
  const fn = new Float32Array(nTri * 3);   // unit face normals
  const area = new Float32Array(nTri);
  for (let t = 0; t < nTri; t++) {
    const o = t * 9;
    const ax = positions[o + 3] - positions[o], ay = positions[o + 4] - positions[o + 1], az = positions[o + 5] - positions[o + 2];
    const bx = positions[o + 6] - positions[o], by = positions[o + 7] - positions[o + 1], bz = positions[o + 8] - positions[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const l = Math.hypot(x, y, z);
    area[t] = l / 2;
    if (l > 0) { fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; }
  }
  const cell = new Map<string, number[]>();   // welded position -> corners (3 * tri + k)
  for (let c = 0; c < nTri * 3; c++) {
    const p = c * 3;
    const key = Math.round(positions[p] / eps) + ',' + Math.round(positions[p + 1] / eps) + ',' + Math.round(positions[p + 2] / eps);
    const l = cell.get(key);
    if (l) l.push(c); else cell.set(key, [c]);
  }
  const cosT = Math.cos((creaseDeg * Math.PI) / 180);
  for (const corners of cell.values()) {
    if (corners.length < 2) continue;
    for (const c of corners) {
      const t = Math.floor(c / 3);
      if (area[t] === 0) continue;
      const n = c * 3;
      // only a corner that is flat: its stored normal is the triangle's own
      if (normals[n] * fn[t * 3] + normals[n + 1] * fn[t * 3 + 1] + normals[n + 2] * fn[t * 3 + 2] < 0.9999) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const d of corners) {
        const u = Math.floor(d / 3);
        if (area[u] === 0) continue;
        if (fn[t * 3] * fn[u * 3] + fn[t * 3 + 1] * fn[u * 3 + 1] + fn[t * 3 + 2] * fn[u * 3 + 2] < cosT) continue;
        sx += fn[u * 3] * area[u]; sy += fn[u * 3 + 1] * area[u]; sz += fn[u * 3 + 2] * area[u];
      }
      const l = Math.hypot(sx, sy, sz);
      if (l > 0) { out[n] = sx / l; out[n + 1] = sy / l; out[n + 2] = sz / l; }
    }
  }
  return out;
}
