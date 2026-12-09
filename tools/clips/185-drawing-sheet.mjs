// The Drawing sheet (0.8.36): hover shows what a click picks, a projected view slides along its alignment line, Shift unties it, Tidy puts it back.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDoc, kit } from './clipkit.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default {
  id: 'drawing-sheet',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const doc = JSON.parse(readFileSync(resolve(process.env.CLIP_DIST ?? 'dist-pages-civilkit', 'samples/mounting-plate.ckpart'), 'utf8'));
    await openDoc(ctx, doc);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    await page.eval(`[...document.querySelectorAll('.mode-tabs [role=tab]')][1].click(); 0`);
    await k.waitUi(`!!document.querySelector('#dwg')`, 'the drawing');
    await k.waitUi(`document.querySelectorAll('#dwg .dwg-sheet svg').length > 0 && !/loading/i.test(document.querySelector('.dwg-status')?.textContent || '')`, 'the views', 120000);
    await k.settle(3000);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const labelOf = (re) => `(() => { const t = [...document.querySelectorAll('#dwg svg text')].find((e) => ${re}.test(e.textContent)); const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`;
    const dimText = await page.eval(`(() => { const e = [...document.querySelectorAll('#dwg svg text[data-kind=dim]')].find((x) => x.textContent.trim() === '40'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const right = await page.eval(labelOf('/^RIGHT/'));
    const rbody = [right[0], right[1] - 130];
    if (process.env.CLIP_PROBE) return { id: 'drawing-sheet', probe: true, dimText, right };
    await rec.begin();
    rec.x = 800; rec.y = 700;
    await k.caption('Hover shows what a click will pick', 1);
    await k.glide(dimText[0] + 4, dimText[1] - 3, 4);
    await hold(1600);
    await k.snap('c1-hover');
    await k.click(dimText[0] + 4, dimText[1] - 3, 'left', 900);
    await k.caption('Click the small text: the dimension is selected, not the view behind it', 2);
    await hold(2200);
    rec.mark('poster');
    await k.caption('A projected view slides along its line, so it stays aligned with its parent', 3);
    await k.drag(rbody[0], rbody[1], rbody[0] + 70, rbody[1] - 70, 7);
    await hold(2200);
    await k.snap('c2-aligned');
    await k.caption('Hold Shift to move it freely', 4);
    const mod = 8, from = [rbody[0] + 70, rbody[1]], to = [rbody[0] + 70, rbody[1] - 90];
    await k.glide(from[0], from[1], 3);
    await k.step(() => page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from[0], y: from[1], button: 'left', buttons: 1, clickCount: 1, modifiers: mod }), 60, false);
    for (let i = 1; i <= 7; i++) await k.step(async () => { const x = from[0] + (to[0] - from[0]) * i / 7, y = from[1] + (to[1] - from[1]) * i / 7; await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, modifiers: mod }); rec.x = x; rec.y = y; }, 90);
    await k.step(() => page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to[0], y: to[1], button: 'left', buttons: 0, clickCount: 1, modifiers: mod }), 200);
    await hold(2200);
    await k.snap('c3-free');
    await k.caption('Tidy puts the views back in line and spaces them out', 5);
    await k.clickEl(`[...document.querySelectorAll('#dwg .dwg-bar .dwg-btn')].find((b) => /^tidy$/i.test(b.textContent.trim()))`, 'left', 900);
    await hold(3200);
    await k.snap('c4-tidy');
    if (process.env.CLIP_DRY) return { id: 'drawing-sheet', dry: true };
    return rec.finish('drawing-sheet', ctx.outDir, ctx.posterDir);
  },
};
