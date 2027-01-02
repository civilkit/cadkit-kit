// Ties the Stress panel to the running app: the body, the selection and the view.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { app, controller, feaStore, hlNames, store } from '../appContext';
import { allMaterials } from '../materials';
import { viewportContentRev } from '../startContent';
import { takeFacePicking } from '../facePicking';
import { FeaPanel } from './FeaPanel';
import { surfaceOf } from './feaSurface';
import type { FeaSurface } from './types';
import { featureTitle } from './feaMarks';
import { composePicture, type PictureSpec } from './resultPicture';

async function savePicture(spec: PictureSpec & { name: string }): Promise<boolean> {
  try {
    const view = app.viewport, shot = view && (await view.captureFrame());
    const at = view?.dom.getBoundingClientRect();
    const blob = shot && at ? await composePicture(shot, at, spec) : null;
    if (!blob) return false;
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = spec.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return true;
  } catch { return false; }
}

const autoPickOn = (): boolean => { try { return localStorage.getItem('cad.autopick') !== '0'; } catch { return true; } };

export function FeaHost(p: { doc: PartDoc | null; partKey: string; left: number }): JSX.Element {
  const faces = controller.bodyFaces()?.faceIds ?? [];
  // an edit of the model makes the result out of date; a change of looks or names does not
  const shape = useMemo(() => JSON.stringify([p.doc?.features, (p.doc as { variables?: unknown } | null)?.variables, controller.rollbackCount()]), [p.doc, controller.rollbackCount()]);
  useEffect(() => { feaStore.sync(p.partKey, shape); }, [p.partKey, shape]);
  useEffect(() => () => feaStore.endPicking(), []);   // a sketch opening must not leave clicks going to the hidden panel
  // the body's triangles, for face names and the marks; fetched only while the panel is open
  const open = feaStore.state.value.open, solid = controller.bodyBox() !== null;
  const [surface, setSurface] = useState<FeaSurface | null>(null);
  useEffect(() => {
    let live = true;
    setSurface(null);
    if (open && solid) void surfaceOf(controller, 'normal').then((s) => { if (live) setSurface(s); }, () => {});
    return () => { live = false; };
  }, [open, solid, p.partKey, shape, viewportContentRev.value]);   // the rebuilt body can arrive after the document has changed
  return (
    <FeaPanel surface={surface} featureName={(face) => featureTitle(p.doc as never, face)}
      view={controller.rollbackCount() !== null ? undefined : { project: (at, normal) => app.viewport?.projectToClient(at as [number, number, number], normal as [number, number, number] | undefined) ?? null, onFrame: (fn) => app.viewport?.onFrame(fn) ?? (() => {}) }}   // no marks while rolled back: the faces are another body's
      left={p.left} store={feaStore} materials={allMaterials()} partMaterial={p.doc?.material} hasSolid={controller.bodyBox() !== null} up={app.viewport?.getUpAxis()}
      selected={store.selection.value.filter((n) => faces.includes(n))}
      onSelectedTaken={() => store.select([])}
      takePicking={() => takeFacePicking(store, app.viewport, autoPickOn())}
      highlight={(f) => app.viewport?.setHighlight(f ?? hlNames())}
      show={(m) => app.viewport?.setCagePreview(m)} savePicture={savePicture} />
  );
}
