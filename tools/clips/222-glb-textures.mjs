// GLB textures (0.8.46): a textured part exported with File > Export > Export glTF (GLB) carries its surface texture (colour,
// roughness and relief maps) in the file, and importing that GLB back as a mesh shows the texture on the imported body.
// The texture comes from the online library (Poly Haven, CC0): the recording needs the network and the setting enabled (as 218).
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
const MENU = (re) => `[...document.querySelectorAll('[role=menuitem]')].find((e) => ${re}.test(e.innerText.trim()))`;

export default {
  id: 'glb-textures',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Walnut plate', extra: { 'cad.online': JSON.stringify({ enabled: true }) } });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(600);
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
    // catch the GLB download and hand the same file back for the import
    await page.eval(`(() => {
      const mk = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__glb = b; return mk(b); };
      const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__glbName = this.download; return; } return ac.call(this); };
      const orig = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return orig.call(this); const f = new File([window.__glb], window.__glbName || 'export.glb'); const dt = new DataTransfer(); dt.items.add(f); Object.defineProperty(this, 'files', { value: dt.files }); setTimeout(() => this.onchange && this.onchange(), 300); };
      return 0; })()`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.snap('222a-view');
    await k.caption('A walnut-veneered plate with a glossy clear coat', 1);
    await hold(3000);
    await k.caption('Export > Export glTF (GLB): the file now carries the surface texture as well as the colour', 2);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(900);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /glTF|GLB/.test(b.textContent))`, 'left', 400);
    await k.waitUi(`!!window.__glb`, 'the GLB file', 60000);
    await k.settle(800);
    const kb = await page.eval(`Math.round(window.__glb.size / 1024)`);
    const nm = await page.eval(`window.__glbName || 'part.glb'`);
    await k.caption(`Written: ${nm} (${kb} KB), with the walnut texture inside the file`, 2);
    await hold(2600);
    await k.caption('Open the exported file again in a new part to see what it carries', 3);
    await k.clickEl(`document.querySelector('button[aria-label="New part"]')`, 'left', 600);
    await k.settle(1200);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await k.clickEl(`document.querySelector('button[aria-label="More file actions"]')`, 'left', 600);
    await k.waitUi(`!!(${MENU('/Import STEP/')})`, 'the file menu');
    await hold(700);
    await k.clickEl(MENU('/Import STEP/'), 'left', 400);
    await k.waitUi(`!!${TID('mesh-import-ok')}`, 'the mesh import dialog', 30000);
    await hold(1300);
    await k.snap('222a2-dialog');
    await k.caption('Import the exported GLB as a mesh', 3);
    await k.clickEl(TID('mesh-import-ok'), 'left', 500);
    await k.waitUi(`!${TID('mesh-import-ok')} && document.querySelectorAll('.tree .row').length > 0 && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the imported GLB', 120000);
    await k.settle(1200);
    // the viewport draws the texture once the next view change repaints it: one wheel notch, then Fit frames it
    await k.zoom(800, 500, -1, 120);
    await k.settle(500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(900);
    await k.snap('222b-import');
    await k.caption('The imported GLB shows the same walnut grain and glossy coat. Before, a GLB carried only flat colours', 4);
    await rec.wait(400);
    rec.mark('poster');
    await hold(4000);
    await k.caption('Textures now travel with a GLB file: export and import keep them', 5);
    await hold(3200);
    if (process.env.CLIP_DRY) return { id: 'glb-textures', dry: true };
    return rec.finish('glb-textures', ctx.outDir, ctx.posterDir);
  },
};
