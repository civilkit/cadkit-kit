#!/usr/bin/env node
// Frame cost of the quality overlays on a sizeable model (docs/view-tools.md, stage 4). Headless Chrome, software GL: the absolute numbers are
// slow, the differences between the modes are what to read.
//   node tools/ux/view_tools_bench.mjs --url http://localhost:5199/ --sample speedboat-dash
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, Page } from './cdp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const URL_ = args.url ?? 'http://localhost:5199/', SAMPLE = args.sample ?? 'speedboat-dash', N = Number(args.n ?? 15);
const PORT = 9400 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const doc = JSON.parse(readFileSync(join(ROOT, 'apps/cad/public/samples', SAMPLE + '.ckpart'), 'utf8'));
const chrome = await launchChrome({ port: PORT });
const page = await Page.open(PORT);
try {
  await page.setViewport(1440, 900, false);
  const all = { 'cad.theme': JSON.stringify('light'), 'cad.autosave.v1': JSON.stringify({ name: SAMPLE, doc, savedAt: Date.now() }) };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); const it = ${JSON.stringify(all)}; for (const k in it) localStorage.setItem(k, it[k]); } catch {}` });
  await page.goto(URL_);
  for (let i = 0; i < 100 && !(await page.eval(`!!document.querySelector('.status')`).catch(() => false)); i++) await sleep(300);
  for (let i = 0; i < 30; i++) { if (await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /restore/i.test(x.textContent)); if (b) { b.click(); return true; } return false; })()`)) break; await sleep(150); }
  for (let i = 0; i < 400 && !(await page.eval(`!!document.querySelector('.status .ready')`).catch(() => false)); i++) await sleep(150);
  await sleep(1500);
  const modes = [['off', { mode: 'off', comb: false }], ['zebra', { mode: 'zebra', comb: false }], ['gaussian', { mode: 'gaussian', comb: false }], ['mean', { mode: 'mean', comb: false }], ['draft', { mode: 'draft', comb: false }], ['comb', { mode: 'off', comb: true }]];
  console.log('mode       rebuild ms   frame ms   triangles');
  for (const [name, o] of modes) {
    await page.eval(`window.__ckBench.analysis(${JSON.stringify(o)})`); await sleep(300);
    const r = await page.eval(`window.__ckBench.rebuild(${N})`);
    console.log(name.padEnd(10), r.rebuildMs.toFixed(1).padStart(10), r.frameMs.toFixed(1).padStart(10), String(r.triangles).padStart(11));
  }
} finally { page.close(); chrome.close(); }
