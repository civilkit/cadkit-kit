// Render image on the graphics card (0.8.46): Photo preview in the viewport is the star, on a detailed coloured engine assembly (506 features,
// 418,436 triangles; blue oil filter, brass pipes, red cap). The model is the owner's own .ckpart, kept outside the repo and not in the pages
// build: the script reads it from ENGINE_FILE (a .ckpart path; no default) and hands it to the app the way a dropped file arrives (a loopback server and a
// DragEvent drop on the viewport, see the memory note reference-load-file-into-app-by-automation). The app rebuilds it in about a minute before
// recording starts. View ribbon > Render > Photo preview draws a ray-traced picture over the 3D view; its samples build up until the picture is
// ready at 16 samples, with the studio light, soft floor shadow and reflections. Photo preview turns off when the view moves (its tip says so),
// so the clip closes it, orbits the 3D view to a second angle, turns Photo preview on again and lets it refine again. Closing beat:
// Export > Render image... renders the same view on the graphics card with the same engine and look (Draft, Standard or High samples; here High
// is shown then Standard), ending on the finished picture. Needs WebGPU in the recording browser (see 215:
// UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal" on a Mac).
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { kit, realButtons } from './clipkit.mjs';

const ENGINE_FILE = process.env.ENGINE_FILE || '';
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const PHOTO_BTN = `[...document.querySelectorAll('.ribbon button')].find((b) => /Photo preview/.test(b.textContent || '') && !/Hide|Close/.test(b.textContent || ''))`;
const photoStatus = `(() => { const i = ${TID('photo-indicator')}, s = ${TID('photo-status')}; return { state: i?.dataset.state || '', text: s?.textContent || '' }; })()`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  id: 'render-gpu',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    realButtons(page);
    // serve the engine file on loopback so the page can fetch it and drop it on the viewport (the file stays outside the repo)
    if (!ENGINE_FILE) throw new Error('set ENGINE_FILE to a coloured assembly .ckpart');
    const bytes = readFileSync(ENGINE_FILE);
    const fileName = basename(ENGINE_FILE);
    const srv = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Access-Control-Allow-Origin': '*', 'Content-Length': bytes.length }); res.end(bytes); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    await ctx.openApp();
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    // drop the engine .ckpart on the viewport: a File from a fetch, a DataTransfer, dragenter / dragover / drop
    await page.eval(`(async () => {
      const r = await fetch('http://127.0.0.1:${port}/${encodeURIComponent(fileName)}');
      const buf = await r.arrayBuffer();
      const f = new File([buf], ${JSON.stringify(fileName)});
      const dt = new DataTransfer(); dt.items.add(f);
      const target = document.querySelector('canvas') || window;
      for (const t of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
      return buf.byteLength;
    })()`);
    srv.close();
    // the app rebuilds the engine off camera (about a minute); wait for it
    await rec.waitFor(`(() => { const s = document.querySelector('.status')?.innerText || ''; return /ready/i.test(s) && /Features \\d+/.test(s) && !/Features 0\\b/.test(s) && document.querySelectorAll('.tree .row[data-id]').length > 2; })()`, 'the engine to build', 420000);
    const k = kit(rec, ctx);
    await k.settle(1200);
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(800);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(300);
    // click an empty spot of the view to clear any hover highlight, then park the pointer on the left panel off the model
    await k.click(1450, 800, 'left', 300);
    await k.hop(60, 900);
    await k.settle(250);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    /** Wait, on the clock, for the preview to reach its 16-sample picture so the clip shows the samples building up and sharpening. */
    const refineReal = async (ms = 45000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const s = JSON.parse(await page.eval(`JSON.stringify(${photoStatus})`));
        if (s.state === 'ready' && /16 samples/.test(s.text)) return true;
        await sleep(80);
      }
      return false;
    };
    const photoOn = async () => {
      await k.clickEl(VIEW_TAB, 'left', 500);
      await k.clickEl(PHOTO_BTN, 'left', 400);
      await k.waitUi(`!!${TID('photo-preview-bar')}`, 'the photo preview bar', 30000);
    };
    /** A slow left-button drag: orbits the 3D view (Photo preview is off; it turns off when the view moves). */
    const orbit = async (x0, y0, x1, y1, n = 40) => {
      await page.mouse('mouseMoved', x0, y0); await sleep(90);
      await page.mouse('mousePressed', x0, y0); await sleep(60);
      for (let i = 1; i <= n; i++) { const t = i / n; await page.mouse('mouseMoved', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); await sleep(34); }
      await page.mouse('mouseReleased', x1, y1); await sleep(150);
    };
    await rec.begin();
    rec.x = 60; rec.y = 900;
    await k.caption('A detailed engine model with a blue filter, brass pipes and a red cap', 1);
    await hold(2200);
    await k.snap('219a-view');
    await k.caption('View ribbon > Render > Photo preview: a traced picture of the view, drawn over the model', 2);
    await photoOn();
    await k.caption('The studio light, soft floor shadow and reflections build up while it traces', 3);
    await refineReal();
    await rec.skip(() => rec.paint());
    await k.caption('Ready at 16 samples: the finished picture, in the viewport', 4);
    await rec.wait(300);
    await hold(2400);
    await k.snap('219b-photo1');
    await k.caption('Close it and orbit the view to a second angle', 5);
    await k.clickEl(TID('photo-close'), 'left', 350);
    await k.settle(300);
    // start and stay on the empty view background, off the model, so no hover highlight lights its parts while orbiting
    await orbit(1300, 720, 1480, 700);
    await k.hop(60, 900);
    await k.settle(250);
    await rec.wait(300);
    await k.snap('219c-view2');
    await k.caption('Photo preview again from the new angle, with the same studio light', 6);
    await photoOn();
    await refineReal();
    await rec.skip(() => rec.paint());
    await k.caption('Ready: the same look from the other side', 7);
    await rec.wait(300);
    await hold(800);
    rec.mark('poster');
    await hold(1600);
    await k.snap('219d-photo2');
    await k.caption('Export > Render image...: Draft, Standard or High, the same look on the graphics card', 8);
    await k.clickEl(TID('photo-close'), 'left', 350);
    await k.settle(250);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 650);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(700);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /Render image/.test(b.textContent))`, 'left', 500);
    await k.waitUi(`!!${TID('render-dlg')} && !!${TID('render-quality')}`, 'the Render dialog', 30000);
    await k.waitUi(`(() => { const s = ${TID('render-quality')}; return !!s && [...s.options].map((o) => o.value).join(',') === 'draft,standard,high'; })()`, 'the GPU quality list', 30000);
    await k.settle(500);
    await k.snap('219e-dlg');
    await hold(900);
    await k.step(() => page.eval(setSelect(TID('render-quality'), 'high')), 120);
    await hold(700);
    await k.step(() => page.eval(setSelect(TID('render-quality'), 'standard')), 120);
    await hold(500);
    await k.caption('Render: the picture is traced on the graphics card', 9);
    await k.clickEl(TID('render-go'), 'left', 450);
    await k.hop(150, 930);
    await k.waitUi(`!!${TID('render-progress')}`, 'the render progress', 30000);
    await k.waitUi(`!!${TID('render-img')} && ${TID('render-img')}.complete !== false`, 'the rendered image', 600000);
    await rec.skip(() => rec.paint());
    await k.settle(300);
    await k.snap('219f-done');
    await k.caption('The finished picture: the same studio light, floor shadow and reflections as Photo preview', 10);
    await rec.wait(400);
    await hold(2600);
    if (process.env.CLIP_DRY) return { id: 'render-gpu', dry: true };
    return rec.finish('render-gpu', ctx.outDir, ctx.posterDir);
  },
};
