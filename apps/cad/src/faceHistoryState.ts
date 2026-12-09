// The face history dots: on or off, and the popover that is open. Viewer-only: never saved in the part.
import { signal } from '@preact/signals-core';

export interface OpenHistory { face: string; /** where the popover hangs, client pixels */ x: number; y: number }

export function createFaceHistoryStore() {
  const on = signal(false);
  const open = signal<OpenHistory | null>(null);
  return {
    on, open,
    toggle() { on.value = !on.value; if (!on.value) open.value = null; },
    show(face: string, x: number, y: number) { open.value = { face, x, y }; },
    close() { if (open.value) open.value = null; },
  };
}
export type FaceHistoryStore = ReturnType<typeof createFaceHistoryStore>;
