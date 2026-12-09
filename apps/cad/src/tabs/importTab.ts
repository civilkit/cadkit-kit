/** Where a finished import goes: the part is loaded into the active tab, so it must be the tab that began the import. */
export type ImportTarget = 'here' | 'switch' | 'closed';

/** `here`: the origin tab is the active one. `switch`: it is open but another tab is active (go back to it first). `closed`: it is gone (drop the result, never load it into another tab). */
export function importTarget(origin: number, active: number, open: (id: number) => boolean): ImportTarget {
  if (origin === active) return 'here';
  return open(origin) ? 'switch' : 'closed';
}

/** Which tab shows the import (spinner on its chip, the Opening card): only the one that began it. */
export const importShownIn = (origin: number, active: number): boolean => origin === active;

/**
 * While a finished import is being loaded into its tab, the part exists only in that tab's live state: switching to another tab, adding one
 * or closing the active one then parks a half-loaded document and the part lands in no tab. Those three wait until the load is done.
 * (Before the load starts the user is free to switch: the import goes back to its tab, see importTarget.)
 */
export function tabChangeBlocked(loading: boolean, op: 'switch' | 'add' | 'close', target: number, active: number): boolean {
  if (!loading) return false;
  if (op === 'add') return true;
  return op === 'switch' ? target !== active : target === active;
}
