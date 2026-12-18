// Type into a handle (0.8.48): every value handle has a number box beside it; clicking the box types an exact value.
// A block: select its top face, click the depth box (20), type 30; click the width box (60), type 80.
// Positions are for 1600 x 1000 (override with TH_FACE).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Block', [
  rectSketch('F1', 'Base', 'front', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
]), upAxis: 'z' });
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const box = (text) => `[...document.querySelectorAll('.vp-size-label')].find((e) => e.textContent.trim().startsWith('${text}') && e.offsetParent)`;

export default {
  id: 'typed-handles',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Block' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1000, 600, Number(process.env.TH_ZOOM || 16));   // out, so the block still fits once it grows
    await k.settle(600);
    await k.snap('232a-start');
    if (process.env.CLIP_PROBE) return { id: 'typed-handles', probe: true };
    const [fx, fy] = P('TH_FACE', '1060,430');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('Pick a face: its sizes show as boxes', 1);
    await k.click(fx, fy, 'left', 400);
    await k.waitUi(`!!(${box('20')})`, 'the depth box');
    await k.settle(500);
    await rec.wait(1600);
    await k.caption('Click a box and type the size', 2);
    await k.clickEl(box('20'), 'left', 400);
    await k.waitUi(`!!document.querySelector('.vp-size-label input')`, 'the box input');
    await page.eval(`(() => { const i = document.querySelector('.vp-size-label input'); i.select(); return 1; })()`);
    await k.typeOut('30');
    await rec.wait(400);
    await k.key('Enter');
    await k.settle(1200);
    rec.mark('poster');
    await k.snap('232b-depth');
    await rec.wait(1600);
    await k.caption('Any of them: 60 becomes 80', 3);
    await k.clickEl(box('60'), 'left', 400);
    await k.waitUi(`!!document.querySelector('.vp-size-label input')`, 'the box input');
    await page.eval(`(() => { const i = document.querySelector('.vp-size-label input'); i.select(); return 1; })()`);
    await k.typeOut('80');
    await rec.wait(400);
    await k.key('Enter');
    await k.settle(1200);
    await k.snap('232c-width');
    await k.caption('Exact values without opening the card', 4);
    await rec.wait(2600);
    await k.caption('');
    await rec.wait(500);
    if (process.env.CLIP_DRY) return { id: 'typed-handles', dry: true };
    return rec.finish('typed-handles', ctx.outDir, ctx.posterDir);
  },
};
