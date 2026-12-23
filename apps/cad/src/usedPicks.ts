// A fillet, chamfer or shell replaces the edges and faces picked for it. Left selected, the rebuild reports them as a lost selection, which
// reads as something going wrong: let go of them before committing, and take them back when the commit is refused.
import type { createStore } from '@kit/store';

const CONSUMES = new Set(['fillet', 'chamfer', 'shell']);

export async function withoutUsedPicks<R extends { ok: boolean }>(store: ReturnType<typeof createStore>, type: unknown, commit: () => Promise<R>): Promise<R> {
  if (!CONSUMES.has(String(type))) return commit();
  const had = store.selection.value;
  store.select([]);
  const r = await commit();
  if (!r.ok) store.select(had);
  return r;
}
