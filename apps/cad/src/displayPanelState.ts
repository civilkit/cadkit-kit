// Exactly one of the rail's popups is open at a time: the view menu, the Layers flyout or the Display panel. One value, so they cannot get out of sync:
// opening one closes the rest, its own button toggles it, Escape and a click on empty viewport space close it.
import { signal } from '@preact/signals';

export type RailPopup = 'menu' | 'layers' | 'display';
export const railPopup = signal<RailPopup | null>(null);
/** Open `p` (closing whatever else is open), or close it when it is the one open. */
export const toggleRailPopup = (p: RailPopup): void => { railPopup.value = railPopup.peek() === p ? null : p; };
export const closeRailPopup = (p?: RailPopup): void => { if (!p || railPopup.peek() === p) railPopup.value = null; };

/** Whether the Display panel is open: a view of `railPopup`, kept with the signal shape (value, peek, subscribe) the ribbon command, the viewport and the panel already use. */
export const displayPanel = {
  get value(): boolean { return railPopup.value === 'display'; },
  set value(open: boolean) { if (open) railPopup.value = 'display'; else closeRailPopup('display'); },
  peek(): boolean { return railPopup.peek() === 'display'; },
  subscribe(fn: (open: boolean) => void): () => void {
    let prev: boolean | undefined;
    return railPopup.subscribe((p) => { const now = p === 'display'; if (now !== prev) { prev = now; fn(now); } });
  },
};
export const toggleDisplayPanel = (): void => { toggleRailPopup('display'); };
