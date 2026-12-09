// Live Python CAD: run the program again after an edit and report what changed against the last run, as edit operations.
import { importPyCad, type PyCadResult } from './index';
import { PyError } from './index';
import { diffFeatures, type Feat, type FeatureDiff } from './diff';

export interface LiveError { line: number; message: string }
export interface LiveRun {
  ok: boolean;
  errors: LiveError[];
  /** the whole part the program builds now (a first run opens this) */
  part?: Record<string, unknown>;
  result?: PyCadResult;
  /** against the features of the last run: the operations to apply in place; null on a first run (nothing to compare with) */
  diff: FeatureDiff | null;
  /** the part's fields other than its features (looks, body names ...), which follow the program on every run */
  extras: Record<string, unknown>;
}

const NOT_EXTRA = new Set(['features', 'format', 'version', 'name', 'script', 'scriptSig', 'scriptLang']);

/** Run `text` (Sand3D style Python). `before`: the features the last run of this part produced (omit for a first run). Errors come back as a list (a syntax or runtime error with its line), never thrown. */
export function runPyCadLive(text: string, name: string, before?: Feat[] | null): LiveRun {
  let result: PyCadResult;
  try { result = importPyCad(text, name); }
  catch (e) {
    const msg = e instanceof PyError ? e.message : e instanceof RangeError ? 'a function calls itself without end, or the program nests too deeply' : e instanceof Error ? e.message : String(e);
    return { ok: false, errors: [{ line: e instanceof PyError ? e.line : 0, message: msg }], diff: null, extras: {} };
  }
  const feats = result.part.features as Feat[];
  if (!feats.length) return { ok: false, errors: [{ line: 0, message: 'nothing in the program could be built with the shapes this app supports yet' }], diff: null, extras: {}, result };
  const extras: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(result.part)) if (!NOT_EXTRA.has(k)) extras[k] = v;
  return { ok: true, errors: [], part: result.part, result, diff: before ? diffFeatures(before, feats) : null, extras };
}
