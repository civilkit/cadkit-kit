// Python CAD (Sand3D-style) import: parse the program text (never run it) and build a ck-part. See interpret.ts.
import { interpret, type Report } from './interpret';
import { parse, looksLikePyCad } from './parser';
import { PyError } from './ast';

export { looksLikePyCad, parse, PyError };
export type { Report };
export interface PyCadResult { part: Record<string, unknown>; report: Report }

/** Build a part from Python CAD program text. Throws PyError (plain words, with a line) when the text is not the supported Python subset. */
export function importPyCad(text: string, fileName = 'python cad'): PyCadResult {
  const name = fileName.replace(/\.py$/i, '').replace(/[\\/]/g, '').trim() || 'python cad';
  return interpret(parse(text), name);
}

/** The plain-text import report: what was built, what was skipped and why, notes. */
export function reportText(r: Report): string {
  const out: string[] = [];
  out.push(`Built (${r.built.length}):`, ...r.built.slice(0, 60).map((l) => `  ${l}`));
  if (r.skipped.length) out.push('', `Skipped (${r.skipped.length}):`, ...r.skipped.map((l) => `  ${l}`));
  if (r.notes.length) out.push('', 'Notes:', ...r.notes.map((l) => `  ${l}`));
  return out.join('\n');
}
