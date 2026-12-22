// Reference meshes made in code for the shrinkwrap clips (not a clip: record.mjs only loads NN-name.mjs files): closed, watertight triangle
// meshes from a superellipsoid with a raised top, returned as the document's mesh record (doc.meshes, see apps/cad/src/meshes/meshDoc.ts).
// Z is up; millimetres. Nothing here comes from a real part or a scan.

const sgnPow = (v, m) => Math.sign(v) * Math.abs(v) ** m;

/** A closed superellipsoid mesh: half sizes a (x), b (y), c (z), squareness e1 (vertical) and e2 (plan); `shapeZ(x, y, z)` reshapes the height. */
export function superMesh({ a, b, c, e1, e2, nTheta = 96, nPhi = 48, shapeZ = (x, y, z) => z }) {
  const verts = [];
  const tris = [];
  verts.push([0, 0, shapeZ(0, 0, -c)]);                     // bottom pole
  for (let j = 1; j < nPhi; j++) {
    const phi = -Math.PI / 2 + (Math.PI * j) / nPhi;
    for (let i = 0; i < nTheta; i++) {
      const th = (2 * Math.PI * i) / nTheta;
      const cp = sgnPow(Math.cos(phi), e1);
      const x = a * cp * sgnPow(Math.cos(th), e2);
      const y = b * cp * sgnPow(Math.sin(th), e2);
      const z = c * sgnPow(Math.sin(phi), e1);
      verts.push([x, y, shapeZ(x, y, z)]);
    }
  }
  verts.push([0, 0, shapeZ(0, 0, c)]);                       // top pole
  const top = verts.length - 1;
  const ring = (j, i) => 1 + (j - 1) * nTheta + (i % nTheta);
  for (let i = 0; i < nTheta; i++) tris.push([0, ring(1, i + 1), ring(1, i)]);
  for (let j = 1; j < nPhi - 1; j++) for (let i = 0; i < nTheta; i++) {
    tris.push([ring(j, i), ring(j, i + 1), ring(j + 1, i + 1)]);
    tris.push([ring(j, i), ring(j + 1, i + 1), ring(j + 1, i)]);
  }
  for (let i = 0; i < nTheta; i++) tris.push([top, ring(nPhi - 1, i), ring(nPhi - 1, i + 1)]);
  return { verts, tris };
}

/** The mesh record of a document from vertices and triangles. */
export function meshRecord(id, name, { verts, tris }, extra = {}) {
  const v = new Float32Array(verts.flat());
  const i = new Uint32Array(tris.flat());
  let h = 0x811c9dc5;
  for (const x of new Uint32Array(v.buffer)) h = Math.imul(h ^ x, 0x01000193);
  return {
    id, name, visible: true, opacity: 1, color: '#c9b8a6', wire: false, unit: 'mm', pos: [0, 0, 0], rot: [0, 0, 0], scale: 1,
    tris: tris.length, verts: verts.length, watertight: true, sig: `${tris.length}:${verts.length}:${(h >>> 0).toString(16)}`,
    v: Buffer.from(v.buffer).toString('base64'), i: Buffer.from(i.buffer).toString('base64'), ...extra,
  };
}

/** A toy car body: 220 x 90 mm, a lower bonnet and boot, a raised cabin a little behind the middle, flat-ish underneath, 6 mm off the ground. */
export const podMesh = () => superMesh({
  a: 110, b: 45, c: 30, e1: 0.5, e2: 0.35,
  shapeZ: (x, y, z) => {
    const cabin = Math.exp(-(((x - 12) / 42) ** 2));
    const nose = 0.78 + 0.12 * ((x + 110) / 220);
    return (z > 0 ? z * (nose + 0.72 * cabin) : z * 0.55) + 22.5;
  },
});

/** A pebble, 120 x 70 mm, flat underneath with a hump toward the back, resting on the ground. */
export const pebbleMesh = () => superMesh({
  a: 60, b: 35, c: 22, e1: 0.8, e2: 0.75, nTheta: 80, nPhi: 40,
  shapeZ: (x, y, z) => (z > 0 ? z * (0.9 + 0.55 * Math.exp(-(((x + 14) / 30) ** 2))) : z * 0.3) + 6.6,
});

/** A closed all-quad box cage (the shape the app's shrinkwrap starts from: apps/cad/src/subd/shrinkwrap.ts buildQuadBoxCage), outward winding. */
export function quadBoxCage(min, max, nx, ny, nz) {
  const lin = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const xs = lin(min[0], max[0], nx), ys = lin(min[1], max[1], ny), zs = lin(min[2], max[2], nz);
  const map = new Map(), points = [];
  const pt = (ix, iy, iz) => { const k = `${ix},${iy},${iz}`; let id = map.get(k); if (id === undefined) { id = points.length; map.set(k, id); points.push([xs[ix], ys[iy], zs[iz]]); } return id; };
  const faces = [];
  for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) faces.push([pt(ix, iy, nz), pt(ix + 1, iy, nz), pt(ix + 1, iy + 1, nz), pt(ix, iy + 1, nz)]);
  for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) faces.push([pt(ix, iy, 0), pt(ix, iy + 1, 0), pt(ix + 1, iy + 1, 0), pt(ix + 1, iy, 0)]);
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) faces.push([pt(ix, ny, iz), pt(ix, ny, iz + 1), pt(ix + 1, ny, iz + 1), pt(ix + 1, ny, iz)]);
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) faces.push([pt(ix, 0, iz), pt(ix + 1, 0, iz), pt(ix + 1, 0, iz + 1), pt(ix, 0, iz + 1)]);
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) faces.push([pt(nx, iy, iz), pt(nx, iy + 1, iz), pt(nx, iy + 1, iz + 1), pt(nx, iy, iz + 1)]);
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) faces.push([pt(0, iy, iz), pt(0, iy, iz + 1), pt(0, iy + 1, iz + 1), pt(0, iy + 1, iz)]);
  return { points, faces };
}

/** A closed all-quad cage in the shape of a motorcycle petrol tank (nose at -x, tail at +x, sitting on z = 0): a box cage pulled
 *  into a rounded block, narrow at the nose and full width at the tail, a raised hump behind the nose, sloping down to the seat,
 *  a flat belly, and a shallow dent in each side behind the middle for the rider's knees. Lengths in mm. */
export function tankCage(nx = 6, ny = 4, nz = 4, L = 440, W = 250, H = 240) {
  const c = quadBoxCage([-1, -1, -1], [1, 1, 1], nx, ny, nz);
  const points = c.points.map(([x, y, z]) => {
    const inf = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)), l2 = Math.hypot(x, y, z);
    const k = 1 - 0.5 * (1 - inf / l2);                        // the corners are pulled in, the middle of each face stays out
    let [px, py, pz] = [x * k, y * k, z * k];
    const t = (px + 1) / 2;                                    // 0 at the nose, 1 at the tail
    py *= 0.28 + 0.72 * Math.pow(t, 0.8);                     // narrow nose, full width towards the tail
    py *= 1 - 0.2 * Math.exp(-(((t - 0.7) / 0.18) ** 2) - (((pz + 0.1) / 0.45) ** 2));   // the knee dents
    if (pz > 0) pz *= 1 - 0.46 * t + 0.34 * Math.exp(-(((t - 0.3) / 0.2) ** 2));          // sloping top with a hump behind the nose
    else pz *= 0.36 + 0.26 * t;                                 // belly, higher at the nose
    return [px * L / 2, py * W / 2, (pz + 1) * H / 2 * 0.8 + 6];
  });
  return { points, faces: c.faces };
}
