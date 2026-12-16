// Render image on the GPU (0.8.46): Export > Render image… now renders on the graphics card with the browser's WebGPU — the same engine
// and studio look as Photo preview — when the browser has it, and on the processor otherwise. The dialog lists Draft (8), Standard (16)
// and High (32) samples, notes that it renders on the graphics card, shows the progress in samples, the finished picture, and Save PNG.
// Needs WebGPU in the recording browser (see 215: UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal" on a Mac).
import { kit } from './clipkit.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;

export default {
  id: 'render-gpu',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await ctx.openSample('coupling-sample');
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    // frame the part: the ribbon's Fit button is on the View tab
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(600);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(600);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(300);
    // catch the PNG that Save PNG downloads
    await page.eval(`(() => { const mk = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__saved = b; return mk(b); }; const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__savedName = this.download; return; } return ac.call(this); }; return 0; })()`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A machined assembly in the normal 3D view', 1);
    await hold(2000);
    await k.caption('Export > Render image... now draws the picture on your graphics card instead of the processor', 2);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(900);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /Render image/.test(b.textContent))`, 'left', 600);
    await k.waitUi(`!!${TID('render-dlg')} && !!${TID('render-quality')}`, 'the Render dialog', 30000);
    // the GPU path lists Draft, Standard, High (the processor path's Preview and Realtime are not offered)
    await k.waitUi(`(() => { const s = ${TID('render-quality')}; return !!s && [...s.options].map((o) => o.value).join(',') === 'draft,standard,high'; })()`, 'the GPU quality list', 30000);
    await k.settle(500);
    await k.snap('219a-dialog');
    await k.caption('Draft (8), Standard (16) or High (32) samples, with the same studio look as Photo preview', 3);
    await hold(2400);
    const levels = [
      ['draft', 'Draft: 8 samples per pixel, a quick picture', 3],
      ['high', 'High: 32 samples per pixel for the cleanest picture', 4],
      ['standard', 'Standard (the default): 16 samples per pixel', 5],
    ];
    for (const [q, text, n] of levels) {
      await k.caption(text, n);
      await k.step(() => page.eval(setSelect(TID('render-quality'), q)), 120);
      await rec.skip(() => rec.paint());
      await hold(1300);
    }
    await k.caption('Render: the picture is traced on the graphics card; the sample count climbs as it sharpens', 5);
    await k.clickEl(TID('render-go'), 'left', 500);
    await k.waitUi(`!!${TID('render-progress')}`, 'the render progress', 30000);
    await rec.wait(1100);
    await k.waitUi(`!!${TID('render-img')} && ${TID('render-img')}.complete !== false`, 'the rendered image', 600000);
    await rec.skip(() => rec.paint());
    await hold(700);
    await k.snap('219b-done');
    await k.caption('The finished picture: studio light, soft floor shadow, the look of Photo preview', 6);
    await rec.wait(400);
    rec.mark('poster');
    await hold(3600);
    await k.caption('Save PNG writes the picture', 7);
    await k.clickEl(TID('render-save'), 'left', 120);
    await k.waitUi(`!!window.__saved`, 'the PNG file', 60000).catch(() => {});
    await rec.skip(() => rec.paint());
    await hold(1500);
    const nm = await page.eval(`window.__savedName || 'part-render.png'`);
    await k.caption(`Saved as ${nm}`, 7);
    await hold(2400);
    if (process.env.CLIP_DRY) return { id: 'render-gpu', dry: true };
    return rec.finish('render-gpu', ctx.outDir, ctx.posterDir);
  },
};
