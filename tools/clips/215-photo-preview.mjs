// Photo preview (0.8.45): View ribbon > Render > Photo preview turns the current view into a ray-traced still over the viewport (studio light,
// matching the 3D view's look); the left Rendering properties panel opens with the look settings; moving a setting keeps the picture and draws a
// quick 2-sample frame, then the full 16-sample picture with the green check; Save PNG writes the picture. Moving the view turns the preview off.
// Needs WebGPU in the recording browser (set UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal" on a Mac).
import { kit } from './clipkit.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const PHOTO_BTN = `[...document.querySelectorAll('.ribbon button')].find((b) => /Photo preview/.test(b.textContent || '') && !/Hide|Close/.test(b.textContent || ''))`;
const status = `(() => { const i = ${TID('photo-indicator')}, s = ${TID('photo-status')}; return { state: i?.dataset.state || '', text: s?.textContent || '' }; })()`;

export default {
  id: 'photo-preview',
  viewport: [1600, 1000],
  dpr: 1,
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
    // catch the PNG the Save button downloads (the browser's own download cannot be seen)
    await page.eval(`(() => { const mk = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__saved = b; return mk(b); }; const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__savedName = this.download; return; } return ac.call(this); }; return 0; })()`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A coloured assembly in the normal 3D view', 1);
    await hold(2200);
    await k.clickEl(VIEW_TAB, 'left', 600);
    await k.caption('View ribbon > Render > Photo preview: a ray-traced still of this view', 2);
    await hold(800);
    await k.clickEl(PHOTO_BTN, 'left', 500);
    await k.waitUi(`!!${TID('photo-preview-bar')}`, 'the photo preview bar', 30000);
    await k.waitUi(`!!${TID('render-panel')} && /Rendering properties/i.test(${TID('render-panel')}?.textContent || '')`, 'the Rendering properties panel', 10000);
    // the spinner and sample count while it traces, then the full 16-sample picture
    await rec.wait(1100);
    await k.caption('The bar shows the sample count and a spinner until the picture is ready', 3);
    await rec.wait(900);
    await k.waitUi(`(() => { const s = ${status}; return s.state === 'ready' && /16 samples/.test(s.text); })()`, 'the full 16-sample picture', 600000);
    await rec.skip(() => rec.paint());
    await k.caption('Ready: the green check, and the Rendering properties panel on the left', 4);
    await rec.wait(400);
    rec.mark('poster');
    await hold(3200);
    // adjust exposure: the last picture stays while a quick 2-sample frame traces, then the full picture again
    const r = await k.rect(TID('rprops-exposure'));
    const sx = r.x + r.w * 0.17, sy = r.y;
    await k.caption('Raise the exposure: a quick 2-sample frame while adjusting…', 5);
    await k.click(sx, sy, 'left', 120);
    await k.waitUi(`(() => { const s = ${status}; return /2 samples/.test(s.text) || s.state === 'ready'; })()`, 'the quick 2-sample frame', 30000).catch(() => {});
    await rec.skip(() => rec.paint());
    await hold(1300);
    await k.caption('…then the full 16-sample picture once the setting is still', 6);
    await k.waitUi(`(() => { const s = ${status}; return s.state === 'ready' && /16 samples/.test(s.text); })()`, 'the adjusted full picture', 600000);
    await rec.skip(() => rec.paint());
    await hold(2600);
    // Save PNG: the button says Saving... while the picture is encoded in a worker
    await k.caption('Save PNG writes the picture as it stands (encoded off the main thread)', 7);
    await k.clickEl(TID('photo-save'), 'left', 80);
    await k.waitUi(`!!window.__saved`, 'the saved PNG', 60000).catch(() => {});
    await rec.skip(() => rec.paint());
    await hold(1600);
    const nm = await page.eval(`window.__savedName || 'part-photo.png'`);
    await k.caption(`Saved as ${nm}`, 7);
    await hold(2600);
    // a change of the view turns the preview off
    await k.caption('Moving the view turns the preview off: press Photo preview again for the new view', 8);
    await k.drag(800, 600, 860, 620, 5);
    await k.settle(1200);
    await hold(2600);
    if (process.env.CLIP_DRY) return { id: 'photo-preview', dry: true };
    return rec.finish('photo-preview', ctx.outDir, ctx.posterDir);
  },
};
