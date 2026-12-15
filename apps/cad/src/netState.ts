// The Control net command's state: on or off and what the panel says. Viewer-only like the other analysis state: never saved in the part.
import { signal } from '@preact/signals-core';

export interface NetView {
  /** `hint`: no single face is picked; `busy`: asking the kernel; `ok`: the net is shown; `refused`: the kernel has no net for the face (`text` says why) */
  state: 'hint' | 'busy' | 'ok' | 'refused';
  text?: string;
  /** net size and degree, and how far a fitted net is from the face (null for an exact one) */
  size?: [number, number];
  degree?: [number, number];
  fitDeviation?: number | null;
  /** a point has been moved (the picture is not the face any more) */
  moved?: boolean;
  /** samples with no curvature value (grey) */
  gaps?: number;
  /** a drag is under way (the coarse grid is shown) */
  dragging?: boolean;
}
export const EMPTY_NET: NetView = { state: 'hint' };

export function createNetStore() {
  const on = signal(false);
  const view = signal<NetView>(EMPTY_NET);
  /** raised by "Put the points back": the net is read again */
  const reset = signal(0);
  return {
    on, view, reset,
    toggle() { on.value = !on.value; if (!on.value) view.value = EMPTY_NET; },
    close() { on.value = false; view.value = EMPTY_NET; },
    putBack() { reset.value++; },
  };
}
export type NetStore = ReturnType<typeof createNetStore>;
