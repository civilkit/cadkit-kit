// The notices after a SolidCraft import for the notes on its rows, one per kind, each saying what the notes are about (see ScNoteKind).
import { noteKind, type ScNoteKind, type ScRow } from '@kit/solidcraft';

type T = (key: string, params?: Record<string, string | number>) => string;

/**
 * A dropped sketch constraint, a cut that could remove a whole body, cylinders moved 0.01 mm off a face (each named: a change of the geometry),
 * bodies moved by assembly transfers, and any other note (shown in its own words): one line each, only for kinds present.
 */
export function importNoteLines(t: T, name: string, rows: ScRow[]): string[] {
  const of = (kind: ScNoteKind) => rows.flatMap((x) => (x.notes ?? []).filter((nt) => noteKind(nt) === kind).map((note) => ({ row: x.name, note })));
  const more = (n: number) => (n > 1 ? ` (and ${n - 1} more)` : '');
  const out: string[] = [];
  const constraints = of('constraint'), cuts = of('wholeCut'), nudged = of('nudged'), other = of('other');
  if (constraints.length) out.push(t('files.solidcraft.notes', { name, count: constraints.length }));
  if (cuts.length) out.push(t('files.solidcraft.wholeCuts', { name, count: cuts.length, first: cuts[0].row, more: more(cuts.length) }));
  if (nudged.length) out.push(t('files.solidcraft.nudged', { name, count: nudged.length, list: nudged.map((x) => `${x.row} (${x.note.split(' (their axes)')[0].replace(/^moved /, '')})`).join('; ') }));
  const moved = rows.reduce((a, r) => a + (r.moved ?? 0), 0);
  if (moved) out.push(t('files.solidcraft.transfers', { name, count: moved }));
  if (other.length) out.push(t('files.solidcraft.otherNotes', { name, count: other.length, first: `${other[0].row}: ${other[0].note}.`, more: more(other.length) }));
  return out;
}
