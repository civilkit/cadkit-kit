// The preview of a Python CAD import: the rough picture the importer makes without the kernel (packages/pycad/src/preview.ts), put on screen
// through the cached-view channel (controller.load with `cached`) while the kernel builds the exact solids behind it.
import { signal } from '@preact/signals-core';
import type { PyCadPreview } from '@kit/pycad';
import type { ViewData } from './viewCache';

/** More bodies than this in a Python CAD import: the preview is shown first (unless switched off). */
export const PREVIEW_MIN_BODIES = 200;
const PREF_KEY = 'cad.pypreview';

/**
 * Whether an import of `bodies` bodies shows the preview first. The switch: `?pypreview=1` / `?pypreview=0` in the address, else the stored
 * setting `cad.pypreview` ('1' always, '0' never), else on for more than PREVIEW_MIN_BODIES bodies.
 */
export function wantPyPreview(bodies: number, search: string, stored: string | null): boolean {
  const q = new URLSearchParams(search).get('pypreview');
  const pick = q ?? stored;
  if (pick === '1' || pick === 'on') return true;
  if (pick === '0' || pick === 'off') return false;
  return bodies > PREVIEW_MIN_BODIES;
}
export const storedPyPreview = (): string | null => { try { return localStorage.getItem(PREF_KEY); } catch { return null; } };

/** What the status bar says while a preview is up: the file, how much is being built, when it started, and why the exact build failed (then the preview stays). */
export interface PyPreviewState { name: string; bodies: number; parts: number; startedAt: number; failed?: string }
export const pyPreview = signal<PyPreviewState | null>(null);

/**
 * The preview as the view of a part: one mesh in the world, a face per body named after the body's feature (`F12.P`, in an assembly
 * `F1012.P@F3.1`), so the colours the import gave the bodies (faceAppearance `F12.*`) apply to it as they do to the exact faces.
 * No edges, sketches or statuses: those come with the exact build.
 */
export function previewViewData(pv: PyCadPreview): ViewData {
  const positions = new Float32Array(pv.triangles * 9), normals = new Float32Array(pv.triangles * 9), triFace = new Int32Array(pv.triangles);
  const faceIds: string[] = [];
  let t = 0;
  for (const p of pv.parts) {
    const { o, x, y, z } = p.place;
    for (const b of p.bodies) {
      const face = faceIds.push(`${b.id || 'P'}.P${p.id ? `@${p.id}.1` : ''}`) - 1;
      for (let k = b.first; k < b.first + b.count; k++, t++) {
        triFace[t] = face;
        for (let c = 0; c < 3; c++) {
          const v = p.indices[k * 3 + c] * 3, at = t * 9 + c * 3;
          const px = p.positions[v], py = p.positions[v + 1], pz = p.positions[v + 2], nx = p.normals[v], ny = p.normals[v + 1], nz = p.normals[v + 2];
          for (let i = 0; i < 3; i++) { positions[at + i] = o[i] + x[i] * px + y[i] * py + z[i] * pz; normals[at + i] = x[i] * nx + y[i] * ny + z[i] * nz; }
        }
      }
    }
  }
  const mesh = { positions: t === pv.triangles ? positions : positions.slice(0, t * 9), normals: t === pv.triangles ? normals : normals.slice(0, t * 9), triFace: t === pv.triangles ? triFace : triFace.slice(0, t), faceIds };
  return {
    body: { mesh, edges: [], box: { min: [...pv.box.min], max: [...pv.box.max] }, sketches: [], curves: [], planes: [], markers: [] },
    status: [], extras: { threads: [], warnings: [] }, errors: [],
    diag: { roots: [], consequences: [], blockedBy: {}, all: [] },
    limits: [], components: [],
  };
}
