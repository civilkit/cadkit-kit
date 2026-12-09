#!/usr/bin/env node
// Screenshots of the helix wire option (docs/helix-wire.md), taken from the running app in headless Chrome.
//   tools/serve_local.sh --port 5198          (builds dist-local and serves it)
//   node tools/ux/helix_wire_shots.mjs --url http://localhost:5198/ [--out docs/img]
// Writes <out>/helix-wire-*.png. Nothing here is mocked: the pictures are what the page draws.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, Page } from './cdp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const URL_ = args.url ?? 'http://localhost:5198/', OUT = resolve(ROOT, args.out ?? 'docs/img');
const PORT = 9300 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const chrome = await launchChrome({ port: PORT });
const page = await Page.open(PORT);
const save = async (name, clip) => { const r = await page.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(join(OUT, `helix-wire-${name}.png`), Buffer.from(r.data, 'base64')); console.log('wrote', name); };
const idle = async (t = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < t) { if (await page.eval(`!!document.querySelector('.status .ready')`)) return true; await sleep(150); } return false; };
const sample = (n) => JSON.parse(readFileSync(join(ROOT, 'apps/cad/public/samples', n + '.ckpart'), 'utf8'));
const clickText = async (sel, text) => { const p = await page.eval(`(() => { const w = ${JSON.stringify(text.toLowerCase())}; const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => [x.getAttribute('aria-label'), x.title, x.textContent].some((s) => (s || '').trim().toLowerCase() === w)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); if (!p) return false; await page.click(p.x, p.y); await sleep(250); return true; };
const down = (key, code, vk) => page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk });
const up = (key, code, vk) => page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });

let seedId = null;
async function boot(items, doc) {
  await page.eval(`sessionStorage.removeItem('__seeded')`).catch(() => {});
  await page.setViewport(1440, 900, false);
  const all = { 'cad.theme': JSON.stringify('light'), ...items };
  if (doc) all['cad.autosave.v1'] = JSON.stringify({ name: doc.name ?? 'part', doc, savedAt: Date.now() });
  if (seedId) await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedId }).catch(() => {});
  seedId = (await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (!sessionStorage.getItem('__seeded')) { localStorage.clear(); const it = ${JSON.stringify(all)}; for (const k in it) localStorage.setItem(k, it[k]); sessionStorage.setItem('__seeded', '1'); } } catch {}` })).identifier;
  await page.goto(URL_);
  for (let i = 0; i < 100 && !(await page.eval(`!!document.querySelector('.rb-btn, .tb-icon, .status')`).catch(() => false)); i++) await sleep(300);
  if (doc) for (let i = 0; i < 30; i++) { if (await clickText('button', 'Restore')) break; await sleep(150); }
  await sleep(1500); await idle(); await sleep(500);
}

try {
    // a solid spring from the Helix editor, on the bracket sample (the helix is wound on a tilted plane beside it)
    const d = sample('stepper-bracket');
    d.features.push({ type: 'plane', id: 'F20', name: 'Tilted plane', mode: 'angle', base: { kind: 'std', id: 'top' }, axis: { kind: 'axis', axis: 'x' }, angle: 35, offset: 30 });
    d.features.push({ type: 'sketch', id: 'F21', name: 'Coil circle', plane: { kind: 'feature', id: 'F20' }, points: [{ id: 'p1', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r: 8 }], constraints: [] });
    d.seq = 30;
    await boot({}, d); await modelReady7();
    async function modelReady7() { for (let i = 0; i < 200; i++) { if (await page.eval(`(() => { const m = /Triangles\\s+(\\d+)/.exec(document.body.innerText); return !!m && Number(m[1]) > 0; })()`)) return true; await sleep(300); } return false; }
    await clickText('button', 'Features'); await sleep(600);
    console.log('helix button:', await clickText('button', 'Helix')); await sleep(1200);
    await page.eval(`(() => { const e = document.querySelector('[data-hw="on"]'); if (e && !e.checked) e.click(); })()`); await sleep(500);
    await save('editor');
    // diameter at pitch: the touching warning
    await page.eval(`(() => { const i = document.querySelector('[data-hw="diameter"]'); i.value = '9'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(400);
    console.log('warnings:', await page.eval(`[...document.querySelectorAll('[data-warn]')].map((x) => x.dataset.warn).join(',')`));
    await save("warning");
    await page.eval(`(() => { const i = document.querySelector('[data-hw="diameter"]'); i.value = '2'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
    const before = await page.eval(`(/Features\\s+(\\d+)/.exec(document.body.innerText) || [])[1]`);
    await page.eval(`document.querySelector('[data-testid="feature-ok"]').click()`); await sleep(2500); await idle();
    console.log('features before Done / after Done:', before, await page.eval(`(/Features\\s+(\\d+)/.exec(document.body.innerText) || [])[1]`));
    await save('result');
    // one Undo takes back the helix and the wire together
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 4 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 4 }); await sleep(2500);
    console.log('after ONE undo, features:', await page.eval(`(/Features\\s+(\\d+)/.exec(document.body.innerText) || [])[1]`), '(14 = helix editor open state before; 13 = bracket + plane + sketch only)');
    await save('after-undo');
} finally { page.close(); chrome.close(); }
