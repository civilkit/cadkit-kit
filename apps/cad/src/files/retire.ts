// A stored session that is being given up (Start new, or Restore once its parts are open): its parts go into the versions first, so that
// File > Recover versions still has them, and only then is the slot cleared.
import { clearAutosave, sessionParts, type Autosave } from './autosave';
import type { createSnapshots } from './snapshots';
import type { KV } from './storage';

/** False, with the slot left in place, when the versions could not take every part. */
export async function retireSlot(kv: KV | null, snapshots: ReturnType<typeof createSnapshots>, a: Autosave): Promise<boolean> {
  const parts = sessionParts(a);
  for (const p of parts) await snapshots.note(p.doc, p.name, 'drop');
  const have = new Set((await snapshots.list()).map((s) => JSON.stringify(s.doc)));
  const worth = (d: unknown) => { const x = d as { features?: unknown[]; meshes?: unknown[] }; return !!x.features?.length || !!x.meshes?.length; };
  if (!parts.every((p) => !worth(p.doc) || have.has(JSON.stringify(p.doc)))) return false;
  clearAutosave(kv, a.key);
  return true;
}
