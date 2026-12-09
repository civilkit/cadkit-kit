// What a Python CAD import says: one calm notice per import (info, a short headline) and, behind its Details link, the import notes
// (what is not drawn, grouped by verb with the lines, and the importer's notes). Amber only for a real problem: a part that could not be
// built, or more than SKIP_WARN_SHARE of the steps left out. Pure: no DOM, no kernel.

type Tr = (key: string, params?: Record<string, string | number>) => string;

/** More than this share of the steps left out makes the notice a warning (5 %). */
export const SKIP_WARN_SHARE = 0.05;
/** Lines named per group in the notes before "and n more". */
export const LINES_NAMED = 5;

/** One entry of the importer's `skipped` list, read back: `line 23: displace() was not made ... (3 times)` or `Label: reason` (a part of an assembly). */
export interface SkipEntry { line?: number; label?: string; verb?: string; message: string; times: number }

const VERB = /^(\w+)\(\)/;
export function parseSkip(s: string): SkipEntry {
  const m = /^line (\d+): (.*)$/.exec(s) ?? /^([^:]+): (.*)$/.exec(s);
  const head = m?.[1], rest = m ? m[2] : s;
  const times = Number(/\((\d+) times\b/.exec(rest)?.[1] ?? 1);
  const message = rest.replace(/ \(\d+ times[^)]*\)$/, '').replace(/ \([\d.]+ \w+\)$/, '');
  const verb = VERB.exec(message)?.[1];
  const out: SkipEntry = { message, times };
  if (head !== undefined && /^\d+$/.test(head) && s.startsWith('line ')) out.line = Number(head); else if (head !== undefined) out.label = head;
  if (verb) out.verb = verb;
  return out;
}

/** A part of an assembly that was not built at all (not one verb of it dropped). */
export const isFailedPart = (e: SkipEntry): boolean => e.label !== undefined && !e.verb;

/** The verbs the notes word in plain terms; any other skip keeps the importer's own words. */
const WORDED: Record<string, string> = { displace: 'files.pycad.report.verb.displace', bend: 'files.pycad.report.verb.bend', scale: 'files.pycad.report.verb.scale' };

export interface SkipGroup { verb: string | null; text: string; count: number; lines: number[]; labels: string[] }

/** The left-out steps grouped by verb (a failed part stays on its own), the largest group first. */
export function groupSkips(skipped: readonly string[], tr: Tr): SkipGroup[] {
  const groups = new Map<string, SkipGroup>();
  for (const s of skipped) {
    const e = parseSkip(s);
    if (isFailedPart(e)) { groups.set('part:' + e.label, { verb: null, text: tr('files.pycad.report.partFailed', { name: e.label!, why: e.message }), count: 1, lines: [], labels: [e.label!] }); continue; }
    const key = e.verb ? 'verb:' + e.verb : 'msg:' + e.message;
    let g = groups.get(key);
    if (!g) {
      const text = e.verb && WORDED[e.verb] ? tr(WORDED[e.verb])
        : e.verb && /could not combine/.test(e.message) ? tr('files.pycad.report.verb.combine', { verb: e.verb })
        : e.message;
      g = { verb: e.verb ?? null, text, count: 0, lines: [], labels: [] };
      groups.set(key, g);
    }
    g.count += e.times;
    if (e.line !== undefined && !g.lines.includes(e.line)) g.lines.push(e.line);
    if (e.label !== undefined && !g.labels.includes(e.label)) g.labels.push(e.label);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

/** Where a group happens, for the notes: "lines 23, 45 and 2 more" or "in Deck, Rail". */
export function groupWhere(g: SkipGroup, tr: Tr): string {
  const ls = [...g.lines].sort((a, b) => a - b);
  const bits: string[] = [];
  if (ls.length) bits.push(tr(ls.length > 1 ? 'files.pycad.report.lines' : 'files.pycad.report.line', { lines: ls.slice(0, LINES_NAMED).join(', ') }) + (ls.length > LINES_NAMED ? ' ' + tr('files.pycad.report.more', { n: ls.length - LINES_NAMED }) : ''));
  if (g.labels.length && g.verb) bits.push(tr('files.pycad.report.inParts', { parts: g.labels.slice(0, LINES_NAMED).join(', ') }));
  return bits.join('; ');
}

export interface PyImportFacts { name: string; parts: number; bodies: number; built: number; skipped: readonly string[] }
export interface PyImportNotice { level: 'info' | 'warn'; text: string; problem: 'none' | 'gaps' | 'parts' }

/** The one notice of an import: info with a short headline, a calm clause when details are left out, amber only for a real problem. */
export function pyImportNotice(f: PyImportFacts, tr: Tr): PyImportNotice {
  const entries = f.skipped.map(parseSkip);
  const failed = entries.filter(isFailedPart).length;
  const total = f.built + f.skipped.length;
  const share = total ? f.skipped.length / total : 0;
  const head = f.parts > 1 ? tr('files.pycad.toast.parts', { name: f.name, parts: f.parts, bodies: f.bodies })
    : tr(f.bodies === 1 ? 'files.pycad.toast.body' : 'files.pycad.toast.bodies', { name: f.name, bodies: f.bodies });
  if (failed) return { level: 'warn', problem: 'parts', text: `${head} ${tr(failed === 1 ? 'files.pycad.toast.partFailed' : 'files.pycad.toast.partsFailed', { n: failed })}` };
  if (share > SKIP_WARN_SHARE) return { level: 'warn', problem: 'gaps', text: `${head} ${tr('files.pycad.toast.gaps', { skipped: f.skipped.length, total })}` };
  return { level: 'info', problem: 'none', text: f.skipped.length ? `${head} ${tr('files.pycad.toast.details')}` : head };
}
