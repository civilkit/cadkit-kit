// The difference between the features a Python CAD program built last time and this time, as the kernel's edit operations
// (replace / add / remove), so that a rerun after an edit hands the kernel only what changed and it rebuilds from the first
// changed feature on, not the whole part. Features are matched by id: the importer numbers them in program order (F1, F2 ...),
// so a change near the end of the program is a few operations and one near the start, which renumbers what follows, is a
// replacement of the features after it (the kernel still keeps everything before the first change).

export type Feat = Record<string, unknown> & { id?: string };
export type PartEdit =
  | { op: 'add'; feature: Feat; index?: number }
  | { op: 'remove'; id: string }
  | { op: 'replace'; id: string; feature: Feat };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export interface FeatureDiff { ops: PartEdit[]; /** features before the first change, which the kernel keeps as built */ kept: number; changed: number }

/** The operations that turn `before` into `after` (both in feature order). Empty when nothing changed. */
export function diffFeatures(before: Feat[], after: Feat[]): FeatureDiff {
  let kept = 0;
  while (kept < before.length && kept < after.length && same(before[kept], after[kept])) kept++;
  if (kept === before.length && kept === after.length) return { ops: [], kept, changed: 0 };
  const ops: PartEdit[] = [];
  const oldTail = before.slice(kept), newTail = after.slice(kept);
  const n = Math.min(oldTail.length, newTail.length);
  let i = 0;
  // the same id at the same place: one replacement (anything from the first differing id on is removed and added again)
  for (; i < n && oldTail[i].id === newTail[i].id; i++) if (!same(oldTail[i], newTail[i])) ops.push({ op: 'replace', id: String(oldTail[i].id), feature: newTail[i] });
  for (let j = oldTail.length - 1; j >= i; j--) ops.push({ op: 'remove', id: String(oldTail[j].id) });
  // everything from here on is appended in order (no index: the kernel checks an index against the document as it was before the batch)
  for (let j = i; j < newTail.length; j++) ops.push({ op: 'add', feature: newTail[j] });
  return { ops, kept, changed: ops.length };
}
