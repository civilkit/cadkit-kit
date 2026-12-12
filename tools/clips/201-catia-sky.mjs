// What's new 0.8.41: a CATIA-style background. Display > Scene > Sky has a new swatch: the plum-to-magenta backdrop of CATIA V5, next to dawn, noon, dusk and night.
// Load-tolerant (see clipkit.mjs). Probe with STOP=a and CLIP_SNAPS.
import { openDoc, kit, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const box = (n, name, w, d, h, cx, cy) => [rectSketch(`F${n}`, `${name} outline`, 'top', w, d, { cx, cy }), { type: 'extrude', id: `F${n + 1}`, name, op: n === 1 ? 'add' : 'newBody', sketch: `F${n}`, end: 'blind', depth: h }];
const doc = () => ({ ...newDoc('Bracket', [...box(1, 'Base', 60, 40, 12, 0, 0), ...box(3, 'Post', 16, 16, 34, -14, 0)]), upAxis: 'z' });

export default {
  id: 'catia-sky',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const d = doc();
    await openDoc(ctx, d, { workspace: null, name: d.name });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast,.tip{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    await k.settle();
    await page.eval(`document.querySelector('button[aria-label="Zoom to fit"]')?.click(); 0`);
    await k.settle(800);
    await k.snap('201a');
    if (process.env.STOP === 'a') return { id: 'catia-sky', dry: true };
    await rec.begin();
    rec.x = 1000; rec.y = 500;
    await k.caption('The Display menu has a Sky row: dawn, noon, dusk and night', 1);
    await k.clickEl(`document.querySelector('button.display-btn')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.display-pop')`, 'the display menu');
    await k.clickEl(`document.querySelector('.display-pop [data-tab="scene"]')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('[data-kind="sky"]')`, 'the sky row');
    await k.snap('201b');
    await hold(1500);
    for (const id of ['dawn', 'dusk']) {
      await k.clickEl(`document.querySelector('[data-kind="sky"] [data-v="${id}"]')`, 'left', 900);
      await hold(900);
    }
    await k.caption('New: a CATIA-style purple sky', 2);
    await k.clickEl(`document.querySelector('[data-kind="sky"] [data-v="catia"]')`, 'left', 900);
    await k.settle(600);
    rec.mark('poster');
    await k.snap('201c');
    await hold(3500);
    // close the menu so the whole picture shows
    await k.clickEl(`document.querySelector('.dm-close')`, 'left', 600);
    await k.glide(300, 800, 4);
    await hold(3000);
    return rec.finish('catia-sky', ctx.outDir, ctx.posterDir);
  },
};
