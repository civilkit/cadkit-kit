// Drawing sheet on a tablet (0.8.31): two real fingers pinch the sheet to read the callouts, two fingers pan it, the Fit button brings it back.
// 1024 x 768 landscape tablet (emulated, real touch events; the yellow dots are the fingers). The pinch starts on bare sheet.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDoc, kit } from './clipkit.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default {
  id: 'drawing-tablet-pinch',
  device: 'tablet',
  viewport: [1024, 768],
  width: 1920,
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const doc = JSON.parse(readFileSync(resolve(process.env.CLIP_DIST ?? 'dist-r0831', 'samples/mounting-plate.ckpart'), 'utf8'));
    await openDoc(ctx, doc);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const touch = (type, pts) => page.touch(type, pts);
    const tap = async (x, y, hold = 700) => { await k.step(async () => { await touch('touchStart', [{ x, y }]); await sleep(80); await touch('touchEnd'); await sleep(250); }, hold); };
    const tapEl = async (expr, hold = 700) => { const r = await k.rect(expr); await tap(r.x, r.y, hold); };
    // two fingers: from (a0, b0) to (a1, b1), n moves
    const two = async (a0, b0, a1, b1, n = 14, hold = 70) => {
      await k.step(() => touch('touchStart', [{ x: a0[0], y: a0[1], id: 0 }]), 40, false);
      await k.step(() => touch('touchStart', [{ x: a0[0], y: a0[1], id: 0 }, { x: b0[0], y: b0[1], id: 1 }]), 120, false);
      for (let i = 1; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t); const L = (p, q) => p + (q - p) * e; await k.step(() => touch('touchMove', [{ x: L(a0[0], a1[0]), y: L(a0[1], a1[1]), id: 0 }, { x: L(b0[0], b1[0]), y: L(b0[1], b1[1]), id: 1 }]), hold); }
      await k.step(() => touch('touchEnd'), 500);
    };
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const cap = async (text, n) => { await k.caption(text, n); await rec.skip(() => page.eval(`(() => { const e = document.getElementById('__cap'); e.style.left = '50%'; e.style.bottom = 'auto'; e.style.top = '10px'; e.style.maxWidth = '900px'; e.style.fontSize = '17px'; })()`)); await rec.paint(); };
    await k.settle();
    await tapEl(`[...document.querySelectorAll('.mode-tabs [role=tab]')][1]`, 600);
    await k.waitUi(`!!document.querySelector('#dwg')`, 'the drawing');
    await k.waitUi(`document.querySelectorAll('#dwg .dwg-sheet svg').length > 0 && !/loading/i.test(document.querySelector('.dwg-status')?.textContent || '')`, 'the views', 120000);
    await k.settle(3000);
    await k.snap('p0-sheet');
    if (process.env.CLIP_PROBE) return { id: 'drawing-tablet-pinch', probe: true };
    await rec.begin();
    rec.x = 512; rec.y = 400;
    await cap('A Drawing sheet on a tablet-sized screen (emulated)', 1);
    await hold(1300);
    await cap('Two fingers spread on bare sheet: zoom in on the callouts', 2);
    const C = JSON.parse(process.env.CLIP_PT ?? '{"c":[150,380],"d":38}');
    await two([C.c[0] - C.d, C.c[1]], [C.c[0] + C.d, C.c[1]], [C.c[0] - C.d * 3, C.c[1]], [C.c[0] + C.d * 3, C.c[1]], 16, 80);
    await k.snap('p1-zoomed');
    rec.mark('poster');
    await hold(1700);
    await cap('Drag with two fingers to pan', 3);
    await two([330, 380], [400, 380], [200, 330], [270, 330], 14, 80);
    await k.snap('p2-panned');
    await hold(1300);
    await cap('Tap Fit: the whole sheet is back', 4);
    await tapEl(`document.querySelector('.dwg-zoom [aria-label]:last-child')`, 900);
    await k.snap('p3-fit');
    await hold(1300);
    if (process.env.CLIP_DRY) return { id: 'drawing-tablet-pinch', dry: true };
    return rec.finish('drawing-tablet-pinch', ctx.outDir, ctx.posterDir);
  },
};
