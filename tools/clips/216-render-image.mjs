// Render image (0.8.45): Export > Render image... opens the Render dialog on the current view; its Quality list has five levels (Preview quick look,
// Realtime — the default fast studio look, Draft 4 samples, Standard 12, High 32) with an estimate that follows the choice; Render traces the
// picture with each body's colour and finish (Neutral tone mapping, studio light) and shows it; Save PNG writes it.

import { kit } from './clipkit.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;

export default {
  id: 'render-image',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await ctx.openSample('assembly-gear-train');
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    // frame the part: the ribbon's Fit button is on the View tab
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(600);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(600);
    await page.eval(`([...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim())))?.click(); 0`);
    await k.settle(300);
    // catch the PNG that Save PNG downloads
    await page.eval(`(() => { const mk = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__saved = b; return mk(b); }; const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__savedName = this.download; return; } return ac.call(this); }; return 0; })()`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A coloured assembly in the normal 3D view', 1);
    await hold(1800);
    await k.caption('Export > Render image... makes a still of this view in its own studio light', 2);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(900);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /Render image/.test(b.textContent))`, 'left', 600);
    await k.waitUi(`!!${TID('render-dlg')} && !!${TID('render-quality')}`, 'the Render dialog', 30000);
    await hold(1300);
    // walk the five quality levels, showing each note and estimate
    const levels = [
      ['preview', 'Preview: a quick raster look, no floor or soft shadows', 3],
      ['realtime', 'Realtime (the default): a crisp, fast studio look in a few seconds', 4],
      ['draft', 'Draft: 4 path-traced samples per pixel with the fast denoiser', 5],
      ['standard', 'Standard: 12 samples per pixel, true reflections and soft floor shadow', 6],
      ['high', 'High: 32 samples per pixel for the cleanest picture', 7],
    ];
    for (const [q, text, n] of levels) {
      await k.caption(text, n);
      await k.step(() => page.eval(setSelect(TID('render-quality'), q)), 120);
      await rec.skip(() => rec.paint());
      await hold(1600);
    }
    await k.step(() => page.eval(setSelect(TID('render-quality'), 'realtime')), 120);
    await rec.skip(() => rec.paint());
    await k.caption('Each quality shows its time estimate; Realtime is ready in seconds', 4);
    await hold(1500);
    await k.clickEl(TID('render-go'), 'left', 500);
    await k.waitUi(`!!${TID('render-progress')}`, 'the render progress', 30000);
    await rec.wait(900);
    await k.caption('Rendering: progress and the time so far', 8);
    await rec.wait(900);
    await k.waitUi(`!!${TID('render-img')} && ${TID('render-img')}.complete !== false`, 'the rendered image', 600000);
    await rec.skip(() => rec.paint());
    await hold(700);
    await k.caption('The finished image: the part in studio light, with its colours and finish', 9);
    await rec.wait(400);
    rec.mark('poster');
    await hold(3600);
    await k.caption('Save PNG writes the picture; Change settings renders another quality', 10);
    await k.clickEl(TID('render-save'), 'left', 120);
    await k.waitUi(`!!window.__saved`, 'the PNG file', 60000).catch(() => {});
    await rec.skip(() => rec.paint());
    await hold(1800);
    const nm = await page.eval(`window.__savedName || 'part-render.png'`);
    await k.caption(`Saved as ${nm}`, 10);
    await hold(2600);
    if (process.env.CLIP_DRY) return { id: 'render-image', dry: true };
    return rec.finish('render-image', ctx.outDir, ctx.posterDir);
  },
};
