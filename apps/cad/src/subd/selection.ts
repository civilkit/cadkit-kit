// The selection of the Edit SubD mode as plain data and pure updates: what a click on the cage does (replace, or add with Shift), and the
// clean-up after an edit changed the cage (the numbers of points and faces can change, so a stale selection is dropped).
import type { CageEdge, CageHit, CageMode } from '@kit/viewport';
import type { CageSelection } from './edit';

export const EMPTY: CageSelection = { points: [], edges: [], faces: [] };
const sameEdge = (a: CageEdge, b: CageEdge): boolean => (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);
const toggle = <T,>(list: readonly T[], x: T, same: (a: T, b: T) => boolean, additive: boolean): T[] => {
  const has = list.some((y) => same(y, x));
  if (!additive) return has && list.length === 1 ? [] : [x];
  return has ? list.filter((y) => !same(y, x)) : [...list, x];
};
const eq = (a: number, b: number): boolean => a === b;

/** A click on the cage: a plain click picks only that one (a second click on a lone pick clears it), Shift adds or removes it. */
export function pick(sel: CageSelection, hit: CageHit | null, additive: boolean): CageSelection {
  if (!hit) return additive ? sel : EMPTY;
  if (hit.kind === 'point') return { points: toggle(sel.points ?? [], hit.index, eq, additive), edges: additive ? sel.edges ?? [] : [], faces: additive ? sel.faces ?? [] : [] };
  if (hit.kind === 'edge') return { points: additive ? sel.points ?? [] : [], edges: toggle(sel.edges ?? [], hit.edge, sameEdge, additive), faces: additive ? sel.faces ?? [] : [] };
  return { points: additive ? sel.points ?? [] : [], edges: additive ? sel.edges ?? [] : [], faces: toggle(sel.faces ?? [], hit.index, eq, additive) };
}

/** Keep only what still exists in a cage of `points` points and `faces` faces. */
export function prune(sel: CageSelection, points: number, faces: number): CageSelection {
  return {
    points: (sel.points ?? []).filter((i) => i < points),
    edges: (sel.edges ?? []).filter((e) => e[0] < points && e[1] < points),
    faces: (sel.faces ?? []).filter((i) => i < faces),
  };
}

export const count = (sel: CageSelection): number => (sel.points?.length ?? 0) + (sel.edges?.length ?? 0) + (sel.faces?.length ?? 0);
/** The picks of other kinds are dropped when the pick mode changes. */
export const forMode = (sel: CageSelection, mode: CageMode): CageSelection =>
  mode === 'point' ? { ...EMPTY, points: sel.points ?? [] } : mode === 'edge' ? { ...EMPTY, edges: sel.edges ?? [] } : { ...EMPTY, faces: sel.faces ?? [] };
