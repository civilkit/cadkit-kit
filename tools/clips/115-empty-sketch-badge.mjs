// Empty sketch badge (0.8.21): a new sketch on the Top plane has nothing drawn, and the ribbon badge says "Empty" (its tip: "Nothing is drawn in this sketch yet");
// after a rectangle is drawn the badge shows its normal state. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

const BADGE = `document.querySelector('.dof-chip')`;

export default {
  id: 'empty-sketch-badge',
  viewport: [2200, 1100],
  dpr: 2,
  async run(rec, ctx) {
    const { k, clickMm, esc, page } = await sketchTop(rec, ctx, 'Empty');
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important} .dof-chip{box-shadow:0 0 0 4px rgba(255,214,0,.85) !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const txt = () => rec.skip(() => page.eval(`(${BADGE})?.textContent.trim() ?? '(no badge)'`));
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(1200);
    const t0 = await txt();
    await k.caption(`A new sketch with nothing drawn: the badge says "${t0}"`, 1);
    await k.snap('115a-empty');
    rec.mark('poster');
    await hold(8000);
    await k.caption('Draw a rectangle', 2);
    await k.clickEl(SLOT('rectangle'), 'left', 500);
    await clickMm(-15, -10); await clickMm(15, 10);
    await esc();
    await k.hop(130, 700);
    await k.settle(800);
    const t1 = await txt();
    console.error('badge after', t1);
    await k.caption(`With a rectangle drawn the badge says "${t1}"`, 3);
    await k.snap('115b-drawn');
    await hold(9000);
    if (process.env.CLIP_DRY) return { id: 'empty-sketch-badge', dry: true };
    return rec.finish('empty-sketch-badge', ctx.outDir, ctx.posterDir);
  },
};
