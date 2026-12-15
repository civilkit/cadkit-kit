// Renders keep the part's materials (0.8.45): Photo preview and Render image shade the part as the 3D view draws it: here a mounting plate
// with a Poly Haven walnut veneer texture and a glossy clear coat in the viewport, then Render image (Realtime) shows the finished picture
// with the same grain and coat. Before, the renders used only the body's flat colour and finish.
// The texture comes from the online library (Poly Haven, CC0): the recording needs the network and the setting enabled.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET } from './clipkit.mjs';

const SAMPLE = resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/cad/public/samples/mounting-plate.ckpart');
export const doc = () => {
  const d = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  d.name = 'Walnut plate';
  d.appearance = { F2: { finish: 'matte', clearcoat: 0.5, texture: { source: 'polyhaven', id: 'walnut_veneer_02', scale: 250, relief: 0.5, name: 'Walnut Veneer 02', author: 'Poly Haven' } } };
  d.faceAppearance = {};
  return d;
};

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;

export default {
  id: 'render-materials',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Walnut plate', extra: { 'cad.online': JSON.stringify({ enabled: true }) } });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    // frame the part: the ribbon's Fit button is on the View tab
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(600);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(600);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(300);
    // the texture maps come from the online library: let them arrive before the recording starts
    await rec.skip(async () => {
      for (let i = 0; i < 90; i++) {
        const cached = await page.eval(`caches.open('cad-online-v1').then(async (c) => (await c.keys()).length > 0).catch(() => false)`);
        if (cached) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      await new Promise((r) => setTimeout(r, 2500));
    });
    await k.settle(600);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A mounting plate with a walnut texture and a glossy clear coat', 1);
    await hold(3400);
    await k.caption('Render image: the finished picture keeps the texture and the clear coat', 2);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(800);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /Render image/.test(b.textContent))`, 'left', 600);
    await k.waitUi(`!!${TID('render-dlg')} && !!${TID('render-go')}`, 'the Render dialog', 30000);
    await k.snap('218a-dialog');
    await hold(1000);
    await k.clickEl(TID('render-go'), 'left', 500);
    await k.waitUi(`!!${TID('render-progress')}`, 'the render progress', 30000);
    await rec.wait(800);
    await k.caption('Rendering: the walnut grain and the coat are traced with the light', 3);
    await rec.wait(900);
    await k.waitUi(`!!${TID('render-img')} && ${TID('render-img')}.complete !== false`, 'the rendered image', 600000);
    await rec.skip(() => rec.paint());
    await k.snap('218b-done');
    await k.caption('The finished image: the walnut texture and glossy coat carried into the render', 4);
    await rec.wait(400);
    rec.mark('poster');
    await hold(4200);
    if (process.env.CLIP_DRY) return { id: 'render-materials', dry: true };
    return rec.finish('render-materials', ctx.outDir, ctx.posterDir);
  },
};
