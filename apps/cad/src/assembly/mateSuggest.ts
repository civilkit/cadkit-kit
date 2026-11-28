// Suggested mates after two picks (F07): which mate kinds fit a pair of faces, best first. Only kinds the kernel solves and whose two references are faces;
// the full list stays in the mate panel. Pure: it goes by what the two faces are (plane or cylinder) and not by how the parts happen to lie now: parts that are
// still to be put together are rarely square to each other, and the mate is what squares them.
import type { FaceKind } from '../select/model';
import { mateKind } from './mateKinds';

/** Mate kind ids for two faces, best first (at most `max`). */
export function suggestMates(a: FaceKind, b: FaceKind, max = 5): string[] {
  let out: string[];
  if (a.type === 'plane' && b.type === 'plane') out = ['coincident', 'parallel', 'distance', 'perpendicular', 'angle'];
  else if (a.type === 'cylinder' && b.type === 'cylinder') out = ['concentric', 'hinge', 'tangent', 'distance', 'gear'];
  else if (a.type === 'other' || b.type === 'other') out = ['coincident', 'distance', 'tangent', 'lock'];
  else out = ['tangent', 'coincident', 'distance', 'perpendicular', 'parallel'];   // a plane against a cylinder
  return out.filter((id, i) => out.indexOf(id) === i && !!mateKind(id) && !mateKind(id)!.pending).slice(0, max);
}

/** Why a suggested mate would be refused before it is tried: the two faces already have a mate between them (any kind), or the two parts are locked together.
 * Returns the reason key for every kind that is blocked; the kernel's own check stays the last word, this only spares the obvious refusal. */
export function blockedMates(features: ReadonlyArray<{ type?: string; kind?: string; a?: unknown; b?: unknown }>, a: string, b: string, kinds: string[], sameParts: (x: string, y: string) => boolean): Record<string, string> {
  const mates = features.filter((f) => f.type === 'mate');
  const same = mates.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
  const locked = mates.some((m) => m.kind === 'lock' && typeof m.a === 'string' && typeof m.b === 'string' && sameParts(m.a, a) && sameParts(m.b, b) || (m.kind === 'lock' && typeof m.a === 'string' && typeof m.b === 'string' && sameParts(m.a, b) && sameParts(m.b, a)));
  const out: Record<string, string> = {};
  for (const k of kinds) {
    if (same) out[k] = 'asm.mate.blocked.same';
    else if (locked) out[k] = 'asm.mate.blocked.locked';
  }
  return out;
}
