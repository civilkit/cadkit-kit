// Point-to-line dimension (0.8.43): a line and a point above it; the Dimension tool is clicked on the point, then the line, 35 Enter. The dimension draws the perpendicular with its
// pill beside it; the pill is dragged to the other side, then a constraint glyph is dragged away and double-clicked to send it back. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

export default {
  id: 'dimension-pills-movable',
  viewport: [2200, 1100],
  dpr: 2,
  async run(rec, ctx) {
    const { k, P, clickMm, esc, page } = await sketchTop(rec, ctx, 'Pills');
    const SEL = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Select' && b.getBoundingClientRect().width > 0)`;
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(1200);
    await k.caption('A line and a point above it', 1);
    await k.clickEl(SLOT('line'), 'left', 400);
    await clickMm(-30, -10); await clickMm(30, -10); await esc();
    await k.clickEl(SLOT('point'), 'left', 400);
    await clickMm(10, 14); await esc();
    await k.snap('209a-drawn');
    await rec.wait(2000);
    await k.caption('Dimension: click the point, then the line, type 35', 2);
    await k.clickEl(SLOT('dimension'), 'left', 500);
    await clickMm(10, 14);
    await clickMm(-15, -10);
    await k.snap('209b-picked');
    await rec.wait(1200);
    for (const ch of '35') await k.step(() => page.key(ch), 450);
    await k.step(() => page.key('Enter'), 300);
    await k.settle();
    await k.hop(700, 900);
    await esc();
    await k.snap('209c-dim');
    await rec.wait(3000);
    await k.caption('Drag the pill: the dimension line moves with it', 3);
    await k.drag(1324, 570, 1120, 600, 7);
    await k.hop(700, 950);
    await k.snap('209d-pill');
    rec.mark('poster');
    await rec.wait(2500);
    await k.caption('A constraint glyph can be moved too', 4);
    await k.drag(1237, 774, 1420, 850, 7);
    await k.hop(700, 950);
    await k.snap('209e-glyph');
    await rec.wait(2500);
    await k.caption('Double-click it to send it back', 5);
    await k.glide(1420, 850, 3);
    for (let i = 0; i < 2; i++) await k.step(async () => { for (const [t, bt] of [['mousePressed', 1], ['mouseReleased', 0]]) await page.send('Input.dispatchMouseEvent', { type: t, x: 1420, y: 850, button: 'left', buttons: bt, clickCount: i + 1 }); }, 90);
    await k.hop(700, 950);
    await k.settle();
    await k.snap('209f-back');
    await rec.wait(3000);
    if (process.env.CLIP_PROBE) return { id: 'probe' };
    if (process.env.CLIP_DRY) return { id: 'dimension-pills-movable', dry: true };
    return rec.finish('dimension-pills-movable', ctx.outDir, ctx.posterDir);
  },
};
