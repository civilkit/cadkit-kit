// The Wire mesh panel over the viewport and what the app gives it.
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { app, bodyRowsFor, controller, platform, refreshMeshes, store } from '../appContext';
import { splitBodies } from '../bodies';
import { refMeshBodies } from '../meshes/meshExport';
import { meshesOf, meshRecFromArrays, nextMeshId, MESH_KEY } from '../meshes/meshDoc';
import { t } from '../i18n';
import { useSignals } from '../useSignals';
import { DOC_KEY } from './settings';
import { wireMeshOpen } from './state';
import { WireMeshPanel, type MeshHost } from './WireMeshPanel';
import { sub, unit, type V3 } from './surface';

const appHost = (): MeshHost => ({
  bodies: () => {
    const d = controller.document();
    const own = splitBodies(controller.bodyFaces() ?? controller.bodyMesh(), bodyRowsFor(false), d?.name || 'Part', true);
    return [...own, ...refMeshBodies(meshesOf(d))].filter((b) => b.positions.length >= 9);
  },
  key: () => `${controller.documentId}|${controller.bodyFaces()?.positions.length ?? 0}|${controller.bodyBox()?.max.join()}|${meshesOf(controller.document()).length}`,
  load: () => (controller.document() as unknown as Record<string, unknown> | null)?.[DOC_KEY],
  store: (s) => controller.setDocExtra(DOC_KEY, s),
  view: () => {
    const cam = app.viewport?.cameraState();
    return { toViewer: cam ? unit(sub(cam.pos as V3, cam.target as V3)) : [0, -1, 0], up: app.viewport?.getUpAxis() === 'z' ? [0, 0, 1] : [0, 1, 0] };
  },
  overlay: (lines) => app.viewport?.setContinuity(lines, { width: 2, depthTest: true }),
  pick: (found) => app.viewport?.setPickIntercept(found ? (_name, point) => found(point) : null),
  save: (name, data, mime) => void platform.saveFile(name, data, mime),
  openSvg: () => platform.openFile({ accept: ['.svg'] }),
  edges: () => {
    const cages = (controller.document()?.features ?? []).filter((f) => f.type === 'subd' && f.suppressed !== true) as unknown as Array<{ cage?: { points?: V3[]; faces?: number[][] } }>;
    const out: V3[][] = [], seen = new Set<string>();
    cages.forEach((f, n) => {
      for (const face of f.cage?.faces ?? []) face.forEach((a, i) => {
        const b = face[(i + 1) % face.length]!, k = `${n}:${Math.min(a, b)},${Math.max(a, b)}`;
        if (!seen.has(k)) { seen.add(k); out.push([f.cage!.points![a]!, f.cage!.points![b]!]); }
      });
    });
    return out.length ? out : controller.bodyEdges().flatMap((e) => (e.pts && e.pts.length > 1 ? [e.pts as V3[]] : []));
  },
  addMesh: (name, mesh) => {
    const have = meshesOf(controller.document());
    const rec = meshRecFromArrays(mesh, { id: nextMeshId(have), name, unit: 'mm', watertight: true, color: '#8d9299' });
    void controller.setUndoableExtra(MESH_KEY, [...have, rec]);
    refreshMeshes(true);
    store.notify(t('wireMesh.added', { name }), 'success');
  },
  close: () => { wireMeshOpen.value = false; },
});

/** Nothing while closed; `left` is where the editor card sits. */
export function WireMeshSlot({ left }: { left: number }): JSX.Element | null {
  useSignals(() => { void wireMeshOpen.value; });
  const [host] = useState(appHost);
  return wireMeshOpen.value ? <div class="editor-card" data-testid="editor-card" style={{ left }}><WireMeshPanel key={controller.documentId} host={host} /></div> : null;
}
