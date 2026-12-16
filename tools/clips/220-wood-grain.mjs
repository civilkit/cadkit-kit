// Wood grain in renders (0.8.46): the procedural Wood grain of Display > Appearance (ring spacing, contrast, grain colour and direction)
// was drawn only in the 3D view; Photo preview and Render image on the GPU now keep it, baked into a wood texture for the renderer.
// Here an oak-coloured plate with the grain look in the viewport, then the ray-traced Photo preview still (grain in the picture), then
// Render image on the GPU (grain in the finished image).
// Needs WebGPU in the recording browser (see 215: UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal" on a Mac).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET } from './clipkit.mjs';

const SAMPLE = resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/cad/public/samples/mounting-plate.ckpart');
/** The plate as a bare oak-coloured part; the colour and the procedural wood grain are the part's appearance (Display > Appearance, cad.look). */
export const doc = () => {
  const d = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  d.name = 'Oak plate';
  d.appearance = null;
  d.faceAppearance = {};
  return d;
};
const LOOK = {
  v: 2,
  appearances: { 'Oak plate': { color: '#e0b030', material: 'default', look: { kind: 'wood', scale: 4, contrast: 0.65, tone: '#3a2616' } } },
};
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const PHOTO_BTN = `[...document.querySelectorAll('.ribbon button')].find((b) => /Photo preview/.test(b.textContent || '') && !/Hide|Close/.test(b.textContent || ''))`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;
const photoStatus = `(() => { const i = ${TID('photo-indicator')}, s = ${TID('photo-status')}; return { state: i?.dataset.state || '', text: s?.textContent || '' }; })()`;

export default {
  id: 'wood-grain',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Oak plate', extra: { 'cad.look': JSON.stringify(LOOK) } });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(700);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.snap('220a-view');
    await k.caption('An oak-coloured plate with the Wood grain look from Display > Appearance in the 3D view', 1);
    await hold(3200);
    await k.caption('View ribbon > Render > Photo preview: the ray-traced picture now keeps the grain', 2);
    await k.clickEl(VIEW_TAB, 'left', 600);
    await hold(600);
    await k.clickEl(PHOTO_BTN, 'left', 500);
    await k.waitUi(`!!${TID('photo-preview-bar')}`, 'the photo preview bar', 30000);
    await k.waitUi(`(() => { const s = ${photoStatus}; return s.state === 'ready' && /16 samples/.test(s.text); })()`, 'the full 16-sample picture', 600000);
    await rec.skip(() => rec.paint());
    await k.snap('220b-photo');
    await k.caption('The finished picture: the growth rings follow the ring spacing, contrast and colour set in Appearance', 3);
    await rec.wait(400);
    rec.mark('poster');
    await hold(3800);
    // close the preview, then the same plate through Render image on the GPU
    await k.clickEl(TID('photo-close'), 'left', 400);
    await k.settle(500);
    await k.caption('Export > Render image...: the finished still on the graphics card keeps the same grain', 4);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(300);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(800);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /Render image/.test(b.textContent))`, 'left', 600);
    await k.waitUi(`!!${TID('render-dlg')} && !!${TID('render-quality')}`, 'the Render dialog', 30000);
    await k.waitUi(`(() => { const s = ${TID('render-quality')}; return !!s && [...s.options].map((o) => o.value).join(',') === 'draft,standard,high'; })()`, 'the GPU quality list', 30000);
    await k.settle(500);
    await k.step(() => page.eval(setSelect(TID('render-quality'), 'draft')), 120);
    await rec.skip(() => rec.paint());
    await hold(900);
    await k.clickEl(TID('render-go'), 'left', 500);
    await k.waitUi(`!!${TID('render-progress')}`, 'the render progress', 30000);
    await rec.wait(800);
    await k.waitUi(`!!${TID('render-img')} && ${TID('render-img')}.complete !== false`, 'the rendered image', 600000);
    await rec.skip(() => rec.paint());
    await hold(400);
    await k.snap('220c-render');
    await k.caption('The same wood grain in the finished Render image on the graphics card', 5);
    await hold(3600);
    if (process.env.CLIP_DRY) return { id: 'wood-grain', dry: true };
    return rec.finish('wood-grain', ctx.outDir, ctx.posterDir);
  },
};
