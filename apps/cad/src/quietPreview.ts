// A preview that shows nothing: would these edits build? It takes its turn with the controller's live preview (`previewInflight`),
// because the session drops the older of two previews, and a dropped one answers "ok" without having built anything.
import type { EditOp, Session } from '@ck/session';

export interface PreviewSlot { previewInflight: Promise<void> | null; session: Pick<Session, 'preview'> | { preview(ops: EditOp[]): Promise<{ ok: boolean; errors?: unknown[] }> } | null }

export async function quietPreview(slot: PreviewSlot, ops: EditOp[]): Promise<{ ok: boolean; errors?: unknown[] }> {
  while (slot.previewInflight) await slot.previewInflight;
  if (!slot.session) return { ok: false };
  const run = slot.session.preview(ops);
  const mine: Promise<void> = run.then(() => {}, () => {}).then(() => { if (slot.previewInflight === mine) slot.previewInflight = null; });
  slot.previewInflight = mine;
  const r = await run;
  await mine;
  return { ok: r.ok, errors: r.errors };
}
