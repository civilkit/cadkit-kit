// Origin axis picks (0.8.43): in the Dimension tool a point and the dotted vertical origin axis give a distance (25 mm typed); in Mirror the axis is clicked as the mirror line, with no
// construction line drawn first. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;

export default {
  id: 'origin-axis-dimension',
  viewport: [2200, 1100],
  dpr: 2,
  async run(rec, ctx) {
    const { k, P, clickMm, esc, page } = await sketchTop(rec, ctx, 'Axis');
    const SEL = BTN('Select');
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(1200);
    await k.caption('A point beside the origin axis', 1);
    await k.clickEl(SLOT('point'), 'left', 400);
    await clickMm(18, 12); await esc();
    await k.snap('210a-point');
    await rec.wait(2000);
    await k.caption('Dimension: click the point, then the dotted axis', 2);
    await k.clickEl(SLOT('dimension'), 'left', 500);
    await clickMm(18, 12);
    await clickMm(0, 30);
    await k.snap('210b-picked');
    await rec.wait(1200);
    for (const ch of '25') await k.step(() => page.key(ch), 450);
    await k.step(() => page.key('Enter'), 300);
    await k.settle();
    await k.hop(700, 950);
    await esc();
    await k.snap('210c-dim');
    await rec.wait(2500);
    await k.caption('Mirror: the axis is the mirror line', 3);
    await k.clickEl(SLOT('line'), 'left', 400);
    await clickMm(20, -10); await clickMm(40, -30); await esc();
    await k.clickEl(SEL, 'left', 400);
    await esc();
    await clickMm(30, -20);
    await k.hop(700, 950);
    await k.snap('210d-selected');
    await k.clickEl(BTN('Mirror'), 'left', 700);
    await k.hop(700, 950);
    await k.settle();
    await rec.wait(1000);
    await k.snap('210e-mirror');
    await k.glide(...P(0, -25), 3);
    await k.snap('210f-hover');
    await rec.wait(1500);
    await clickMm(0, -25);
    await k.settle();
    await k.hop(700, 950);
    await esc();
    await k.snap('210g-done');
    await k.caption('The copy appears on the other side of the axis', 4);
    rec.mark('poster');
    await rec.wait(3500);
    if (process.env.CLIP_PROBE) return { id: 'probe' };
    return rec.finish('origin-axis-dimension', ctx.outDir, ctx.posterDir);
  },
};
