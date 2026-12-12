#!/usr/bin/env node
// Batch-convert a folder of SolidWorks files (.sldprt, .sldasm, .stp) into CivilKit CAD files, one file at a time, each in its own
// worker process (tools/sw_batch_worker.ts) with a timeout:
//   <out>/ckpart/<name>.ckpart  parts with an editable feature history, parts kept as one imported body, STEP inputs, and assemblies
//   <out>/step/<name>.step      parts with no usable history (one imported body), and parts whose import failed but whose body could be written
//   <out>/convert_log.jsonl     one record per file (resumable: files already in it are skipped; --redo <substr> runs them again)
// Assemblies run last: each component becomes an `insertPart` holding the converted part (kernel `sldasmTree` with `asPart` and `parts`).
//   CK_WASM=<ck_wasm.wasm> CK_REBUILD=<kernel checkout> node tools/sw_batch_convert.mjs <input folder> <out folder> [--timeout 600] [--only substr] [--prefix <date prefix of the input names>]
// The input folder is only read.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const [inDir, outDir] = [resolve(args[0] ?? ''), resolve(args[1] ?? '')];
if (!args[0] || !args[1]) { console.error('usage: node tools/sw_batch_convert.mjs <input folder> <out folder> [--timeout 600] [--only substr] [--redo substr]'); process.exit(1); }
if (outDir.startsWith(inDir + '/') || outDir === inDir) { console.error('the output folder must not be inside the input folder'); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const timeoutMs = Number(opt('timeout', 600)) * 1000, only = opt('only', ''), redo = opt('redo', null), prefix = opt('prefix', '');
mkdirSync(outDir, { recursive: true });
const logFile = join(outDir, 'convert_log.jsonl');
const readLog = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const latest = () => { const m = new Map(); for (const r of readLog()) m.set(r.file, r); return m; };

// output name: the input name without the download's date prefix and without its extension; a STEP input gets `_stp` (a part of the same name may exist)
const refName = (f) => (f.startsWith(prefix) ? f.slice(prefix.length) : f);
const opOf = (f) => (/\.sldprt$/i.test(f) ? 'part' : /\.sldasm$/i.test(f) ? 'asm' : /\.(stp|step)$/i.test(f) ? 'stp' : null);
const stemOf = (f) => { const n = refName(f).replace(/\.[^.]+$/, ''); return opOf(f) === 'stp' ? n + '_stp' : n; };
const all = readdirSync(inDir).filter((f) => opOf(f) && f.includes(only)).sort();
const stems = new Map();
for (const f of all) { const s = stemOf(f).toLowerCase(); if (stems.has(s)) { console.error(`two inputs give the output name ${s}: ${stems.get(s)}, ${f}`); process.exit(1); } stems.set(s, f); }

const bin = resolve(root, 'node_modules/.bin/vite-node');
function runOne(op, file) {
  return new Promise((res) => {
    const t0 = Date.now();
    const child = spawn(bin, ['--config', resolve(root, 'vite.config.ts'), resolve(root, 'tools/sw_batch_worker.ts'), op, join(inDir, file), outDir, stemOf(file)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let out = '', err = '', settled = false;
    const finish = (r) => { if (settled) return; settled = true; clearTimeout(timer); res(r); };
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish({ op, file, stem: stemOf(file), outcome: 'timeout', reason: `no result within ${timeoutMs / 1000} s`, ms: Date.now() - t0 }); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-10000); });
    child.on('exit', (code) => {
      const line = out.split('\n').find((l) => l.startsWith('@@R '));
      if (line) finish(JSON.parse(line.slice(4)));
      else finish({ op, file, stem: stemOf(file), outcome: 'failed', reason: `worker exited (${code}) without a result: ${err.trim().split('\n').slice(-3).join(' | ').slice(0, 300)}`, ms: Date.now() - t0 });
    });
  });
}

async function runAll(files) {
  const done = latest();
  const todo = files.filter((f) => !done.has(f) || (redo !== null && f.includes(redo)));
  console.log(`${todo.length} to run (${files.length - todo.length} already done), timeout ${timeoutMs / 1000} s`);
  let n = 0;
  for (const f of todo) {
    const r = await runOne(opOf(f), f);
    appendFileSync(logFile, JSON.stringify(r) + '\n');
    console.log(`${++n}/${todo.length} ${new Date().toLocaleTimeString()} ${r.outcome.padEnd(17)} ${(r.ms / 1000).toFixed(1).padStart(6)} s  ${f}${r.reason ? '  -- ' + String(r.reason).slice(0, 140) : ''}`);
  }
}

await runAll(all.filter((f) => opOf(f) !== 'asm'));
// the parts the assemblies can use, by the name an assembly references them by
const index = {};
for (const r of latest().values()) {
  if (r.op !== 'part') continue;
  const ck = join(outDir, 'ckpart', r.stem + '.ckpart'), st = join(outDir, 'step', r.stem + '.step');
  const usable = ['history-complete', 'history-partial', 'body', 'body-surface'].includes(r.outcome) ? { ckpart: ck } : r.outcome === 'step-only' ? { step: st } : null;
  if (usable) index[refName(r.file).toLowerCase()] = { ...usable, volume: r.check?.volume ?? r.fileVolume ?? null };
}
writeFileSync(join(outDir, '.parts-index.json'), JSON.stringify(index, null, 1));
await runAll(all.filter((f) => opOf(f) === 'asm'));
console.log('done');
