// The Control net command's state: on or off and what the panel says. Viewer-only like the other analysis state: never saved in the part.
import { signal } from '@preact/signals-core';
import { FREEFORM_DEFAULTS, type FreeformSettings } from './netEdit';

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
  /** the net is the Freeform net with these settings (a moved point can be kept as a Freeform edit); absent: the face's own net */
  freeform?: FreeformSettings;
  /** the face's own net is shown because the Freeform net was refused: the kernel's words */
  ownWhy?: string;
  /** ring points the drag left where they are */
  ringHeld?: boolean;
}
export const EMPTY_NET: NetView = { state: 'hint' };

export function createNetStore() {
  const on = signal(false);
  const view = signal<NetView>(EMPTY_NET);
  /** raised by "Put the points back": the net is read again */
  const reset = signal(0);
  /** the degree and spans of the Freeform net (the card's four fields); a change reads the net again */
  const settings = signal<FreeformSettings>({ ...FREEFORM_DEFAULTS });
  /** set by the hook while a Freeform net has moved points: turns them into a Freeform feature; null otherwise */
  const keeper = signal<null | (() => Promise<boolean>)>(null);
  return {
    on, view, reset, settings, keeper,
    toggle() { on.value = !on.value; if (!on.value) view.value = EMPTY_NET; },
    close() { on.value = false; view.value = EMPTY_NET; },
    putBack() { reset.value++; },
  };
}
export type NetStore = ReturnType<typeof createNetStore>;
