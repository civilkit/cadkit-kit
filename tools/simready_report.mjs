#!/usr/bin/env node
// Classify a simready_run results.jsonl and print counts and ranked reasons.
//   node tools/simready_report.mjs <results.jsonl> <index.json> [--md out.md] [--classified out.jsonl]
import { readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
export const norm = (s) => String(s).replace(/^line \d+: /, '').replace(/ \(\d+ times[^)]*\)$/, '').replace(/\d+(\.\d+)?/g, 'N').replace(/"[^"]*"/g, '"…"').replace(/'[^']*'/g, "'…'").slice(0, 140);
/** works / partial / fail, with the reasons. A note counts only when it says geometry was dropped or approximated (BENIGN notes do not). */
const BENIGN = [
  /^split\(\) is made as a cut/,
  /^dent\(\) hollows are cut as balls/,   // volumes match Sand3D within 2% on 24 of 27 programs (the rest fail or differ for other reasons)
  /^station\(\) sections without n are built as ellipses/,   // the documented default of station()
  /^superellipse( station\(\) sections|\(\) outlines) \(n other than/,   // a smooth outline through 24 points: the shape, sampled
  /^each joint adds a [\d.]+ mm "joint pin"/,   // how the app anchors a mate
  /^shell\(open=.*?\) is built as the shape minus its inside/,   // (kit main words it 'shell(open="top" or "bottom") is built ...')
  /^transform\(mirror=\.\.\., x=\.\.\.\) mirrors the shape first/,   // the order Sand3D's transform() uses (the turn-and-move matrix times the mirror)
  /^stroke\(\) of a curve: each side is a smooth outline through points/,   // Sand3D draws the sides through points of the curve too
  /^merge\(\) is made as a join into the first shape/,   // the same outside; overlapping shells fused, as any later boolean on them does
  /^joint [^:]+: .+ moves inside .+, so it is made a part of its own/,
  /^a 3D spline with end tangents is followed through the 12 points a span Sand3D draws it with/,   // the points Sand3D's own spline() gives   // how a live joint is made when the moving piece sits inside its parent group
  /^an? (wire|sweep) along a closed loop is made as two open sweeps joined/,
  /^a wire through points with sharp corners is built as one straight piece between each two points and a ball in each corner, united into one body/,   // one ring body, a seam where the halves meet
  /^offset\(\) of an outline with arcs or splines follows it/,
  /^material '/, /^smooth\(\)/, /^a colour given as a function/, /^a surface that gives light/, /^material\(transmission/,
];
/** the kernel code of the first feature error: inside an inserted part (an assembly) the detail names it ("F1004: missingReference"), else the error's own code */
export function kernelCode(r) {
  const t = r.firstError ?? '';   // (cut at 400 characters by the worker, so read with patterns, not as JSON)
  return /"detail":"(?:F\d+: )?([A-Za-z]+)"/.exec(t)?.[1] ?? /"code":"([A-Za-z]+)"/.exec(t)?.[1] ?? 'error';
}
export function classify(r) {
  const reasons = [];
  if (r.stage === 'timeout') return { status: 'fail', reasons: ['timeout: ' + r.error], kind: 'timeout' };
  if (r.stage === 'crash') return { status: 'fail', reasons: ['crash: ' + r.error], kind: 'crash' };
  if (r.stage === 'read') return { status: 'fail', reasons: ['read: ' + r.error], kind: 'interp' };
  if (r.stage === 'interpret') return { status: 'fail', reasons: (r.skipped?.length ? r.skipped.filter((s) => s !== 'nothing was built') : []).concat(r.error ? [r.error] : []).map((s) => 'import: ' + s), kind: 'interp' };
  if (r.stage === 'kernel') return { status: 'fail', reasons: ['kernel: ' + (r.kernelErrors > 0 ? kernelCode(r) : r.error)], kind: 'kernel' };
  let kind = null;
  if (r.kernelErrors > 0) { reasons.push('kernel: ' + kernelCode(r)); kind = 'kernel'; }
  if (r.requestError) { reasons.push('kernel: ' + r.requestError); kind = 'kernel'; }
  if (!(r.volume > 0)) { reasons.push('kernel: no positive solid volume'); kind = kind ?? 'kernel'; }
  if (kind) return { status: 'fail', reasons, kind };
  for (const s of r.skipped ?? []) reasons.push('import: ' + s);
  for (const n of r.notes ?? []) if (!BENIGN.some((b) => b.test(n))) reasons.push('note: ' + n);
  if (r.valid === false) reasons.push('kernel: solid validation failed: ' + (/"code":"([A-Za-z_]+)"/.exec(r.firstIssue ?? '')?.[1] ?? 'issue'));
  return { status: reasons.length ? 'partial' : 'works', reasons, kind: reasons.length ? (r.valid === false && reasons.length === 1 ? 'kernel' : 'interp') : null };
}
if (process.argv[1].endsWith('simready_report.mjs')) {
  const rows = readFileSync(args[0], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const idx = new Map(JSON.parse(readFileSync(args[1], 'utf8')).map((x) => [x.file, x]));
  const cl = rows.map((r) => ({ ...r, ...classify(r), family: idx.get(r.file)?.family ?? '?', n_joints: idx.get(r.file)?.n_joints ?? 0 }));
  if (opt('classified')) writeFileSync(opt('classified'), cl.map((r) => JSON.stringify({ file: r.file, status: r.status, kind: r.kind, family: r.family, n_joints: r.n_joints, nFeatures: r.nFeatures ?? 0, ms: r.ms ?? null, reasons: r.reasons, volume: r.volume ?? null })).join('\n') + '\n');
  const count = (xs, f) => { const m = new Map(); for (const x of xs) m.set(f(x), (m.get(f(x)) ?? 0) + 1); return m; };
  const st = count(cl, (r) => r.status);
  const out = [];
  out.push(`total ${cl.length}: works ${st.get('works') ?? 0}, partial ${st.get('partial') ?? 0}, fail ${st.get('fail') ?? 0}`);
  const reasonRank = new Map();
  for (const r of cl) for (const x of new Set(r.reasons.map(norm))) { const e = reasonRank.get(x) ?? { n: 0, ex: r.file, only: 0 }; e.n++; if (r.reasons.length === 1) e.only++; reasonRank.set(x, e); }
  out.push('', 'top reasons (files affected; files where it is the only reason):');
  for (const [k, v] of [...reasonRank].sort((a, b) => b[1].n - a[1].n).slice(0, 40)) out.push(`${String(v.n).padStart(5)} ${String(v.only).padStart(5)}  ${k}   [${v.ex}]`);
  console.log(out.join('\n'));
}

/** The markdown report: counts, per family, ranked reasons, the kernel section. `before`: raw rows of an earlier run (optional). */
export function markdown({ rows, before, idx, runInfo }) {
  const cl = (rs) => rs.map((r) => ({ ...r, ...classify(r), family: idx.get(r.file)?.family ?? '?', n_joints: idx.get(r.file)?.n_joints ?? 0 }));
  const A = cl(rows), B = before ? cl(before) : null;
  const cnt = (xs, f) => { const m = new Map(); for (const x of xs) m.set(f(x), (m.get(f(x)) ?? 0) + 1); return m; };
  const S = (xs) => { const m = cnt(xs, (r) => r.status); return ['works', 'partial', 'fail'].map((k) => m.get(k) ?? 0); };
  const sa = S(A), sb = B ? S(B) : null;
  const o = [];
  o.push('# SimReady programs through the app\'s Python import', '');
  o.push(runInfo, '');
  o.push('## What the statuses mean', '');
  o.push('The import is the app\'s own (`importPyCad`, `packages/pycad/src/interpret.ts`); the part it makes is opened in a kernel `Session`, regenerated (`regen`), validated and measured (`facts`).', '');
  o.push('* **works**: the importer skipped nothing and made no note that says geometry was dropped or approximated, the kernel reports no feature errors, validation passes and the volume is above 0.');
  o.push('  Notes that only describe how a documented default or a joint marker is built do not count against it (listed in `BENIGN` in `tools/simready_report.mjs`: station() default ellipse, superellipse/offset sampled as 24 points or short straight pieces, `shell(open=)` worked out from the outline, joint pin marker bodies, split as a cut, material/colour notes). So "works" means "the importer made everything the program asks for and the kernel built it as a valid solid", not "it looks like the NVIDIA asset" (nobody compared shapes).');
  o.push('* **partial**: it builds (no kernel error, volume above 0) but the importer dropped or approximated something (a skipped statement, a part left out, a joint not made live, shapes made but not used, made lighter, ...), or the solid failed validation.');
  o.push('* **fail**: the importer threw or built nothing, the kernel reported feature errors or no solid, or the program ran past the timeout (60 s) or crashed the worker.');
  o.push('* Joint programs (assemblies, n_joints > 0): works only if the import turns the joints into live mates without notes; nothing about joint meaning is invented. Programs that run past the timeout are counted as fail, not retried.', '');
  o.push('## Counts', '');
  o.push(B ? '| | works | partial | fail |\n|---|---|---|---|' : '| works | partial | fail |\n|---|---|---|---|');
  if (B) o.push(`| before | ${sb.join(' | ')} |`);
  o.push(B ? `| after | ${sa.join(' | ')} |` : `| ${sa.join(' | ')} |`);
  if (B) o.push(`| change | ${sa.map((v, i) => (v - sb[i] >= 0 ? '+' : '') + (v - sb[i])).join(' | ')} |`);
  o.push('', `Total ${A.length} programs. With joints (n_joints > 0): ${A.filter((r) => r.n_joints > 0).length}, of which works ${A.filter((r) => r.n_joints > 0 && r.status === 'works').length}.`, '');
  const fam = cnt(A, (r) => r.family);
  o.push('## By family', '', '| family | programs | works | partial | fail |', '|---|---|---|---|---|');
  for (const [f, n] of [...fam].sort((a, b) => b[1] - a[1])) { const xs = A.filter((r) => r.family === f); const s = S(xs); o.push(`| ${f} | ${n} | ${s.join(' | ')} |`); }
  const rank = new Map();
  for (const r of A) for (const x of new Set(r.reasons.map(norm))) { const e = rank.get(x) ?? { n: 0, only: 0, ex: r.file }; e.n++; if (r.reasons.length === 1) e.only++; rank.set(x, e); }
  o.push('', '## Top reasons (not yet works)', '', 'Files affected, files where it is the only reason (fixing it alone makes them work), one example.', '', '| files | only reason | reason | example |', '|---|---|---|---|');
  for (const [k, v] of [...rank].sort((a, b) => b[1].n - a[1].n).slice(0, 30)) o.push(`| ${v.n} | ${v.only} | ${k.replace(/\|/g, '/')} | ${v.ex} |`);
  const timeouts = A.filter((r) => r.kind === 'timeout');
  o.push('', `## Timeouts (${timeouts.length})`, '', 'No result within 60 s (import plus kernel build); counted as fail. A longer limit might get some of them through.', '', timeouts.slice(0, 40).map((r) => `* ${r.file}`).join('\n'));
  // kernel section: failures where the importer was clean enough to hand the kernel a part and it refused or built it invalid
  const kern = A.filter((r) => r.kind === 'kernel');
  const code = (r) => (r.kernelErrors > 0 ? kernelCode(r) : r.stage === 'kernel' ? 'session error: ' + String(r.error).slice(0, 60) : !(r.volume > 0) ? 'no solid' : 'validation: ' + (/"code":"([A-Za-z_]+)"/.exec(r.firstIssue ?? '')?.[1] ?? 'issue'));
  const kc = new Map();
  for (const r of kern) { const k = code(r); const e = kc.get(k) ?? { n: 0, ex: [] }; e.n++; if (e.ex.length < 4) e.ex.push(r.file); kc.set(k, e); }
  o.push('', '## For the kernel agent', '', `${kern.length} programs the importer handed over (so the part exists) and the kernel then failed: feature errors, no solid body, or a solid that fails validation. Grouped by the kernel code of the first error; examples are file names in \`all/\`. Where the code is \`insertPartErrors\`, the detail names the failing feature code inside a part of the assembly.`, '', '| kernel code | programs | examples |', '|---|---|---|');
  for (const [k, v] of [...kc].sort((a, b) => b[1].n - a[1].n)) o.push(`| ${k} | ${v.n} | ${v.ex.join(', ')} |`);
  return o.join('\n') + '\n';
}
if (process.argv[1].endsWith('simready_report.mjs') && opt('md')) {
  const read = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const idx = new Map(JSON.parse(readFileSync(args[1], 'utf8')).map((x) => [x.file, x]));
  writeFileSync(opt('md'), markdown({ rows: read(args[0]), before: opt('before') ? read(opt('before')) : null, idx, runInfo: opt('info') ?? '' }));
}
