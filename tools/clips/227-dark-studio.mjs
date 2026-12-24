// Dark studio look (0.8.47): Photo preview's Rendering properties and the GPU Render image dialog have a Look setting. Studio is the light
// studio as before; Dark studio lights the part on a dark navy-to-slate backdrop with a lighter pool around the part, a large soft key light
// and a cool fill, with a soft shadow under the part. Every part keeps its own colour, finish and texture in both looks.
// Demo part: the coloured Sand3D sample program tools/clips/assets/pallet_jack.py (NVIDIA SimReady, CC BY 4.0), dropped on the window as in
// 201 (the build is cut out of the clip); the yellow painted metal and dark rubber wheels keep their colours under Dark studio.
// Photo preview with the Studio look, then Look > Dark studio; then Export > Render image... on the GPU with Dark studio, ending on the
// finished 1600 x 1200 picture. Needs WebGPU in the recording browser (see 215: UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal").
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const ID = 'dark-studio';
const ASSET = resolve(dirname(fileURLToPath(import.meta.url)), 'assets/pallet_jack.py');
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const PHOTO_BTN = `[...document.querySelectorAll('.ribbon button')].find((b) => /Photo preview/.test(b.textContent || '') && !/Hide|Close/.test(b.textContent || ''))`;
const photoStatus = `(() => { const i = ${TID('photo-indicator')}, s = ${TID('photo-status')}; return { state: i?.dataset.state || '', text: s?.textContent || '' }; })()`;
const photoReady = `(() => { const s = ${photoStatus}; return s.state === 'ready' && /16 samples/.test(s.text); })()`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;

export default {
  id: ID,
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    realButtons(page);
    await openDoc(ctx, { ...newDoc('Part1', []), upAxis: 'z' }, { workspace: null });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    // drop the Sand3D program on the window; its build (about half a minute) runs off the clock
    await rec.skip(async () => {
      const b64 = readFileSync(ASSET).toString('base64');
      await page.eval(`(() => { const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], 'pallet_jack.py')); for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); return 0; })()`);
      await rec.waitFor(`[...document.querySelectorAll('.toast')].some((e) => e.textContent.includes('pallet_jack.py'))`, 'the notice of the Sand3D program', 240000);
      await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the pallet jack to build', 240000);
      await k.sleep(1200);
    });
    // frame the assembly: the ribbon's Fit button is on the View tab
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(600);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(1000);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(300);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.snap('227a-view');
    await k.caption('A coloured Sand3D assembly: the pallet jack in the 3D view', 1);
    await hold(1000);
    await k.caption('Photo preview in the Studio look: light studio, soft floor shadow', 2);
    await k.clickEl(VIEW_TAB, 'left', 450);
    await hold(450);
    await k.clickEl(PHOTO_BTN, 'left', 450);
    await k.waitUi(`!!${TID('photo-preview-bar')}`, 'the photo preview bar', 30000);
    await k.waitUi(`!!${TID('render-panel')}`, 'the Rendering properties panel', 10000);
    await k.waitUi(photoReady, 'the Studio look picture', 600000);
    await rec.skip(() => rec.paint());
    await k.snap('227b-studio');
    await hold(1000);
    await k.caption('Rendering properties > Look: Dark studio keeps every part\'s colour on a dark navy-to-slate backdrop', 3);
    await k.choose(TID('rprops-look'), /Dark studio/, 250);
    await rec.skip(() => rec.waitFor(`(() => { const s = ${photoStatus}; return !(s.state === 'ready' && /16 samples/.test(s.text)); })()`, 'the new look to start tracing', 4000).catch(() => {}));
    await k.waitUi(photoReady, 'the Dark studio picture', 600000);
    await rec.skip(() => rec.paint());
    await k.snap('227c-dark');
    await hold(2000);
    // Render image on the GPU with Dark studio, ending on the finished picture
    await k.clickEl(TID('rprops-stop'), 'left', 350);
    await k.settle(400);
    await k.caption('Render image on the GPU with Dark studio: a finished picture, every colour kept', 4);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 500);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(400);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /Render image/.test(b.textContent))`, 'left', 450);
    await k.waitUi(`!!${TID('render-dlg')} && !!${TID('render-quality')}`, 'the Render dialog', 30000);
    await k.step(() => page.eval(setSelect(TID('render-quality'), 'standard')), 80);
    await k.step(() => page.eval(`document.querySelector('[data-testid="render-dlg"] [data-path="look"] [data-value="dark"]').click(); 1`), 100);
    await rec.skip(() => rec.paint());
    await hold(450);
    await k.clickEl(TID('render-go'), 'left', 450);
    await k.waitUi(`!!${TID('render-img')}`, 'the finished Dark studio render', 600000);
    await rec.skip(() => rec.paint());
    await k.hop(1510, 420);
    await k.snap('227d-render');
    rec.mark('poster');
    await hold(2400);
    if (process.env.CLIP_DRY) return { id: ID, dry: true };
    return rec.finish(ID, ctx.outDir, ctx.posterDir);
  },
};
