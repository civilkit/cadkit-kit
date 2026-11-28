// The history of a document as a script: running it in the Script tab rebuilds the same tree. Every feature keeps its id, so the names later features give to
// faces and edges ("F2.C1") still point at the same things. Sketches go in through sketchFeature (points, entities, constraints), every other feature
// through feature() as its own JSON; the document's variables come first, so a parameter that was linked to one stays linked.

type Json = Record<string, unknown>;
export interface HistoryDoc { name?: string; features: Json[]; variables?: Array<{ name: string; expr: string }> }
export interface HistoryScript { text: string; /** features the script language cannot carry (listed as comments at the top) */ skipped: string[] }

/** Feature types `feature()` does not take (a sketch has its own call; the rest would fail the kernel's type list). */
const NOT_RAW = new Set<string>([]);

const js = (v: unknown, pad: string): string => JSON.stringify(v, null, 2).replace(/\n/g, '\n' + pad);
const quote = (s: string): string => JSON.stringify(s);

export function historyScript(doc: HistoryDoc): HistoryScript {
  const skipped: string[] = [];
  const steps: string[] = [];
  for (const f of doc.features) {
    const id = String(f.id ?? '?');
    if (NOT_RAW.has(String(f.type))) { skipped.push(`${id} ${String(f.type)}`); continue; }
    if (f.type === 'sketch') {
      const { type: _t, ...rest } = f;
      steps.push(`  .sketchFeature('front', ${js(rest, '  ')})`);   // the plane in the JSON wins over the 'front' placeholder
    } else {
      steps.push(`  .feature(${js(f, '  ')})`);
    }
  }
  const vars = doc.variables ?? [];
  const lines: string[] = [];
  lines.push(`// ${doc.name ?? 'Part'}: the history of the document as a script. Run it in the Script tab to rebuild the same feature tree.`);
  lines.push('// Every feature keeps its id, so faces and edges named by later features still match. Sketch constraints are kept as they are.');
  if (skipped.length) { lines.push('// Not carried over (the script language cannot express them):'); for (const s of skipped) lines.push(`//   ${s}`); }
  lines.push('');
  if (vars.length) lines.push(`variables({ ${vars.map((v) => `${/^[A-Za-z_]\w*$/.test(v.name) ? v.name : quote(v.name)}: ${/^-?\d+(\.\d+)?$/.test(v.expr) ? v.expr : quote(v.expr)}`).join(', ')} });`, '');
  lines.push(`part(${quote(doc.name ?? 'Part')})`);
  lines.push(...steps);
  lines[lines.length - 1] += ';';
  return { text: lines.join('\n') + '\n', skipped };
}
