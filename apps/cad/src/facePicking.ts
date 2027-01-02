// While a panel waits for a click on a face, clicks take faces: with the Auto filter one near an edge would take the edge.
import type { Store } from '@kit/store';
import type { Viewport } from '@kit/viewport';

/** Returns the way back; `autoPick` is what the user's setting goes back to. */
export function takeFacePicking(store: Store, viewport: Viewport | null | undefined, autoPick: boolean): () => void {
  store.select([]);
  const before = store.mode.value;
  store.mode.value = 'face'; viewport?.setPickMode('face'); viewport?.setAutoPick(false);
  return () => { viewport?.setAutoPick(autoPick); store.mode.value = before; viewport?.setPickMode(before); };
}
