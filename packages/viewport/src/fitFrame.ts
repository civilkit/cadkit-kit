// Where to put the camera so that a set of points fills the view: the exact perspective fit, not a sphere around their box.
import * as THREE from 'three';
import { fitLimit, type SafeInsets } from './safeArea';
import { viewDirection, type UpAxis } from './camerarig';
import { offPolePose, snapPose, type ViewPose } from './viewnav';

/** How much of the free area a fitted part spans on its tighter side. */
const FIT_FILL = 0.9;

type V3 = readonly [number, number, number];

/**
 * The camera distance from `c` along the view, and the sideways shift (`x` along `right`, `y` along `up`), that put every point inside the half angles
 * whose tangents are `tx` and `ty`, with the outermost ones on the edge and the picture centred. `fwd` points from the camera into the scene.
 * Each list is flat x, y, z triples. Null when there are no points.
 */
export function fitFrame(lists: ReadonlyArray<ArrayLike<number>>, c: V3, right: V3, up: V3, fwd: V3, tx: number, ty: number): { dist: number; x: number; y: number } | null {
  let l = -Infinity, r = -Infinity, b = -Infinity, t = -Infinity;
  for (const p of lists) {
    for (let i = 0; i + 2 < p.length; i += 3) {
      const dx = p[i]! - c[0], dy = p[i + 1]! - c[1], dz = p[i + 2]! - c[2];
      const x = dx * right[0] + dy * right[1] + dz * right[2], y = dx * up[0] + dy * up[1] + dz * up[2], z = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      r = Math.max(r, x - tx * z); l = Math.max(l, -x - tx * z);
      t = Math.max(t, y - ty * z); b = Math.max(b, -y - ty * z);
    }
  }
  if (!(r > -Infinity)) return null;
  const dist = Math.max((l + r) / (2 * tx), (b + t) / (2 * ty));
  return { dist, x: centred(lists, c, right, fwd, dist, (r - l) / 2), y: centred(lists, c, up, fwd, dist, (t - b) / 2) };
}

/** The shift along `axis` that leaves equal room on both sides ON SCREEN at this distance (nearer points spread wider, so the tight fit's own shift
 *  is only right on the tight axis). Newton on a piecewise linear function: a few passes. */
function centred(lists: ReadonlyArray<ArrayLike<number>>, c: V3, axis: V3, fwd: V3, dist: number, from: number): number {
  let s = from;
  for (let pass = 0; pass < 8; pass++) {
    let hi = -Infinity, lo = Infinity, wHi = 1, wLo = 1;
    for (const p of lists) {
      for (let i = 0; i + 2 < p.length; i += 3) {
        const dx = p[i]! - c[0], dy = p[i + 1]! - c[1], dz = p[i + 2]! - c[2];
        const w = dist + dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
        if (!(w > 0)) continue;
        const q = (dx * axis[0] + dy * axis[1] + dz * axis[2] - s) / w;
        if (q > hi) { hi = q; wHi = w; }
        if (q < lo) { lo = q; wLo = w; }
      }
    }
    const step = hi > -Infinity ? (hi + lo) / (1 / wHi + 1 / wLo) : 0;
    s += step;
    if (Math.abs(step) <= 1e-9 * dist) break;
  }
  return s;
}

/** The eight corners of a box, as flat triples. */
export function boxCorners(b: { min: number[]; max: number[] }): number[] {
  const out: number[] = [];
  for (let i = 0; i < 8; i++) out.push((i & 1 ? b.max : b.min)[0]!, (i & 2 ? b.max : b.min)[1]!, (i & 4 ? b.max : b.min)[2]!);
  return out;
}

/** What Fit keeps in view: the body's vertices (its box corners when there is no mesh to read, as while a motion pose moves the parts) and the box of the reference meshes. */
export function drawnPoints(mesh: THREE.Mesh | null, box: { min: number[]; max: number[] } | null | undefined, meshFrame: { min: number[]; max: number[] } | null | undefined): ArrayLike<number>[] {
  const drawn = mesh?.geometry.getAttribute('position')?.array as ArrayLike<number> | undefined;
  const body = drawn?.length ? drawn : box ? boxCorners(box) : null;
  return [...(body ? [body] : []), ...(meshFrame ? [boxCorners(meshFrame)] : [])];
}

/**
 * The orbit target and camera position that fit `points` into the part of the canvas the panels leave free, looking the same way (`toCamera` runs from the
 * target to the camera). With no points (a sketch, nothing drawn) the sphere of radius `r` around `c` is framed with room around it.
 */
export function fitCamera(camera: THREE.PerspectiveCamera, c: THREE.Vector3, r: number, toCamera: THREE.Vector3, insets: SafeInsets,
  host: { clientWidth: number; clientHeight: number }, points: ReadonlyArray<ArrayLike<number>>): { target: THREE.Vector3; position: THREE.Vector3 } {
  const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), half = (camera.fov * Math.PI) / 360;
  const dir = toCamera.lengthSq() < 1e-9 ? new THREE.Vector3(1, 0.8, 1) : toCamera;
  dir.normalize();
  const target = c.clone();
  let dist = (r * 1.2) / (fitLimit(insets, w, h) * Math.sin(half));
  const right = new THREE.Vector3().crossVectors(camera.up, dir);
  if (points.length && right.lengthSq() > 1e-12) {
    right.normalize();
    const up = new THREE.Vector3().crossVectors(dir, right);
    const perPx = (Math.tan(half) * FIT_FILL) / h;   // tangent of the half angle per free pixel, halved
    const f = fitFrame(points, c.toArray(), right.toArray(), up.toArray(), [-dir.x, -dir.y, -dir.z],
      perPx * Math.max(1, w - insets.left - insets.right), perPx * Math.max(1, h - insets.top - insets.bottom));
    if (f) { dist = Math.max(f.dist, r * 1e-3); target.addScaledVector(right, f.x).addScaledVector(up, f.y); }
  }
  return { target, position: target.clone().addScaledVector(dir, dist) };
}

/** The isometric pose that shows all of `points`, with its target and distance. Null when there is nothing to frame. */
export function homeFit(camera: THREE.PerspectiveCamera, upAxis: UpAxis, c: THREE.Vector3, r: number, insets: SafeInsets,
  host: { clientWidth: number; clientHeight: number }, points: ReadonlyArray<ArrayLike<number>>): { pose: ViewPose; target: THREE.Vector3; dist: number } | null {
  if (!points.length) return null;
  const pose = offPolePose(snapPose(viewDirection('iso', upAxis), upAxis), upAxis), up = camera.up.clone();
  camera.up.set(...pose.up);   // the fit measures across and up the screen it is going to
  const at = fitCamera(camera, c, r, new THREE.Vector3(...pose.dir), insets, host, points);
  camera.up.copy(up);
  return { pose, target: at.target, dist: at.position.distanceTo(at.target) };
}
