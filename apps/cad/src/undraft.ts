// `draftNew` marks a refused first try that is kept, suppressed, in its editor. Brought back from the tree instead, it is an ordinary
// feature: the flag goes with the unsuppress, or the kernel warns about a field it does not know.
import type { EditOp } from '@ck/session';

// (`set` to null would leave the field in the document, so the feature is replaced without it.)
export function undraft(doc: { features?: unknown[] } | null | undefined, ops: EditOp[]): EditOp[] {
  const drafts = new Map(((doc?.features ?? []) as Array<Record<string, unknown>>).filter((f) => f.draftNew).map((f) => [f.id as string, f]));
  if (!ops.some((o) => o.op === 'set' && o.path === 'suppressed' && !o.value && drafts.has(o.id))) return ops;
  return ops.map((o): EditOp => {
    if (o.op !== 'set' || o.path !== 'suppressed' || o.value || !drafts.has(o.id)) return o;
    const { draftNew: _d, suppressed: _s, ...feature } = drafts.get(o.id)!;
    return { op: 'replace', id: o.id, feature };
  });
}
