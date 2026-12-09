#!/usr/bin/env node
// Screenshots of the view and surface tool stages (docs/view-tools.md), taken from the running app in headless Chrome.
//   tools/serve_local.sh --port 5199          (builds dist-local and serves it)
//   node tools/ux/view_tools_shots.mjs --stage 1 --url http://localhost:5199/ [--out docs/img]
// Writes <out>/view-tools-stage<N>-*.png. Nothing here is mocked: the pictures are what the page draws.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, Page } from './cdp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const STAGE = Number(args.stage ?? 1), URL_ = args.url ?? 'http://localhost:5199/', OUT = resolve(ROOT, args.out ?? 'docs/img');
const PORT = 9300 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const chrome = await launchChrome({ port: PORT });
const page = await Page.open(PORT);
const save = async (name, clip) => { const r = await page.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(join(OUT, `view-tools-stage${STAGE === 5 ? "A" : STAGE === 6 ? "B" : STAGE === 7 ? "C" : STAGE === 8 ? "D" : STAGE === 9 ? "E" : STAGE === 10 ? "F" : STAGE}-${name}.png`), Buffer.from(r.data, 'base64')); console.log('wrote', name); };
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
  if (STAGE === 1) {
    // pies off (the default): the key does nothing
    await boot({}, sample('loft-bottle'));
    const c = await page.eval(`(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
    await down('d', 'KeyD', 68); await sleep(300);
    const offOpen = await page.eval(`!!document.querySelector('.pie')`);
    await up('d', 'KeyD', 68);
    console.log('pie open with the setting off:', offOpen);
    // the setting
    await clickText('button', 'Settings') || await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /settings/i.test(x.title + x.getAttribute('aria-label'))); b && b.click(); })()`);
    await sleep(500); await clickText('[role=tab]', 'Navigation'); await sleep(400);
    await save('settings');
    await page.key('Escape'); await sleep(300);
    // switch on, reload
    await boot({ 'cad.piePrefs': JSON.stringify({ enabled: true }) }, sample('loft-bottle'));
    const c2 = await page.eval(`(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2.x, y: c2.y });
    await down('d', 'KeyD', 68); await sleep(500);
    await save('pie-open');
    // flick towards the top-right (Extrude surface) and show it lit
    for (let i = 1; i <= 8; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2.x + 8 * i, y: c2.y - 8 * i }); await sleep(20); }
    await sleep(300);
    await save('pie-flick');
    const lit = await page.eval(`document.querySelector('.pie-item.hot')?.dataset.cmd ?? null`);
    console.log('lit slice:', lit);
    await up('d', 'KeyD', 68); await sleep(600);
    console.log('pie closed after release:', !(await page.eval(`!!document.querySelector('.pie')`)));
    await save('after-release');
    // the curves pie, opened by a tap and cancelled with Esc
    await down('a', 'KeyA', 65); await up('a', 'KeyA', 65); await sleep(400);
    console.log('tap keeps the pie open:', await page.eval(`!!document.querySelector('.pie')`));
    await page.key('Escape'); await sleep(300);
    console.log('Esc closes it:', !(await page.eval(`!!document.querySelector('.pie')`)));
    // the Curves pie flicked straight up (a long label in the hub), in the light theme and in the dark theme
    const flickUp = async (name) => {
      const cc = await page.eval(`(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cc.x, y: cc.y });
      await down('a', 'KeyA', 65); await sleep(400);
      for (let i = 1; i <= 8; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cc.x, y: cc.y - 10 * i }); await sleep(20); }
      await sleep(300);
      console.log(name, 'hub:', await page.eval(`document.querySelector('.pie-hub')?.innerText.replace(/\\s+/g, ' ')`));
      await save(name);
      await page.key('Escape'); await up('a', 'KeyA', 65); await sleep(300);
    };
    await boot({ 'cad.piePrefs': JSON.stringify({ enabled: true }) }, sample('loft-bottle'));
    await flickUp('pie-curves-light');
    await boot({ 'cad.piePrefs': JSON.stringify({ enabled: true }), 'cad.theme': JSON.stringify('dark') }, sample('loft-bottle'));
    await flickUp('pie-curves-dark');
  } else if (STAGE === 2) {
    await boot({}, sample('stepper-bracket'));
    await clickText('button', 'Evaluate'); await sleep(500);
    // Continuity lives in the Surface analysis split button: open its list, then choose it
    await page.click(364, 132); await sleep(500);
    const on = await page.eval(`(() => { const e = [...document.querySelectorAll('[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], button, li')].find((x) => /^Continuity/.test((x.textContent || '').trim())); if (!e) return false; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    console.log('menu item:', on); if (on) await page.click(on.x, on.y); await sleep(800);
    await save('hint');
    // whole body: every judged edge coloured
    await page.eval(`(() => { const b = document.querySelector('.cont-bar input[type=checkbox]'); b && b.click(); })()`); await sleep(2500);
    await save('whole-body');
    console.log('badge on whole body:', await page.eval(`document.querySelector('[data-testid=continuity-badge]')?.textContent ?? null`));
    await page.eval(`(() => { const b = document.querySelector('.cont-bar input[type=checkbox]'); b && b.click(); })()`); await sleep(600);
    // one edge: edge pick mode, scan the view for an edge to click
    await page.key('e'); await sleep(300);
    const cv = await page.eval(`(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    let hit = null;
    scan: for (let gy = 0.25; gy <= 0.8; gy += 0.03) for (let gx = 0.3; gx <= 0.75; gx += 0.03) {
      const x = cv.x + cv.w * gx, y = cv.y + cv.h * gy;
      await page.click(x, y); await sleep(350);
      const b = await page.eval(`document.querySelector('[data-testid=continuity-badge]')?.textContent ?? null`);
      if (b) { hit = { x, y, b }; break scan; }
    }
    console.log('one edge picked:', hit);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(600);
    await save('edge');
    console.log('bar text:', await page.eval(`document.querySelector('.cont-bar')?.innerText.replace(/\\s+/g, ' ')`));
    // the same edge judged only to G1: the curvature row drops out and the seam is green
    await page.eval(`(() => { const s = document.querySelector('.cont-bar select'); s.value = 'G1'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(1500);
    await save('edge-needed-g1');
    console.log('badge at G1:', await page.eval(`document.querySelector('[data-testid=continuity-badge]')?.className`));
  } else if (STAGE === 3) {
    await boot({}, sample('bench-pipe_flange'));
    await clickText('[role=tab], button', 'View'); await sleep(500);
    await save('ribbon');
    const on = await clickText('button', 'Face history dots'); console.log('dots switched on:', on);
    await sleep(1200);
    console.log('dots:', await page.eval(`[...document.querySelectorAll('.fh-dot')].map((d) => d.dataset.face + '=' + d.textContent + (d.style.display === 'none' ? '(hidden)' : '')).join(' ')`));
    await save('dots');
    const d = await page.eval(`(() => { const e = [...document.querySelectorAll('.fh-dot')].find((x) => x.style.display !== 'none'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!d) throw new Error('no visible dot');
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: d.x, y: d.y, button: 'left', clickCount: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: d.x, y: d.y, button: 'left', clickCount: 1 });
    await sleep(600);
    console.log('popover:', await page.eval(`document.querySelector('[data-testid=face-history]')?.innerText.replace(/\\s+/g, ' ')`));
    await save('popover');
    await page.eval(`document.querySelector('.fh-item')?.click()`); await sleep(1200);
    console.log('popover after jump:', await page.eval(`!!document.querySelector('[data-testid=face-history]')`));
    await save('editor');
  } else if (STAGE === 4) {
    await boot({}, sample('loft-bottle'));
    await clickText('[role=tab], button', 'View'); await sleep(500);
    const rightClick = async (testid) => {
      const p = await page.eval(`(() => { const e = document.querySelector('[data-testid=${testid}]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      if (!p) return false;
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      await sleep(400); return true;
    };
    const pick = async (id) => page.eval(`(() => { const e = document.querySelector('[data-testid=cmd-${id}]'); if (!e) return false; e.click(); return true; })()`);
    console.log('open Shader list:', await rightClick('slot-shader'));
    await save('shader-menu');
    for (const id of ['shader-metallic', 'shader-piano', 'shader-edges', 'shader-zebra']) {
      if (!(await pick(id))) { await rightClick('slot-shader'); console.log(id, 'reopened', await pick(id)); }
      await sleep(900); await save(id);
    }
    await rightClick('slot-shader'); await pick('shader-standard'); await sleep(600);
    console.log('open Sky list:', await rightClick('slot-sky'));
    await pick('sky-dusk'); await sleep(900); await save('sky-dusk');
    await rightClick('slot-sky'); await pick('sky-night'); await sleep(900); await save('sky-night');
  } else if (STAGE === 5) {
    await boot({}, sample('loft-bottle'));
    const cam = () => page.eval(`window.__ckBench.camera()`);
    const canvasXY = async () => page.eval(`(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const orbit = async (dx, dy) => { const c = await canvasXY(); await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 }); for (let i = 1; i <= 10; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x + dx * i / 10, y: c.y + dy * i / 10, buttons: 1 }); await sleep(15); } await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x + dx, y: c.y + dy, button: 'left', clickCount: 1 }); await sleep(300); };
    const name = async (text) => { await sleep(200); await page.eval(`(() => { const i = document.querySelector('.vc-edit'); i.value = ${JSON.stringify(text)}; })()`); await page.key('Enter'); await sleep(300); };
    const add = async () => { await page.eval(`document.querySelector('.vc-add').click()`); await sleep(300); };
    await save('chips-empty');
    await orbit(120, -40); const camA = await cam();
    await add(); await name('Side');
    // a second view in another style: wireframe (Alt+3)
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: '3', code: 'Digit3', windowsVirtualKeyCode: 51, modifiers: 1 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '3', code: 'Digit3', windowsVirtualKeyCode: 51, modifiers: 1 }); await sleep(500);
    await orbit(-260, 60); const camB = await cam();
    await add(); await name('Wire');
    await save('chips-two');
    // back to Side: the camera returns and the style too
    await page.eval(`document.querySelector('[data-view]').click()`); await sleep(900);
    const camBack = await cam();
    console.log('returned to Side camera:', JSON.stringify(camBack.pos.map((x) => +x.toFixed(2))) === JSON.stringify(camA.pos.map((x) => +x.toFixed(2))), 'lit:', await page.eval(`document.querySelector('[data-view].on')?.textContent`));
    await save('chips-switched');
    // by key: Alt+Shift+2 is the second view
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: '@', code: 'Digit2', windowsVirtualKeyCode: 50, modifiers: 1 | 8 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '@', code: 'Digit2', windowsVirtualKeyCode: 50, modifiers: 1 | 8 }); await sleep(900);
    console.log('Alt+Shift+2 lit:', await page.eval(`document.querySelector('[data-view].on')?.textContent`), 'same as B:', JSON.stringify((await cam()).pos.map((x) => +x.toFixed(2))) === JSON.stringify(camB.pos.map((x) => +x.toFixed(2))));
    // the right-click menu
    await page.eval(`document.querySelector('[data-view]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 1300, clientY: 330 }))`); await sleep(300); await save('chips-menu'); await page.key('Escape');
    // the Display panel has the same list
    await page.eval(`document.querySelector('.display-btn').click()`); await sleep(500); await save('display-views');
    await page.eval(`document.querySelector('.display-btn').click()`); await sleep(200);
    // refresh: orbit somewhere new, wait for the debounce, reload without clearing, restore the file: the camera is where it was left
    await orbit(80, 80); await sleep(1200); const left = await cam();
    await page.goto(URL_);
    for (let i = 0; i < 100 && !(await page.eval(`!!document.querySelector('.rb-btn, .tb-icon, .status')`).catch(() => false)); i++) await sleep(300);
    let restored = false; for (let i = 0; i < 30; i++) { if (await clickText('button', 'Restore')) { restored = true; break; } await sleep(150); }
    console.log('restore offered:', restored);
    await sleep(2500); await idle();
    const after = await cam();
    console.log('camera restored after reload:', JSON.stringify(after.pos.map((x) => +x.toFixed(1))) === JSON.stringify(left.pos.map((x) => +x.toFixed(1))), JSON.stringify(left.pos.map((x) => +x.toFixed(1))), JSON.stringify(after.pos.map((x) => +x.toFixed(1))));
    console.log('saved views after reload:', await page.eval(`[...document.querySelectorAll('[data-view]')].map((x) => x.textContent).join(',')`));
    await save('after-reload');
  } else if (STAGE === 6) {
    // Step B: one Display panel, "Applies to", the glass cluster. Speedboat dash has 36 bodies.
    const RIGHT = { x: 1060, y: 40, width: 380, height: 520 };
    const bodyColours = () => page.eval(`[...document.querySelectorAll('.body-row')].map((r) => r.querySelector('.body-swatch')?.style.background || '')`);
    const openDisplay = async () => { if (!(await page.eval(`!!document.querySelector('.display-pop')`))) { await page.eval(`document.querySelector('.display-btn').click()`); await sleep(400); } };
    const toAppearance = () => page.eval(`(() => { const p = document.querySelector('.display-pop'); const a = document.querySelector('.applies-to'); if (p && a) p.scrollTop += a.getBoundingClientRect().top - p.getBoundingClientRect().top - 150; })()`);
    const modelReady = async () => { for (let i = 0; i < 200; i++) { if (await page.eval(`(() => { const m = /Triangles\\s+(\\d+)/.exec(document.body.innerText); return !!m && Number(m[1]) > 0; })()`)) return true; await sleep(300); } return false; };
    const applies = () => page.eval(`document.querySelector('.applies-to')?.textContent ?? null`);
    for (const theme of ['light', 'dark']) {
      await boot({ 'cad.theme': JSON.stringify(theme) }, sample('speedboat-dash')); await modelReady(); await sleep(800);
      await page.eval(`document.querySelector('.viewnav .vn-more')?.scrollIntoView?.()`);
      await save('nav-glass-' + theme, RIGHT);
      await page.eval(`document.querySelector('.vn-more').click()`); await sleep(300);
      await save('nav-menu-' + theme, RIGHT);
      await page.key('Escape'); await sleep(200);
      if (theme === 'dark') { await openDisplay(); await toAppearance(); await sleep(200); await save('display-dark'); }
    }
    await boot({ 'cad.theme': JSON.stringify('light') }, sample('speedboat-dash')); await modelReady();
    await clickText('button', 'Bodies'); await sleep(800);
    const n = await page.eval(`document.querySelectorAll('.body-row').length`);
    console.log('body rows:', n);
    await openDisplay();
    console.log('nothing selected:', await applies());
    await toAppearance(); await sleep(200); await save('display-part');
    // one body selected in the Bodies tab: the panel says so and writes that body only
    await page.eval(`document.querySelectorAll('.body-row')[2].click()`); await sleep(500);
    console.log('one selected:', await applies());
    const before = await bodyColours();
    await page.eval(`document.querySelector('.display-pop [aria-label="#e8730c"]').click()`); await sleep(500);
    const one = await bodyColours();
    console.log('one body: rows changed:', one.map((c, i) => (c !== before[i] ? i : -1)).filter((i) => i >= 0).join(','), 'of', n);
    await toAppearance(); await sleep(200); await save('display-one');
    // two bodies: colour both, then a third body with another colour makes the selection mixed
    const mod = (key) => page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: 'Meta', windowsVirtualKeyCode: 91 });
    await page.eval(`document.querySelectorAll('.body-row')[5].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`); await sleep(500);
    console.log('two selected:', await applies());
    await page.eval(`document.querySelector('.display-pop [aria-label="#2f6fd0"]').click()`); await sleep(500);
    const two = await bodyColours();
    console.log('two bodies: rows changed vs one:', two.map((c, i) => (c !== one[i] ? i : -1)).filter((i) => i >= 0).join(','), 'rest unchanged:', two.filter((c, i) => ![2, 5].includes(i)).every((c, i) => c === before.filter((_, j) => ![2, 5].includes(j))[i]));
    await page.eval(`document.querySelectorAll('.body-row')[8].click()`); await sleep(500);
    await page.eval(`document.querySelector('.display-pop [aria-label="#3f8f5f"]').click()`); await sleep(300);
    await page.eval(`document.querySelectorAll('.body-row')[2].click()`); await sleep(300);
    await page.eval(`document.querySelectorAll('.body-row')[8].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`); await sleep(500);
    console.log('mixed:', await applies(), 'mixed tag:', await page.eval(`!!document.querySelector('[data-mixed="color"]')`));
    await toAppearance(); await sleep(200); await save('display-multi');
    // the other way: change it in the Bodies tab, the panel follows
    console.log('swatch lit in panel for the shared colour: ', await page.eval(`document.querySelector('.display-pop .swatch.on')?.getAttribute('aria-label') ?? null`));
    await page.key('Escape'); await sleep(200);
    // the ribbon: View tab keeps its few buttons and has one Display button
    await clickText('button', 'View'); await sleep(500);
    console.log('view tab buttons:', await page.eval(`[...document.querySelectorAll('.ribbon [data-cmd], .ribbon button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()).filter(Boolean).join(' | ')`));
    await save('view-tab', { x: 0, y: 0, width: 1440, height: 170 });
    // chips
    await page.eval(`document.querySelector('.vc-add')?.click()`); await sleep(300); await page.key('Enter'); await sleep(300);
    await save('chips-glass', RIGHT);
  } else if (STAGE === 7) {
    // Step C: a solid spring from the Helix editor, on the bracket sample (the helix is wound on a tilted plane beside it)
    const d = sample('stepper-bracket');
    d.features.push({ type: 'plane', id: 'F20', name: 'Tilted plane', mode: 'angle', base: { kind: 'std', id: 'top' }, axis: { kind: 'axis', axis: 'x' }, angle: 35, offset: 30 });
    d.features.push({ type: 'sketch', id: 'F21', name: 'Coil circle', plane: { kind: 'feature', id: 'F20' }, points: [{ id: 'p1', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r: 8 }], constraints: [] });
    d.seq = 30;
    await boot({}, d); await modelReady7();
    async function modelReady7() { for (let i = 0; i < 200; i++) { if (await page.eval(`(() => { const m = /Triangles\\s+(\\d+)/.exec(document.body.innerText); return !!m && Number(m[1]) > 0; })()`)) return true; await sleep(300); } return false; }
    await clickText('button', 'Features'); await sleep(600);
    console.log('helix button:', await clickText('button', 'Helix')); await sleep(1200);
    await page.eval(`(() => { const e = document.querySelector('[data-hw="on"]'); if (e && !e.checked) e.click(); })()`); await sleep(500);
    await save('editor-wire-off-then-on');
    // diameter at pitch: the touching warning
    await page.eval(`(() => { const i = document.querySelector('[data-hw="diameter"]'); i.value = '9'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(400);
    console.log('warnings:', await page.eval(`[...document.querySelectorAll('[data-warn]')].map((x) => x.dataset.warn).join(',')`));
    await save('editor-warning');
    await page.eval(`(() => { const i = document.querySelector('[data-hw="diameter"]'); i.value = '2'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
    const before = await page.eval(`(/Features\\s+(\\d+)/.exec(document.body.innerText) || [])[1]`);
    await page.eval(`document.querySelector('[data-testid="feature-ok"]').click()`); await sleep(2500); await idle();
    console.log('features before Done / after Done:', before, await page.eval(`(/Features\\s+(\\d+)/.exec(document.body.innerText) || [])[1]`));
    await save('result');
    // one Undo takes back the helix and the wire together
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 4 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 4 }); await sleep(2500);
    console.log('after ONE undo, features:', await page.eval(`(/Features\\s+(\\d+)/.exec(document.body.innerText) || [])[1]`), '(14 = helix editor open state before; 13 = bracket + plane + sketch only)');
    await save('after-undo');
  } else if (STAGE === 8) {
    // The view controls and the left column: rail, cube, Display panel, left column and Chat tab on a dark and a light backdrop, a window 700 px high
    // (the Display panel must not scroll) and a phone width (390 px). Prints measurements as well as writing pictures.
    const modelReady8 = async () => { for (let i = 0; i < 200; i++) { if (await page.eval(`(() => { const m = /Triangles\\s+(\\d+)/.exec(document.body.innerText); return !!m && Number(m[1]) > 0; })()`)) return true; await sleep(300); } return false; };
    const look = (bg) => JSON.stringify({ v: 2, background: bg });
    const TOPRIGHT = (w) => ({ x: w - 560, y: 0, width: 560, height: 700 });
    const away = async () => { await page.eval(`document.activeElement && document.activeElement.blur && document.activeElement.blur()`); await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 500 }); await sleep(250); };   // no tooltip in the picture
    const bits = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), scrollable: e.scrollHeight > e.clientHeight + 1, sh: e.scrollHeight, ch: e.clientHeight }; })()`);
    const openDisplay = async () => { if (!(await page.eval(`!!document.querySelector('.display-pop')`))) { await page.eval(`document.querySelector('.display-btn').click()`); await sleep(500); } };
    const tabs = ['layers', 'style', 'scene', 'appearance', 'analysis'];
    for (const [tag, theme, bg] of [['dark', 'dark', 'dark'], ['light', 'light', 'light']]) {
      await boot({ 'cad.theme': JSON.stringify(theme), 'cad.look': look(bg) }, sample('speedboat-dash')); await modelReady8(); await sleep(800);
      await away(); await save('rail-cube-' + tag, TOPRIGHT(1440));
      await page.eval(`document.querySelector('.rail-view').click()`); await sleep(500);
      await away(); await save('view-menu-' + tag, TOPRIGHT(1440));
      await page.key('Escape'); await sleep(300);
      // the Layers flyout open, the pointer on its rail button: no tip on the flyout; Home is a house
      await page.eval(`document.querySelector('.rail-layers').click()`); await sleep(400);
      const lb = await page.eval(`(() => { const r = document.querySelector('.rail-layers').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await away(); await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: lb.x, y: lb.y }); await sleep(500);
      console.log(tag, 'tip while flyout open:', await page.eval(`!!document.querySelector('[role="tooltip"]')`));
      await save('rail-flyout-' + tag, TOPRIGHT(1440));
      await page.eval(`document.querySelector('.rail-layers').click()`); await sleep(300);
      // the left column: Features, Bodies, Variables, Chat
      for (const t of ['Features', 'Bodies', 'Variables', 'Chat']) {
        await page.eval(`document.querySelector('[data-testid="left-tab-${t}"]')?.click()`); await sleep(700);
        await save('left-' + t.toLowerCase() + '-' + tag, { x: 0, y: 0, width: 420, height: 700 });
      }
      // a window 700 px high: every Display tab must fit without scrolling
      await page.setViewport(1440, 700, theme === 'dark'); await sleep(700);
      await openDisplay();
      for (const tb of tabs) {
        await page.eval(`document.querySelector('.display-pop [data-tab="${tb}"][role="tab"]').click()`); await sleep(350);
        const pop = await bits('.display-pop');
        console.log(tag, '700px Display tab', tb, JSON.stringify(pop));
        if (tb === 'layers' || tb === 'style' || tb === 'appearance') await away(), await save('display-' + tb + '-' + tag + '-700', TOPRIGHT(1440));
      }
      await page.eval(`document.querySelector('.display-btn').click()`); await sleep(300);
    }
    // a phone: 390 x 844, the light backdrop
    await boot({ 'cad.theme': JSON.stringify('light'), 'cad.look': look('light') }, sample('speedboat-dash'));
    await page.setMobile(390, 844, { dark: false, dpr: 2 }); await page.send('Page.reload'); await sleep(2500); for (let i = 0; i < 30; i++) { if (await clickText('button', 'Restore')) break; await sleep(150); } await idle(); await modelReady8(); await sleep(1000);
    await save('phone-390');
    await page.eval(`document.querySelector('.display-btn').click()`); await sleep(700);
    console.log('phone Display sheet', JSON.stringify(await bits('.display-pop')));
    await sleep(500); await save('phone-390-display');
    await page.eval(`document.querySelector('.display-btn').click()`); await sleep(500);
    console.log('phone: sheet closed, Display open?', await page.eval(`!!document.querySelector('.display-pop')`));
  } else if (STAGE === 9) {
    // ghost, then back: the model must look exactly as it did before (a multi-body sample)
    await boot({ 'cad.theme': JSON.stringify('dark'), 'cad.look': JSON.stringify({ v: 2, background: 'dark' }) }, sample(args.sample ?? 'speedboat-dash'));
    for (let i = 0; i < 200; i++) { if (await page.eval(`(() => { const m = /Triangles\\s+(\\d+)/.exec(document.body.innerText); return !!m && Number(m[1]) > 0; })()`)) break; await sleep(300); }
    await sleep(800);
    const shot = async (n) => { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 600 }); await sleep(300); const r = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 150, width: 1000, height: 650, scale: 0.5 } }); writeFileSync(join(OUT, 'ghost-' + n + '.png'), Buffer.from(r.data, 'base64')); return r.data; };
    const a = await shot('0-before');
    await page.eval(`document.querySelector('.display-btn').click()`); await sleep(500);
    await page.eval(`document.querySelector('[role=tab][data-tab=style]').click()`); await sleep(300);
    await page.eval(`document.querySelector('[data-kind=style] [data-v=ghost]').click()`); await sleep(800);
    const g = await shot('1-ghost');
    await page.eval(`document.querySelector('[data-kind=style] [data-v=shadedEdges]').click()`); await sleep(800);
    const c = await shot('2-after');
    console.log('before == after:', a === c, ' ghost == before:', g === a);
    // every style reached from Ghost looks the same as reached from Shaded with edges
    const pick = async (v) => { await page.eval(`document.querySelector('[role=tab][data-tab=style]').click()`); await sleep(200); await page.eval(`document.querySelector('[data-kind=style] [data-v=${v}]').click()`); await sleep(700); };
    for (const v of ['shaded', 'wireframe', 'hiddenLines', 'shadedEdges']) {
      await pick('shadedEdges'); await pick(v); const fromEdges = await shot('s-' + v + '-from-edges');
      await pick('ghost'); await pick(v); const fromGhost = await shot('s-' + v + '-from-ghost');
      console.log(v, 'same from ghost and from shadedEdges:', fromEdges === fromGhost);
    }
    // the Appearance tab's Opacity: set 40, then back to 100
    await page.eval(`document.querySelector('[role=tab][data-tab=appearance]').click()`); await sleep(400);
    await page.eval(`document.querySelector('[data-testid="left-tab-Bodies"]')?.click()`); await sleep(700);
    await page.eval(`document.querySelector('.body-row')?.click()`); await sleep(600);
    if (!(await page.eval(`!!document.querySelector('.display-pop')`))) { await page.eval(`document.querySelector('.display-btn').click()`); await sleep(400); }
    await page.eval(`document.querySelector('[role=tab][data-tab=appearance]').click()`); await sleep(400);
    console.log('applies to:', await page.eval(`document.querySelector('.applies-to')?.textContent`));
    const setOp = (v) => page.eval(`(() => { const r = document.querySelector('[data-body-look="opacity"]'); if (!r) return 'no slider'; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, ${v}); r.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);
    console.log('slider 40:', await setOp(40)); await sleep(800);
    const o40 = await shot('3-opacity40');
    console.log('slider 100:', await setOp(100)); await sleep(800);
    const o100 = await shot('4-opacity100');
    console.log('opacity back to 100 == before:', o100 === a, ' 40 == before:', o40 === a);
  } else if (STAGE === 10) {
    // a tip never lingers: hover the view button, click it (menu opens), Escape (focus returns to the button), move the pointer away
    await boot({ 'cad.theme': JSON.stringify('light'), 'cad.look': JSON.stringify({ v: 2, background: 'light' }) }, sample('speedboat-dash'));
    for (let i = 0; i < 200; i++) { if (await page.eval(`(() => { const m = /Triangles\\s+(\\d+)/.exec(document.body.innerText); return !!m && Number(m[1]) > 0; })()`)) break; await sleep(300); }
    const c = await page.eval(`(() => { const r = document.querySelector('.rail-view').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const mouse = (type, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', clickCount: 1, ...extra });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y }); await sleep(400);
    console.log('tip on hover:', await page.eval(`!!document.querySelector('.tip')`));
    await mouse('mousePressed'); await mouse('mouseReleased'); await sleep(500);
    console.log('menu open:', await page.eval(`!!document.querySelector('.view-menu')`), ' tip while the menu is open:', await page.eval(`!!document.querySelector('.tip')`));
    await page.key('Escape'); await sleep(400);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 500 }); await sleep(500);
    console.log('focus on the view button:', await page.eval(`document.activeElement === document.querySelector('.rail-view')`), ' tip after leaving:', await page.eval(`!!document.querySelector('.tip')`));
    // one popup at a time: Display, then the view menu, then the Layers flyout
    const open = () => page.eval(`JSON.stringify({ display: !!document.querySelector('.display-pop'), menu: !!document.querySelector('.view-menu'), fly: !!document.querySelector('.rail-fly'), expanded: [...document.querySelectorAll('.view-rail [aria-expanded=true], .display-btn[aria-expanded=true]')].map((e) => e.className.split(' ')[1]) })`);
    await page.eval(`document.querySelector('.display-btn').click()`); await sleep(500); console.log('display:', await open());
    await page.eval(`document.querySelector('.rail-view').click()`); await sleep(500); console.log('then view menu:', await open());
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 500 }); await sleep(300);
    const r = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 880, y: 0, width: 560, height: 700, scale: 1 } }); writeFileSync(join(OUT, 'one-popup.png'), Buffer.from(r.data, 'base64'));
    await page.eval(`document.querySelector('.rail-layers').click()`); await sleep(500); console.log('then layers:', await open());
  } else if (STAGE === 11) {
    // a saved view survives a refresh: save one, wait for the autosave, reload, restore, read the menu
    await boot({ 'cad.theme': JSON.stringify('dark') }, args.sample === 'none' ? undefined : sample(args.sample ?? 'loft-bottle'));
    const namedCount = () => page.eval(`(() => { const e = [...document.querySelectorAll('.view-menu *')].find((x) => /of 24/i.test(x.textContent) && x.children.length === 0); return e ? e.textContent : null; })()`);
    await page.eval(`document.querySelector('.rail-view').click()`); await sleep(500);
    console.log('before saving:', await namedCount());
    await page.eval(`[...document.querySelectorAll('.view-menu button')].find((b) => /save current view/i.test(b.textContent)).click()`); await sleep(800);
    await page.key('Enter'); await sleep(600);
    console.log('after saving:', await namedCount());
    await page.key('Escape'); await sleep(2500);
    console.log('autosave slots:', await page.eval(`Object.keys(localStorage).filter((k) => /autosave/.test(k)).map((k) => k + ':' + (localStorage.getItem(k) || '').length + ':' + /"saved"/.test(localStorage.getItem(k) || ''))`));
    await page.goto(URL_);
    for (let i = 0; i < 100 && !(await page.eval(`!!document.querySelector('.rb-btn, .tb-icon, .status')`).catch(() => false)); i++) await sleep(300);
    for (let i = 0; i < 30; i++) { if (await clickText('button', 'Restore')) break; await sleep(150); }
    await sleep(2500); await idle();
    await page.eval(`document.querySelector('.rail-view').click()`); await sleep(600);
    console.log('after refresh:', await namedCount());
  } else throw new Error('unknown stage ' + STAGE);
  if (page.logs.length) console.log('console errors:', page.logs.slice(0, 5));
} finally { page.close(); chrome.close(); }
