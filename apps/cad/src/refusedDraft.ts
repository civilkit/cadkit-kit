// A first try the kernel refused is kept as a suppressed draft in its own editor, where it can be fixed. The try may carry sketch
// edits it depends on (a revolve adding its axis line): those are kept with it.
import type { EditOp } from '@ck/session';

/** The edit that keeps `ops` as a draft: earlier `replace` ops as they are, the last `add` suppressed. Null when the try is not of that shape or of a kind with an editor to fix it in. */
export function draftOps(ops: EditOp[], draftable: ReadonlySet<string>): EditOp[] | null {
  const last = ops[ops.length - 1];
  if (!last || last.op !== 'add' || !ops.slice(0, -1).every((o) => o.op === 'replace')) return null;
  const f = last.feature as Record<string, unknown>;
  if (!draftable.has(String(f.type))) return null;
  return [...ops.slice(0, -1), { op: 'add', feature: { ...f, suppressed: true, draftNew: true } as never }];
}
