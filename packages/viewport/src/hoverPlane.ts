// The temporary sheet a plane list in an editor lights while an option is under the pointer or the keyboard.
import * as THREE from 'three';
import { planeOutlines } from './layers';
import { REF_PLANES, planeSheet, type RefPlaneId } from './refplanes';

export type HoverPlaneRef = { kind: 'std' | 'feature'; id: string };

/** The four corners of the Plane feature `id` among the last body's planes. */
export function hoverQuad(planes: ReadonlyArray<{ id: string }> | undefined, id: string, scale: number): number[][] | undefined {
  const item = (planes ?? []).find((x) => x.id === id);
  return item ? (planeOutlines([item] as never, scale)[0]?.quad as number[][] | undefined) : undefined;
}

/** Draws the pointed-at plane whatever the planes layer or the plane feature's own visibility says. `std` ids light the reference-plane
 *  sheets (`drawStd`, null restores what was shown); a Plane feature gets the sheet the active plane uses, over `quadOf` (its frame from the
 *  document, hidden or not). */
export class HoverPlane {
  std: RefPlaneId | null = null;
  obj: THREE.Group | null = null;
  constructor(private readonly scene: () => THREE.Scene, private readonly drawStd: (std: RefPlaneId | null) => void, private readonly quadOf: (id: string) => number[][] | undefined) {}

  set(ref: HoverPlaneRef | null): void {
    const std = ref?.kind === 'std' && (REF_PLANES as string[]).includes(ref.id) ? (ref.id as RefPlaneId) : null;
    this.dispose();
    if (std !== this.std) { this.std = std; this.drawStd(std); }
    if (ref?.kind !== 'feature') return;
    const quad = this.quadOf(ref.id);
    if (!quad || quad.length < 4) return;
    this.obj = planeSheet(quad, 0xe0801a, 0.3, true);
    this.scene().add(this.obj);
  }

  dispose(): void {
    const g = this.obj;
    if (!g) return;
    this.scene().remove(g);
    g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    this.obj = null;
  }
}
