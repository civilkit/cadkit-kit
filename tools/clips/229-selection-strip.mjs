// The tool strip beside the selection (0.8.48): click a face and a small strip of the tools that fit it appears under the pointer;
// Isolate there ghosts the other body, and I brings it back. Positions are for 1600 x 1000 (override with SS_FACE).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Two blocks', [
  rectSketch('F1', 'Base', 'front', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Base', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
  rectSketch('F3', 'Cube', 'front', 30, 30, { cx: 45, cy: -15 }), { type: 'extrude', id: 'F4', name: 'Cube', op: 'new', body: 'Cube', sketch: 'F3', end: 'blind', depth: 30 },
]), upAxis: 'z' });
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'selection-strip',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, selectionStrip: true }, name: 'Two blocks' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.snap('229a-start');
    const [fx, fy] = P('SS_FACE', '1040,470');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('Click a face', 1);
    await rec.wait(1200);
    await k.click(fx, fy, 'left', 300);
    await k.waitUi(`!!document.querySelector('.sel-strip')`, 'the tool strip');
    await k.settle(600);
    await k.caption('The tools that fit it appear right there', 2);
    rec.mark('poster');
    await k.snap('229b-strip');
    await rec.wait(2600);
    await k.caption('Isolate: only this body', 3);
    await k.clickEl(`document.querySelector('.sel-strip [data-cmd="isolate"]')`, 'left', 400);
    await k.settle(800);
    await k.snap('229c-isolated');
    await rec.wait(2600);
    await k.caption('Press I to show everything again', 4);
    await rec.wait(900);
    await k.key('i');
    await k.settle(800);
    await k.snap('229d-back');
    await rec.wait(2400);
    await k.caption('');
    await rec.wait(600);
    if (process.env.CLIP_DRY) return { id: 'selection-strip', dry: true };
    return rec.finish('selection-strip', ctx.outDir, ctx.posterDir);
  },
};
