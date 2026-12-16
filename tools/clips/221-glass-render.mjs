// Glass in renders (0.8.46): a body with the Glass finish (see-through, a light blue tint) is exported to the renderer as physical glass
// (glTF KHR_materials_transmission), so Photo preview and Render image bend and reflect the light through it instead of only blending it
// flat. Here a glass bottle in the 3D view, then the ray-traced Photo preview still with the glass refracting the studio around it.
// Needs WebGPU in the recording browser (see 215: UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal" on a Mac).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET } from './clipkit.mjs';

const SAMPLE = resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/cad/public/samples/pet-bottle-curved.ckpart');
export const doc = () => {
  const d = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  d.name = 'Glass bottle';
  // a clearer glass than the sample's 0.55: the opacity slider sets how much light passes through (here 75%)
  d.appearance = { F3: { ...d.appearance.F3, opacity: 0.25 }, F54: d.appearance.F54 };
  return d;
};
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const PHOTO_BTN = `[...document.querySelectorAll('.ribbon button')].find((b) => /Photo preview/.test(b.textContent || '') && !/Hide|Close/.test(b.textContent || ''))`;
const photoStatus = `(() => { const i = ${TID('photo-indicator')}, s = ${TID('photo-status')}; return { state: i?.dataset.state || '', text: s?.textContent || '' }; })()`;

export default {
  id: 'glass-render',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Glass bottle' });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    // frame the part: the ribbon's Fit button is on the View tab
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(600);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(800);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(300);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.snap('221a-view');
    await k.caption('A blue see-through bottle with the Glass finish in the 3D view', 1);
    await hold(3000);
    await k.caption('View ribbon > Render > Photo preview: the Glass finish is traced as real glass you can see through', 2);
    await k.clickEl(VIEW_TAB, 'left', 600);
    await hold(600);
    await k.clickEl(PHOTO_BTN, 'left', 500);
    await k.waitUi(`!!${TID('photo-preview-bar')}`, 'the photo preview bar', 30000);
    await k.waitUi(`(() => { const s = ${photoStatus}; return s.state === 'ready' && /16 samples/.test(s.text); })()`, 'the full 16-sample picture', 600000);
    await rec.skip(() => rec.paint());
    await k.snap('221b-photo');
    await k.caption('The finished picture: light passes through the blue glass and reflects off its glossy surface', 3);
    await rec.wait(400);
    rec.mark('poster');
    await hold(4000);
    await k.caption('Glass keeps its see-through finish in Render image and in an exported GLB file too', 4);
    await hold(3400);
    if (process.env.CLIP_DRY) return { id: 'glass-render', dry: true };
    return rec.finish('glass-render', ctx.outDir, ctx.posterDir);
  },
};
