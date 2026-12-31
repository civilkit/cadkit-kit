// Ties the Stress panel to the running app: the body, the selection and the view.
import type { JSX } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { app, controller, feaStore, hlNames, store } from '../appContext';
import { allMaterials } from '../materials';
import { FeaPanel } from './FeaPanel';

const autoPickOn = (): boolean => { try { return localStorage.getItem('cad.autopick') !== '0'; } catch { return true; } };

export function FeaHost(p: { doc: PartDoc | null; partKey: string; left: number }): JSX.Element {
  const faces = controller.bodyFaces()?.faceIds ?? [];
  // an edit of the model makes the result out of date; a change of looks or names does not
  const shape = useMemo(() => JSON.stringify([p.doc?.features, (p.doc as { variables?: unknown } | null)?.variables]), [p.doc]);
  useEffect(() => { feaStore.sync(p.partKey, shape); }, [p.partKey, shape]);
  useEffect(() => () => feaStore.endPicking(), []);   // a sketch opening must not leave clicks going to the hidden panel
  return (
    <FeaPanel left={p.left} store={feaStore} materials={allMaterials()} partMaterial={p.doc?.material} hasSolid={controller.bodyBox() !== null} up={app.viewport?.getUpAxis()}
      selected={store.selection.value.filter((n) => faces.includes(n))}
      onSelectedTaken={() => store.select([])}
      takePicking={() => {
        store.select([]);
        const before = store.mode.value;
        store.mode.value = 'face'; app.viewport?.setPickMode('face'); app.viewport?.setAutoPick(false);   // or a click near an edge takes the edge
        return () => { app.viewport?.setAutoPick(autoPickOn()); store.mode.value = before; app.viewport?.setPickMode(before); };
      }}
      highlight={(f) => app.viewport?.setHighlight(f ?? hlNames())}
      show={(m) => app.viewport?.setCagePreview(m)} />
  );
}
