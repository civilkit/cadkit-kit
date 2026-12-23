// What a click in the model gives the mate slot being picked: a face, or the round face behind a clicked rim where an axis is wanted.
import { cylinderOfFace } from '../threadData';
import type { MateKindDef, MateRef, RefKey } from './mateKinds';

type Edge = { key?: string; faces?: string[]; pts?: number[][] };
export type Picked = { ref: string } | { why: 'face' | 'round' };

const wantsAxis = (slot: MateRef): boolean => slot.label === 'axis' || slot.label === 'pin';

/** The last thing selected, as this slot can use it; null with nothing selected. */
export function mateRefOf(selection: readonly string[], faces: ReadonlySet<string>, edges: readonly Edge[], slot: MateRef): Picked | null {
  const name = selection[selection.length - 1];
  if (!name) return null;
  if (faces.has(name)) return { ref: name };
  if (!wantsAxis(slot)) return { why: 'face' };
  const edge = edges.find((e) => e.key === name);
  const round = edge?.faces?.find((f) => cylinderOfFace(f, edges as Edge[] as never) !== null);
  return round ? { ref: round } : { why: 'round' };
}

const needed = (k: MateKindDef): MateRef[] => k.refs.filter((r) => !r.optional && r.accept.includes('face'));
export const nextEmptySlot = (k: MateKindDef, refs: Partial<Record<RefKey, string>>): RefKey | null => needed(k).find((r) => !refs[r.key])?.key ?? null;
export const isComplete = (k: MateKindDef, refs: Partial<Record<RefKey, string>>): boolean => needed(k).length > 0 && needed(k).every((r) => !!refs[r.key]);
