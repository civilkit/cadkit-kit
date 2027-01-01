// Small pictures of the parts for the grid, drawn one after the other in plain code: no second 3D view is needed, and it goes on in a tab that is not on screen.
import { renderSnapshot } from '@kit/snapshot';
import type { ViewBody, Viewport } from '@kit/viewport';

/** The look of a part in the large view. */
export function dress(vp: Viewport): void {
  vp.setLighting('studio', 0.75, true);
  vp.setNavigation({ upAxis: 'z' });
  vp.setLook({ style: 'shadedEdges', ghostOpacity: 0.4, appearance: { color: '#8fa9c4', material: 'plastic' } });
}

const background = (): [number, number, number] => (document.documentElement.dataset.theme === 'dark' ? [29, 38, 48] : [226, 232, 239]);
let line: Promise<unknown> = Promise.resolve();
/** A picture as an address for an <img>; null when it cannot be drawn. */
export function pictureOf(body: ViewBody): Promise<string | null> {
  const job = line.then(async () => {
    await new Promise((r) => { setTimeout(r); }); // the page answers between two pictures
    const { png } = await renderSnapshot({ mesh: body.mesh as never, edges: body.edges as never, box: body.box as never }, { view: 'iso', up: 'z', size: { width: 400, height: 300 }, background: background() });
    return URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' }));
  }).catch(() => null);
  line = job;
  return job;
}
