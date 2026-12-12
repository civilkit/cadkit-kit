#!/usr/bin/env node
// REPORT.md for a tools/sw_batch_convert.mjs run: one row per input file (latest record of each), counts per outcome, the assemblies.
//   node tools/sw_batch_report.mjs <out folder>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
const recs = new Map();
for (const l of readFileSync(join(out, 'convert_log.jsonl'), 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(l); recs.set(r.file, r); }
const rows = [...recs.values()];
const LABEL = {
  'history-complete': 'ckpart, history complete',
  'history-partial': 'ckpart, history partial (rest kept as imported body)',
  body: 'ckpart as single imported body + step',
  'body-surface': 'ckpart as surface body (no solid) + step',
  'step-only': 'step only',
  'assembly-complete': 'assembly ckpart, all parts placed',
  'assembly-partial': 'assembly ckpart, some parts missing',
  failed: 'failed',
  timeout: 'failed (timeout)',
};
const label = (op, k) => (op === 'stp' && k === 'body' ? 'ckpart as single imported body (input is already STEP)' : LABEL[k] ?? k);
const mb = (n) => (n / 1e6).toFixed(n < 1e6 ? 2 : 1) + ' MB';
const verified = (r) => {
  if (r.op === 'asm') return r.check ? (r.check.ok && !r.check.errors ? `regen ok${r.check.volume && r.expectedVolume ? `, vol ${(100 * r.check.volume / r.expectedVolume).toFixed(1)} % of parts sum` : ''}` : `regen: ${r.check.errors} errors`) : '';
  const v = [];
  if (r.check) v.push(r.check.ok && !r.check.errors ? (r.volumeAgrees === null ? 'reload ok (surface)' : r.volumeAgrees ? 'reload ok, vol within 0.5 %' : 'reload ok, VOLUME DIFFERS') : `reload: ${r.check.errors} errors`);
  if (r.step) v.push(r.step.bytes > 0 && r.step.isStep ? `step ${mb(r.step.bytes)} reads back${r.step.volumeAgrees === false ? ' (VOLUME DIFFERS)' : ''}` : 'STEP EMPTY');
  return v.join('; ');
};
const detail = (r) => {
  if (r.op === 'asm') return `${r.placed}/${r.instances} instances placed, ${r.distinctParts} distinct parts${r.missingParts?.length ? `; missing: ${r.missingParts.join(', ')}` : ''}${r.suppressedSkipped ? `; ${r.suppressedSkipped} suppressed skipped` : ''}${r.reason ? '; ' + r.reason : ''}`;
  if (r.outcome?.startsWith('history')) {
    const h = r.historyInfo ?? {};
    return `${h.rebuilt} features rebuilt${h.remainder ? `; body from "${h.remainder.from}": ${h.remainder.reason}` : ''}${h.close ? `; close not exact (${h.close.gap})` : ''}`;
  }
  return (r.why ?? r.reason ?? '').slice(0, 220);
};
const order = ['part', 'stp', 'asm'];
rows.sort((a, b) => order.indexOf(a.op) - order.indexOf(b.op) || a.file.localeCompare(b.file));
const count = (op) => { const c = {}; for (const r of rows.filter((x) => x.op === op)) c[r.outcome] = (c[r.outcome] ?? 0) + 1; return c; };
let md = `# SolidWorks conversion\n\nInput folder read only. App import logic (files/sldprtImport.ts).\nOutput: \`ckpart/\` (opens in CivilKit CAD) and \`step/\`. Every ckpart was read back from disk and regenerated; every step was read back.\n\n## Counts\n\n`;
for (const op of order) {
  const c = count(op), n = rows.filter((r) => r.op === op).length;
  md += `**${op === 'part' ? 'Parts (.sldprt)' : op === 'stp' ? 'STEP inputs' : 'Assemblies (.sldasm)'}: ${n}**\n\n`;
  for (const [k, v] of Object.entries(c).sort((a, b) => b[1] - a[1])) md += `- ${label(op, k)}: ${v}\n`;
  md += '\n';
}
md += `## Files\n\n| file | output | detail | check | size | time |\n|---|---|---|---|---|---|\n`;
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
for (const r of rows) md += `| ${esc(r.file)} | ${esc(label(r.op, r.outcome))} | ${esc(detail(r))} | ${esc(verified(r))} | ${r.ckpartBytes ? mb(r.ckpartBytes) : ''} | ${(r.ms / 1000).toFixed(0)} s |\n`;
const notes = join(out, '.report-notes.md');
if (existsSync(notes)) md = md.replace('## Files', readFileSync(notes, 'utf8').trim() + '\n\n## Files');
writeFileSync(join(out, 'REPORT.md'), md);
console.log(md.split('## Files')[0]);
