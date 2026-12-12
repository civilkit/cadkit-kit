#!/usr/bin/env node
// Sort the programs of a harness run into works/ and not_working/ (copies; the source folder is untouched), and write the per-file results.
//   node tools/simready_sort.mjs <results.jsonl (raw)> <index.json> <source folder> <out folder>
// Clears and refills <out>/works and <out>/not_working only. Writes <out>/results.jsonl (one line per file: status, kind, reasons, sizes, time)
// and a sidecar in each folder (works/_results.jsonl, not_working/_results.jsonl) so the .py files stay as they were.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { classify } from './simready_report.mjs';
const [rawFile, indexFile, src, out] = process.argv.slice(2);
if (!out) { console.error('usage: node tools/simready_sort.mjs <raw results.jsonl> <index.json> <source folder> <out folder>'); process.exit(1); }
const idx = new Map(JSON.parse(readFileSync(indexFile, 'utf8')).map((x) => [x.file, x]));
const rows = readFileSync(rawFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const cl = rows.map((r) => ({ ...r, ...classify(r), family: idx.get(r.file)?.family ?? null, n_joints: idx.get(r.file)?.n_joints ?? 0 }));
for (const d of ['works', 'not_working']) { const p = join(out, d); mkdirSync(p, { recursive: true }); for (const f of readdirSync(p)) rmSync(join(p, f), { force: true }); }
const lines = { works: [], not_working: [] };
const full = [];
for (const r of cl.sort((a, b) => (a.file < b.file ? -1 : 1))) {
  const dir = r.status === 'works' ? 'works' : 'not_working';
  copyFileSync(join(src, r.file), join(out, dir, r.file));
  const slim = { file: r.file, status: r.status, kind: r.kind, family: r.family, n_joints: r.n_joints, nFeatures: r.nFeatures ?? 0, ms: r.ms ?? null, volume: r.volume ?? null, reasons: r.reasons };
  lines[dir].push(JSON.stringify(slim));
  full.push(JSON.stringify({ ...slim, kernelErrors: r.kernelErrors ?? null, firstError: r.firstError ?? null, valid: r.valid ?? null, skipped: r.skipped ?? [], notes: r.notes ?? [] }));
}
writeFileSync(join(out, 'works/_results.jsonl'), lines.works.join('\n') + '\n');
writeFileSync(join(out, 'not_working/_results.jsonl'), lines.not_working.join('\n') + '\n');
writeFileSync(join(out, 'results.jsonl'), full.join('\n') + '\n');
console.log(`works ${lines.works.length}, not_working ${lines.not_working.length}`);
