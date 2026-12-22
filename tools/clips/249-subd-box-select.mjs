// Box select in Edit SubD (next release): press X (or Shift+drag from empty space) and drag a box over the cage; what is inside is picked
// in the pick mode, a window dragged to the right takes what is wholly inside, a crossing box dragged to the left what it touches. Then
// the picked points move together. On a motorcycle petrol tank (tools/clips/tankdoc.mjs). Positions are for 1600 x 1000: BS_BOX is the box.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-box-select',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    await openTankInEditSubd(ctx, k);
    await k.clickEl(`document.querySelector('[data-mode="point"]')`, 'left', 400);
    const step = `[...document.querySelectorAll('.subd-panel input')].find((i) => i.getAttribute('aria-label') === 'Step')`;
    await k.clickEl(step, 'left', 200);
    await k.step(async () => { await page.eval(`(() => { const i = ${step}; i.focus(); i.select(); return 1; })()`); await page.send('Input.insertText', { text: '12' }); }, 400);
    await k.snap('start');
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    const [x0, y0, x1, y1] = P('BS_BOX', '1230,390,1450,740');
    await k.caption('Press X and drag a box over the cage', 1);
    await k.key('x');
    await hold(rec, 600);
    await k.drag(x0, y0, x1, y1, 14);
    await k.waitUi(`/[2-9]\\d* selected|\\d{2,} selected/.test(document.querySelector('.subd-panel')?.textContent || '')`, 'the box'); await k.settle(800);
    await k.snap('boxed');
    await hold(rec, 1800);
    await k.caption('Every point inside is picked: move them together', 2);
    for (let i = 0; i < 2; i++) { await k.clickEl(`document.querySelector('[data-move="+Z"]')`, 'left', 500); await k.waitUi(ready, 'the move'); await k.settle(1200); }
    await k.snap('moved');
    rec.mark('poster');
    await hold(rec, 2800);
    if (process.env.CLIP_DRY) return { id: 'subd-box-select', dry: true };
    return rec.finish('subd-box-select', ctx.outDir, ctx.posterDir);
  },
};
