// Edge loop pick (0.8.50): in Edit SubD a double-click on a cage edge picks its whole loop, so a line round a body is one pick; then
// crease it and set its weight. On a motorcycle petrol tank (tools/clips/tankdoc.mjs). Positions are for 1600 x 1000: LOOP_XY is a
// cage edge on the tank's top that belongs to a loop across the tank.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-edge-loop',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    const selected = (re) => `/(${re}) selected/.test(document.querySelector('.subd-panel')?.textContent || '')`;
    const dbl = async (x, y) => { await k.glide(x, y, 3); await k.step(async () => { for (let i = 0; i < 2; i++) { await page.mouse('mousePressed', x, y, 'left'); await page.mouse('mouseReleased', x, y, 'left'); } }, 600); };
    const slider = `document.querySelector('.subd-weight input')`;
    const setWeight = async (w) => { const r = await page.eval(`(() => { const b = ${slider}.getBoundingClientRect(); return [b.left, b.width, b.top + b.height / 2]; })()`); await k.click(r[0] + 8 + w * (r[1] - 16), r[2], 'left', 600); await k.waitUi(ready, `weight ${w}`); await k.settle(1500); };
    await openTankInEditSubd(ctx, k);
    const [LX, LY] = P('LOOP_XY', '1100,580');
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('Edit SubD on a petrol tank: a click picks one edge of the cage', 1);
    await k.click(LX, LY, 'left', 1500);
    await k.snap('one');
    await k.caption('A double-click picks the whole loop, the whole shoulder line, nose to tail', 2);
    await dbl(LX, LY);
    await k.waitUi(selected('[2-9]|[1-9][0-9]+'), 'the loop'); await k.settle(800);
    await k.snap('loop');
    await hold(rec, 2000);
    await k.caption('Crease the loop and give it a weight: a character line in two clicks', 3);
    await k.clickEl(`document.querySelector('[data-act="crease"]')`, 'left', 500);
    await k.waitUi(ready, 'the crease'); await k.settle(2000);
    await hold(rec, 1500);
    await setWeight(0.5);
    rec.mark('poster');
    await k.snap('creased');
    await hold(rec, 3000);
    if (process.env.CLIP_DRY) return { id: 'subd-edge-loop', dry: true };
    return rec.finish('subd-edge-loop', ctx.outDir, ctx.posterDir);
  },
};
