#!/usr/bin/env node
// Boot check: loads a built app (default dist-local) in headless Chrome and fails unless the page reaches first render (a canvas and the toolbar)
// with no exception or console error. A module that reads another module's binding too early (`Cannot access 'x' before initialization`) leaves a blank
// page that unit tests do not see; this catches it. Used by serve_local.sh after every build (skip with SERVE_NO_BOOT_CHECK=1).
//   node tools/boot_check.mjs [dir] [--profile <scratch dir>]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './pages_serve.mjs';
import { launchChrome, Page } from './ux/cdp.mjs';

const a = process.argv.slice(2);
const dir = a.find((x, i) => !x.startsWith('--') && !a[i - 1]?.startsWith('--')) ?? 'dist-local';
const own = a.includes('--profile') ? null : mkdtempSync(join(tmpdir(), 'ck-boot-'));
const profile = resolve(a.includes('--profile') ? a[a.indexOf('--profile') + 1] : own);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await serve(dir, { port: 0 });
const port = server.address().port;
const chrome = await launchChrome({ port: 9400 + (port % 500), profileDir: profile });
const problems = [];
let page;
try {
  page = await Page.open(chrome.port);
  await page.goto(`http://127.0.0.1:${port}/`);
  const t0 = Date.now();
  let ok = false;
  while (Date.now() - t0 < 45000 && !ok) { ok = await page.eval(`document.querySelectorAll('canvas').length > 0 && !!document.querySelector('button[aria-label="Library"]')`).catch(() => false); if (!ok) await sleep(250); }
  if (!ok) problems.push('the page did not reach first render (no canvas and toolbar within 45 s)');
  await sleep(1500);
  for (const l of page.logs) if (!/favicon|service.?worker|Failed to load resource/i.test(l)) problems.push('console: ' + l);
} catch (e) {
  problems.push(String(e.message ?? e));
} finally {
  page?.close(); chrome.close(); server.close(); if (own) { await sleep(500); try { rmSync(own, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); } catch { /* the scratch profile may linger in the temp folder */ } }
}
if (problems.length) { console.error('boot check FAILED:\n' + problems.join('\n')); process.exit(1); }
console.log('boot check passed: ' + dir + ' reaches first render with no errors');
