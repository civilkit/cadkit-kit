// Drawing sheet on a tablet (0.8.31): drag the Front view with one finger, add a second finger and the drag is cancelled (the view snaps back),
// then a normal one-finger drag, then Undo (the app Undo acts on the sheet).
// 1024 x 768 landscape tablet (emulated, real touch events; the yellow dots are the fingers).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDoc, kit } from './clipkit.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default {
  id: 'drawing-tablet-drag-cancel',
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
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const cap = async (text, n) => { await k.caption(text, n); await rec.skip(() => page.eval(`(() => { const e = document.getElementById('__cap'); e.style.left = '50%'; e.style.bottom = 'auto'; e.style.top = '10px'; e.style.maxWidth = '900px'; e.style.fontSize = '17px'; })()`)); await rec.paint(); };
    await k.settle();
    await tapEl(`[...document.querySelectorAll('.mode-tabs [role=tab]')][1]`, 600);
    await k.waitUi(`!!document.querySelector('#dwg')`, 'the drawing');
    await k.waitUi(`document.querySelectorAll('#dwg .dwg-sheet svg').length > 0 && !/loading/i.test(document.querySelector('.dwg-status')?.textContent || '')`, 'the views', 120000);
    await k.settle(3000);
    if (process.env.CLIP_PROBE) return { id: 'drawing-tablet-drag-cancel', probe: true };
    await rec.begin();
    rec.x = 512; rec.y = 400;
    const F = JSON.parse(process.env.CLIP_PT ?? '{"v":[348,410],"to":[258,450],"f2":[620,250]}');
    const one = async (a, b, n = 10) => {
      await k.step(() => touch('touchStart', [{ x: a[0], y: a[1], id: 0 }]), 200, false);
      for (let i = 1; i <= n; i++) await k.step(() => touch('touchMove', [{ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n, id: 0 }]), 90);
    };
    await cap('Drag the Front view with one finger', 1);
    await hold(1200);
    await one(F.v, F.to);
    await k.snap('d1-dragging');
    rec.mark('poster');
    await hold(1500);
    await cap('Add a second finger: the drag is cancelled and the view snaps back', 2);
    await k.step(() => touch('touchStart', [{ x: F.to[0], y: F.to[1], id: 0 }, { x: F.f2[0], y: F.f2[1], id: 1 }]), 300);
    await k.snap('d2-second');
    for (let i = 1; i <= 8; i++) await k.step(() => touch('touchMove', [{ x: F.to[0] - i * 4, y: F.to[1] + i * 3, id: 0 }, { x: F.f2[0] + i * 6, y: F.f2[1] - i * 4, id: 1 }]), 80);
    await k.step(() => touch('touchEnd'), 600);
    await k.snap('d3-after-cancel');
    await hold(1300);
    await cap('Tap Fit, then a normal drag moves the view', 3);
    await tapEl(`document.querySelector('.dwg-zoom [aria-label]:last-child')`, 900);
    await one(F.v, F.to);
    await k.step(() => touch('touchEnd'), 500);
    await k.snap('d4-moved');
    await hold(2000);
    await cap('Undo (acts on the sheet): the view goes back', 4);
    await tapEl(`[...document.querySelectorAll('#dwg .dwg-bar .dwg-btn')].find((b) => /^undo$/i.test(b.textContent.trim()))`, 900);
    await k.snap('d5-undone');
    await hold(1300);
    if (process.env.CLIP_DRY) return { id: 'drawing-tablet-drag-cancel', dry: true };
    return rec.finish('drawing-tablet-drag-cancel', ctx.outDir, ctx.posterDir);
  },
};
