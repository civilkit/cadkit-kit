// Overlaps that are meant (a press fit, a wire sunk into its pad): the interference check remembers the pair and lists it apart from the clashes.
// Kept in the document as `allowedOverlaps: [{a, b, volume}]`, `a` and `b` the keys of the two bodies or component instances.
export interface OverlapMark { a: string; b: string; volume: number }
export const MARKS_KEY = 'allowedOverlaps';

export function readMarks(doc: unknown): OverlapMark[] {
  const raw = (doc as { allowedOverlaps?: unknown } | null)?.allowedOverlaps;
  return Array.isArray(raw) ? raw.filter((m): m is OverlapMark => !!m && typeof m.a === 'string' && typeof m.b === 'string' && typeof m.volume === 'number') : [];
}

const same = (m: OverlapMark, a: string, b: string): boolean => (m.a === a && m.b === b) || (m.a === b && m.b === a);
export const markOf = (marks: readonly OverlapMark[], a: string, b: string): OverlapMark | undefined => marks.find((m) => same(m, a, b));

/** An overlap that has grown past what was accepted (by more than 5 %) is a clash again. */
export const isIntended = (marks: readonly OverlapMark[], a: string, b: string, volume: number): boolean => {
  const m = markOf(marks, a, b);
  return !!m && Math.abs(volume) <= Math.abs(m.volume) * 1.05 + 1e-3;
};

export const withMark = (marks: readonly OverlapMark[], a: string, b: string, volume: number): OverlapMark[] => [...marks.filter((m) => !same(m, a, b)), { a, b, volume: +Math.abs(volume).toFixed(4) }];
export const withoutMark = (marks: readonly OverlapMark[], a: string, b: string): OverlapMark[] | null => { const left = marks.filter((m) => !same(m, a, b)); return left.length ? left : null; };
