// A finished pull as one undo step. The session has no operation for the part's variables, so a pull that changes one goes in as whole
// document fields (docFields.ts); everything else is ordinary edit operations.
import type { EditOp } from '@ck/session';
import type { PartJson, PullPlan } from '@kit/live-view';
import type { DocPatch } from '../docFields';
import { patchOf } from './row';

export type PullEdit = { ops: EditOp[] } | { patch: DocPatch };

export function editOf(before: PartJson, plan: PullPlan, d: number): PullEdit {
  const ops = (plan.opsAt?.(d) ?? []) as Array<EditOp | { op: 'variables' }>;
  if (!ops.some((o) => o.op === 'variables')) return { ops: ops as EditOp[] };
  const after = plan.docAt(d);
  return { patch: { variables: after.variables ?? [], ...patchOf(before, after) } };
}
