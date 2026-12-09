// Helpers shared by the load-tolerant clips (17 and up): open a part from a document object, and step / hop / glide / click / key actions
// that run inside rec.skip, so the time a busy machine spends on a redraw is cut out of the clip and the pace is a fixed, readable hold.
// record.mjs only loads NN-name.mjs files, so this module is not a clip.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The first-visit layout has the ribbon carry the tools; this one has the tool rail and a docked, full-height left panel. */
export const PRESET = { ribbon: 'off', leftPanel: 'docked', leftTabs: true, leftCollapsed: false, rightPanel: 'off', toolRail: true, sketchPalette: false, toolLabels: 'icons-and-text', selectionBar: true, commandBar: true, drawerOpen: false, handles: true, opacity: 0.62, blur: 14, lineWidth: 3 };

/** Open a part (a ck-part document object) as the restored last session, with a layout, and wait until it has built. Off camera. */
export async function openDoc(ctx, doc, { workspace = PRESET, name = doc.name, extra = {} } = {}) {
  const { page, base, rec } = ctx;
  const items = { 'cad.autosave.v1': JSON.stringify({ name, doc, savedAt: Date.now() }), 'cad.workspace': JSON.stringify(workspace), ...extra };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); const it = ${JSON.stringify(items)}; for (const k in it) localStorage.setItem(k, it[k]); } catch {}` });
  await page.goto(base);
  const restore = doc.features.length > 0;   // an empty part has nothing to restore: the app opens on a new part
  if (restore) {
    await rec.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore')`, 'the restore box');
    await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restore').click()`);
    await rec.waitFor(`document.querySelectorAll('.tree .row[data-id]').length >= ${Math.min(2, doc.features.length)} && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the part to load', 120000);
  } else {
    await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '') && document.querySelectorAll('canvas').length > 0`, 'the app to load', 120000);
  }
  await rec.waitFor(`!document.querySelector('.toast')`, 'the restore notice to go', 20000).catch(() => {});
  await sleep(1200);
}

/** The step helpers of one clip (see 12-sketch-guides.mjs): every action is made inside rec.skip, then held for a fixed time. */
export function kit(rec, ctx) {
  const { page } = ctx;
  const T0 = Date.now();
  const k = {
    page, rec, sleep,
    log: (n) => { if (process.env.CLIP_TIME) console.error(((Date.now() - T0) / 1000).toFixed(1), n); },
    async snap(name) { const d = process.env.CLIP_SNAPS; if (!d) return; mkdirSync(d, { recursive: true }); writeFileSync(join(d, name + '.png'), Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
    /** one step made off the clock, then a short hold on the result */
    async step(fn, hold = 130, still = true) { await rec.skip(async () => { await fn(); if (still) await rec.paint(); await sleep(150); }); if (still) await rec.paint(); await sleep(hold); },
    hop: (x, y) => k.step(async () => { await page.mouse('mouseMoved', x, y); rec.x = x; rec.y = y; }, 70, false),
    /** the pointer moves in n eased hops */
    async glide(x, y, n = 4) { const x0 = rec.x, y0 = rec.y; for (let i = 1; i <= n; i++) { const t = i / n, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; await k.hop(x0 + (x - x0) * e, y0 + (y - y0) * e); } },
    async click(x, y, btn = 'left', hold = 220) { await k.glide(x, y, 2); await k.step(async () => { await page.mouse('mousePressed', x, y, btn); await page.mouse('mouseReleased', x, y, btn); await sleep(200); }, hold); },
    /** a drag with the left button, in n hops */
    async drag(x0, y0, x1, y1, n = 6) {
      await k.glide(x0, y0, 3);
      await k.step(() => page.mouse('mousePressed', x0, y0), 60, false);
      for (let i = 1; i <= n; i++) { const t = i / n; await k.step(async () => { await page.mouse('mouseMoved', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); rec.x = x0 + (x1 - x0) * t; rec.y = y0 + (y1 - y0) * t; }, 90); }
      await k.step(() => page.mouse('mouseReleased', x1, y1), 200);
    },
    /** One full turn of the model (a turntable), in `steps` equal steps of the camera, one recorded frame each (`gap` ms apart): independent of how fast the headless page renders. Optionally clockwise. */
    async turntable(steps = 48, clockwise = false, gap = 120) {
      for (let i = 0; i < steps; i++) { await page.eval(`window.__ckTurntable.step(${(clockwise ? -360 : 360) / steps}); 0`); await rec.wait(gap); }
    },
    key: (key, opt) => k.step(async () => { await page.eval(`document.activeElement?.blur?.(); 0`); await page.key(key, opt); }, 120),
    /** type into the focused box, one character at a time */
    async typeOut(text, hold = 150) { for (const ch of text) await k.step(() => page.send('Input.insertText', { text: ch }), hold); },
    waitUi: (expr, what, ms = 90000) => rec.skip(() => rec.waitFor(expr, what, ms)),
    /** the centre of an element, scrolled into view */
    rect: (expr) => rec.skip(async () => { for (let i = 0; ; i++) { try { const [x, y, w, h] = await rec.rect(expr); return { x, y, w, h }; } catch (e) { if (i > 8 || !/timed out/.test(e.message)) throw e; await sleep(1000); } } }),
    /** wait (off the clock) until the page is idle: the status bar says Ready and a few quiet seconds have passed */
    settle: (ms = 1500) => rec.skip(async () => { await sleep(ms); await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the page to be ready', 180000); await sleep(ms); }),
    /** click an element by an expression, the pointer gliding to it first */
    async clickEl(expr, btn = 'left', hold = 220, dx = 0) { const r = await k.rect(expr); await k.click(r.x + dx, r.y, btn, hold); },
    /** choose an option (by its text) of a native <select>, as a click on the box followed by the choice */
    async choose(selectExpr, optionRe, hold = 900) {
      const r = await k.rect(selectExpr);
      await k.glide(r.x, r.y, 3);
      await k.step(async () => { await page.eval(`(() => { const s = (${selectExpr}); const o = [...s.options].find((x) => ${optionRe}.test(x.textContent)); if (!o) throw new Error('no option ${optionRe}'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, o.value); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); }, 100);
      await k.settle(); await rec.wait(hold);
    },
    /** right-click a point, wait for the context menu */
    async rightClick(x, y, hold = 1100) { await k.glide(x, y, 3); await rec.wait(150); await k.step(async () => { await page.mouse('mousePressed', x, y, 'right'); await page.mouse('mouseReleased', x, y, 'right'); await rec.waitFor(`!!document.querySelector('.ctx-menu')`, 'the context menu'); }, hold); },
    /** the leaf element of the open context menu whose text matches */
    menuItem: (re) => `[...document.querySelectorAll('.ctx-menu *')].find((e) => e.children.length === 0 && ${re}.test(e.textContent.trim()))`,
    /** zoom the 3D view with the wheel about a point (n notches; negative is in), off the clock */
    async zoom(x, y, n = -5, dy = 120) { await rec.skip(async () => { for (let i = 0; i < Math.abs(n); i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy * Math.sign(n) }); await sleep(120); } await sleep(500); }); },
    /** A caption pill in the picture (an element in the page, so the recording carries it): one short plain sentence per step, held until the next one. Pass '' to clear it. */
    async caption(text, n = '') {
      await rec.skip(() => page.eval(`(() => {
        let e = document.getElementById('__cap');
        if (!e) { e = document.createElement('div'); e.id = '__cap'; document.documentElement.appendChild(e); }
        e.style.cssText = 'position:fixed;left:50%;bottom:58px;transform:translateX(-50%);max-width:680px;z-index:2147483646;pointer-events:none;display:flex;gap:10px;align-items:center;padding:10px 18px 10px 12px;border-radius:999px;background:rgba(18,24,38,.92);color:#fff;font:600 18px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)';
        const t = ${JSON.stringify(text)}, n = ${JSON.stringify(String(n))};
        e.innerHTML = '';
        e.style.display = t ? 'flex' : 'none';
        if (n) { const b = document.createElement('span'); b.textContent = n; b.style.cssText = 'flex:none;min-width:28px;height:28px;border-radius:50%;background:#ffd600;color:#14181f;display:flex;align-items:center;justify-content:center;font-size:16px'; e.appendChild(b); }
        const s = document.createElement('span'); s.textContent = t; e.appendChild(s);
      })()`));
      await rec.paint();
    },
    row: (re) => `[...document.querySelectorAll('.tree .row')].find((e) => ${re}.test(e.querySelector('.row-name')?.textContent.trim() ?? ''))`,
  };
  return k;
}

/** Real left-button events for a clip without drags: a plain move has no button held (buttons 0), a release has buttons 0 (page.mouse sends buttons 1 for both, which makes the app see a drag). */
export function realButtons(page) {
  let held = false;
  page.mouse = async (type, x, y, button = 'left') => {
    if (type === 'mousePressed') held = button === 'left';
    const buttons = type === 'mousePressed' ? (button === 'left' ? 1 : 0) : type === 'mouseMoved' && held ? 1 : 0;
    await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? (held ? 'left' : 'none') : button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    if (type === 'mouseReleased') held = false;
  };
}
