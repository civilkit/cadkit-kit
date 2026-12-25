// Cutting a drilled spline pipe in half gives its true volume (it came out negative before).
import { readFileSync } from 'node:fs';
import { button, start } from './batch58.mjs';

const doc = JSON.parse(readFileSync(new URL('./assets/drilled-pipe.ckpart', import.meta.url), 'utf8'));
export default {
  id: 'pipe-volume', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    await ctx.page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{bottom:auto !important;top:130px !important}'; document.head.appendChild(st); return 1; })()`);
    // from above, tipped a little: the cut face and the half bore show
    await k.key('1'); await k.settle(800); await k.key('z'); await k.settle(1500);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A drilled spline pipe, intersected with a box to keep half', 1); await rec.wait(2000);
    await k.caption('Mass shows the right volume for the half', 2);
    await k.clickEl(button('Evaluate'), 'left', 700); await k.settle(800);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => b.textContent.trim() === 'Mass')`, 'left', 900); await k.settle(2500); await k.snap('292a'); rec.mark('poster'); await rec.wait(3200);
    await k.caption('');
  },
};
