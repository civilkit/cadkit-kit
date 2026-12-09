// The continuity check's state: on or off, which level is required, the whole-body switch, and what the kernel last said. Viewer-only like the other
// analysis state: never saved in the part.
import { signal } from '@preact/signals-core';
import type { ContEdge, ContPlan, Level, Tolerances } from './continuity';

export interface ContView {
  /** `hint`: nothing usable is selected; `busy`: asking the kernel; `none`: the kernel found no edge for the selection; `ok`: edges to show; `error`: the request failed */
  state: 'hint' | 'busy' | 'none' | 'ok' | 'error';
  kind?: ContPlan['kind']; edges: ContEdge[]; tol: Tolerances | null; required: Level;
}
export const EMPTY_VIEW: ContView = { state: 'hint', edges: [], tol: null, required: 'G2' };

export function createContinuityStore() {
  const on = signal(false);
  const required = signal<Level>('G2');
  const whole = signal(false);
  const view = signal<ContView>(EMPTY_VIEW);
  return {
    on, required, whole, view,
    toggle() { on.value = !on.value; if (!on.value) view.value = EMPTY_VIEW; },
    close() { on.value = false; view.value = EMPTY_VIEW; },
  };
}
export type ContinuityStore = ReturnType<typeof createContinuityStore>;
