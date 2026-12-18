// x= makes a variable (0.8.48): in a feature card, the x= beside a number field turns its value into a variable and the field
// into =name; the Variables panel then lists it, so one number can drive several features.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { boxWithCircle } from '../doc_shots_defs.mjs';

export const doc = () => {
  const d = boxWithCircle();
  return { ...d, name: 'Boss', upAxis: 'z', features: [...d.features, { type: 'extrude', id: 'F4', name: 'Boss', op: 'add', sketch: 'F3', end: 'blind', depth: 10 }], seq: 5 };
};
const depthInput = `[...document.querySelectorAll('.fedit input')].find((i) => i.value === '10')`;

export default {
  id: 'make-variable',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Boss' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await page.eval(`document.querySelector('.tree .row[data-id="F4"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the Extrude card');
    await k.settle(800);
    await k.snap('233a-start');
    if (process.env.CLIP_PROBE) return { id: 'make-variable', probe: true };
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('Any number field in a card', 1);
    await k.clickEl(depthInput, 'left', 400);
    await k.waitUi(`!!document.querySelector('.expr-mkvar')`, 'the x= button');
    await rec.wait(1200);
    await k.caption('x= beside it makes a variable', 2);
    await k.clickEl(`document.querySelector('.expr-mkvar')`, 'left', 500);
    await k.settle(800);
    rec.mark('poster');
    await k.snap('233b-made');
    await rec.wait(2400);
    await k.caption('The field now reads =depth: change it once, every use follows', 3);
    await rec.wait(3000);
    await k.caption('');
    await rec.wait(500);
    if (process.env.CLIP_DRY) return { id: 'make-variable', dry: true };
    return rec.finish('make-variable', ctx.outDir, ctx.posterDir);
  },
};
