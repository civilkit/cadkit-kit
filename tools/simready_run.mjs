#!/usr/bin/env node
// Try every .py in a folder through the app's Python import and the kernel, in up to 4 worker processes, with a per-program timeout.
//   CK_WASM=<ck_wasm.wasm> CK_REBUILD=<kernel checkout> node tools/simready_run.mjs <folder of .py> <results.jsonl> [--jobs 4] [--timeout 60] [--only substr] [--grep regex] [--limit N]
// Resumable: files already in the JSONL are skipped. A program that runs past the timeout (or crashes the worker) is recorded as stage "timeout" / "crash" and the worker restarted.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const [dir, outFile] = [args[0], args[1]];
if (!dir || !outFile) { console.error('usage: node tools/simready_run.mjs <folder> <results.jsonl> [--jobs 4] [--timeout 60] [--only substr] [--grep regex] [--limit N]'); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const grep = opt('grep', ''), rx = grep ? new RegExp(grep) : null;
const jobs = Math.min(4, Number(opt('jobs', 4))), timeoutMs = Number(opt('timeout', 60)) * 1000, only = opt('only', ''), limit = Number(opt('limit', 0));
const done = new Set(existsSync(outFile) ? readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).file) : []);
let files = readdirSync(dir).filter((f) => f.endsWith('.py') && f.includes(only) && !done.has(f)).sort();
if (rx) files = files.filter((f) => rx.test(readFileSync(join(dir, f), 'utf8')));
if (limit) files = files.slice(0, limit);
console.log(`${files.length} to run, ${done.size} already done, ${jobs} workers, ${timeoutMs / 1000}s timeout`);
const queue = [...files];
let finished = 0;
const bin = resolve(root, 'node_modules/.bin/vite-node');

function worker(id) {
  return new Promise((resolveW) => {
    let child = null, current = null, timer = null, buf = '';
    const record = (r) => { appendFileSync(outFile, JSON.stringify(r) + '\n'); finished++; if (finished % 25 === 0) console.log(`${finished}/${files.length} (${new Date().toLocaleTimeString()})`); };
    const next = () => {
      clearTimeout(timer);
      current = queue.shift() ?? null;
      if (!current) { child?.stdin.end(); child = null; return resolveW(); }
      if (!child) start();
      child.stdin.write(join(dir, current) + '\n');
      const cur = current;
      timer = setTimeout(() => { const c = child; child = null; c.kill('SIGKILL'); record({ file: cur, stage: 'timeout', error: `no result within ${timeoutMs / 1000}s`, ms: timeoutMs }); next(); }, timeoutMs);
    };
    const start = () => {
      buf = '';
      child = spawn(bin, ['--config', resolve(root, 'vite.config.ts'), resolve(root, 'tools/simready_worker.ts')], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
      const c = child;
      c.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (line.startsWith('@@R ') && c === child) { record(JSON.parse(line.slice(4))); next(); }
        }
      });
      c.stderr.on('data', () => {});
      c.on('exit', () => { if (c === child && current) { const cur = current; child = null; record({ file: cur, stage: 'crash', error: 'worker process died' }); next(); } });
    };
    next();
  });
}
await Promise.all(Array.from({ length: jobs }, (_, i) => worker(i)));
console.log('done: ' + finished);
