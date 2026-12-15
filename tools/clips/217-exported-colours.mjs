// Exported colours (0.8.45): an assembly of inserted parts (the hinge door frame grey, the door bronze) keeps each body's colour and finish in
// File > Export > Export glTF (GLB); before, bodies of inserted parts went out plain grey. The file is written, then imported into a new part as a
// mesh: the same colours come back. (File > Export and the command line share the writer.)

import { kit } from './clipkit.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const MENU = (re) => `[...document.querySelectorAll('[role=menuitem]')].find((e) => ${re}.test(e.innerText.trim()))`;

export default {
  id: 'exported-colours',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await ctx.openSample('assembly-hinge-door');
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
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
    await k.caption('An assembly of inserted parts in their own colours', 1);
    await hold(2600);
    await k.caption('Export > Export glTF (GLB): each body keeps its colour and finish in the file', 2);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(900);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /glTF|GLB/.test(b.textContent))`, 'left', 400);
    await k.waitUi(`!!window.__glb`, 'the GLB file', 60000);
    await k.settle(800);
    const kb = await page.eval(`Math.round(window.__glb.size / 1024)`);
    const nm = await page.eval(`window.__glbName || 'part.glb'`);
    await k.caption(`Written: ${nm} (${kb} KB) with the inserted-part colours`, 2);
    await hold(2400);
    await k.caption('Open it again in a new part to see what the file carries', 3);
    await k.clickEl(`document.querySelector('button[aria-label="New part"]')`, 'left', 600);
    await k.settle(1200);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await k.clickEl(`document.querySelector('button[aria-label="More file actions"]')`, 'left', 600);
    await k.waitUi(`!!(${MENU('/Import STEP/')})`, 'the file menu');
    await hold(700);
    await k.clickEl(MENU('/Import STEP/'), 'left', 400);
    await k.waitUi(`!!${TID('mesh-import-ok')}`, 'the mesh import dialog', 30000);
    await hold(1300);
    await k.caption('Import the exported GLB as a mesh', 3);
    await k.clickEl(TID('mesh-import-ok'), 'left', 500);
    await k.waitUi(`!${TID('mesh-import-ok')} && document.querySelectorAll('.tree .row').length > 0 && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the imported GLB', 120000);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(1200);
    await k.caption('The imported GLB in the same colours. Before, inserted-part bodies came out plain grey', 4);
    await rec.wait(400);
    rec.mark('poster');
    await hold(3800);
    await k.caption('Each body keeps its colour and finish, from File > Export and the command line', 5);
    await hold(3200);
    if (process.env.CLIP_DRY) return { id: 'exported-colours', dry: true };
    return rec.finish('exported-colours', ctx.outDir, ctx.posterDir);
  },
};
