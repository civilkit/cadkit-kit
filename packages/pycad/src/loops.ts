// Shapes of closed loops of points, for the importer's wires.
/** whether the points of a closed loop lie in one plane (the kernel joins the two halves of a flat ring; a ring that winds through space fails there) */
export function flatLoop(pts: ArrayLike<ArrayLike<number>>): boolean {
  const p0 = pts[0], n = pts.length;
  let nx = 0, ny = 0, nz = 0, size = 0;
  for (let i = 1; i + 1 < n; i++) {
    const ax = pts[i][0] - p0[0], ay = pts[i][1] - p0[1], az = pts[i][2] - p0[2], bx = pts[i + 1][0] - p0[0], by = pts[i + 1][1] - p0[1], bz = pts[i + 1][2] - p0[2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, m = Math.hypot(cx, cy, cz);
    if (m > size) { size = m; nx = cx / m; ny = cy / m; nz = cz / m; }
  }
  if (!(size > 1e-9)) return true;
  let ext = 0;
  for (let i = 1; i < n; i++) ext = Math.max(ext, Math.hypot(pts[i][0] - p0[0], pts[i][1] - p0[1], pts[i][2] - p0[2]));
  for (let i = 1; i < n; i++) if (Math.abs((pts[i][0] - p0[0]) * nx + (pts[i][1] - p0[1]) * ny + (pts[i][2] - p0[2]) * nz) > 1e-6 * Math.max(1, ext)) return false;
  // a loop that crosses itself (a figure of eight) is not a ring either: the halves would cut through each other
  const ux = size > 0 ? (Math.abs(nx) < 0.9 ? [1, 0, 0] : [0, 1, 0]) : [1, 0, 0];
  const vx = [ny * ux[2] - nz * ux[1], nz * ux[0] - nx * ux[2], nx * ux[1] - ny * ux[0]];
  const uu = [vx[1] * nz - vx[2] * ny, vx[2] * nx - vx[0] * nz, vx[0] * ny - vx[1] * nx];
  const q = Array.from({ length: n }, (_, i): [number, number] => [(pts[i][0] - p0[0]) * uu[0] + (pts[i][1] - p0[1]) * uu[1] + (pts[i][2] - p0[2]) * uu[2], (pts[i][0] - p0[0]) * vx[0] + (pts[i][1] - p0[1]) * vx[1] + (pts[i][2] - p0[2]) * vx[2]]);
  const side = (a: [number, number], b: [number, number], c: [number, number]): number => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = q[i], b = q[(i + 1) % n], c = q[j], d = q[(j + 1) % n];
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return false;
  }
  return true;
}
