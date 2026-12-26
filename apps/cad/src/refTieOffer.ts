// When a redrawn sketch is refused because a later feature lost a face or edge, ask the kernel what it may have become.
import { signal } from '@preact/signals';
import type { EditOp } from '@ck/session';
import { applyOpsLocal } from './threadData';
import { tiesOf, type Tie } from './refTies';

type Doc = { features: unknown[] };
type Kernel = { request(m: Record<string, unknown>): Promise<{ ok?: boolean; result?: unknown }> };

/** `ops` is the refused batch; `candidate` the part it would have made, which the choices are written into. */
export const tieOffer = signal<{ ops: EditOp[]; ties: Tie[]; candidate: { features: Array<Record<string, unknown>> } } | null>(null);

const LOST = new Set(['missingReference', 'missingEdge', 'missingAxis']);

/** True when the question was put: the caller then keeps its own refusal notice to itself. */
export async function offerTies(kernel: Kernel | null, doc: Doc, ops: ReadonlyArray<EditOp>, errors: ReadonlyArray<[string, { code: string }]> | undefined): Promise<boolean> {
  tieOffer.value = null;
  const redraws = ops.some((o) => o.op === 'replace' && (o.feature as { type?: string }).type === 'sketch');
  if (!kernel || !redraws || !errors?.some(([, e]) => LOST.has(e.code))) return false;
  const features = applyOpsLocal(doc.features as Array<Record<string, unknown>>, ops as EditOp[]) as Array<Record<string, unknown>> | null;
  if (!features) return false;
  const candidate = { ...doc, features };
  const reply = await kernel.request({ type: 'refDiff', base: doc, part: candidate }).catch(() => null);
  const ties = tiesOf((reply?.result as { warnings?: Parameters<typeof tiesOf>[0] } | undefined)?.warnings ?? []);
  if (!ties.length) return false;
  tieOffer.value = { ops: [...ops], ties, candidate };
  return true;
}
