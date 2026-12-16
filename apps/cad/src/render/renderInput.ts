// What the Render dialog is opened with: the GLB of the visible bodies (the same writer as File > Export glTF) and the camera of the view.
import { meshToGlb, type MeshBody } from '@kit/io';
import { withViewportDefaults } from '../bodies';
import { boxOf, type RenderBox, type RenderView } from './renderScene';

export interface RenderInput {
  glb: Uint8Array;
  box: RenderBox;
  triangles: number;
  view: RenderView;
  /** size of the 3D view in CSS pixels, for the "view" aspect */
  viewPx: { width: number; height: number };
  partName: string;
  /** vertices to frame the picture by (flat xyz, millimetres), at most FRAME_POINTS of them */
  points: Float32Array;
}

/** Most vertices handed to the framing (a stride sample beyond this: the outline is then a hair less exact). */
export const FRAME_POINTS = 60_000;

/** The bodies' corner positions, every one up to FRAME_POINTS, else an even sample. */
export function framePoints(bodies: readonly MeshBody[]): Float32Array {
  const total = bodies.reduce((n, b) => n + Math.floor(b.positions.length / 3), 0);
  const step = Math.max(1, Math.ceil(total / FRAME_POINTS));
  const out: number[] = [];
  let k = 0;
  for (const b of bodies) for (let i = 0; i + 2 < b.positions.length; i += 3, k++) if (k % step === 0) out.push(b.positions[i], b.positions[i + 1], b.positions[i + 2]);
  return Float32Array.from(out);
}

/** Null when there is nothing to render. `camera` is the viewport's cameraState() and `up` its up axis. */
export function renderInputOf(
  bodies: readonly MeshBody[],
  camera: { pos: [number, number, number]; target: [number, number, number]; ortho?: boolean; zoom?: number } | null | undefined,
  up: 'y' | 'z',
  viewPx: { width: number; height: number },
  partName: string,
): RenderInput | null {
  const live = bodies.filter((b) => b.positions.length >= 9);
  const box = boxOf(live);
  if (!live.length || !box) return null;
  const glb = meshToGlb(live.map(withViewportDefaults), { name: partName });
  const centre: [number, number, number] = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  // no camera (no viewport): an isometric view from the front right
  const view: RenderView = camera
    ? { pos: camera.pos, target: camera.target, up, ...(camera.ortho ? { ortho: true } : {}), ...(typeof camera.zoom === 'number' ? { zoom: camera.zoom } : {}) }
    : { pos: [centre[0] + 1, centre[1] - 1, centre[2] + 1], target: centre, up: 'z' };
  return { glb: glb.data, box, triangles: glb.triangles, view, viewPx, partName, points: framePoints(live) };
}
