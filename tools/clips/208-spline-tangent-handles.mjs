// Spline tangent handles (0.8.43): a 3-point fit spline drawn in an open sketch shows a handle on a thin line at every fit point; the Select tool drags the middle
// handle up, so the curve leaves that point going up while the other points stay smooth. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

export default {
  id: 'spline-tangent-handles',
  viewport: [2200, 1100],
  dpr: 2,
  async run(rec, ctx) {
    const { k, P, clickMm, esc, page } = await sketchTop(rec, ctx, 'Spline');
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(1200);
    await k.caption('A spline through three points', 1);
    await k.clickEl(SLOT('spline'), 'left', 500);
    await clickMm(-30, -6); await clickMm(0, 0); await clickMm(30, -6);
    await k.key('Enter');
    await k.settle();
    await k.snap('208a-drawn');
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Select' && b.getBoundingClientRect().width > 0)`, 'left', 400);
    await esc();
    await k.hop(700, 900);
    await k.snap('208b-handles');
    rec.mark('poster');
    await rec.wait(2500);
    await k.caption('Every point has a handle on a thin line', 2);
    await rec.wait(2500);
    await k.caption('Drag a handle: the curve leaves that point going up', 3);
    const [hx, hy] = P(0, 0);
    await k.glide(hx + 84, hy - 3, 4);
    await k.snap('208c-before');
    if (process.env.CLIP_PROBE) {
      await k.step(() => page.mouse('mousePressed', hx + 84, hy - 3), 60, false);
      for (let i = 1; i <= 6; i++) { await k.step(async () => { await page.mouse('mouseMoved', hx + 84 - 78 * i / 6, hy - 3 - 107 * i / 6); }, 200); if (i === 3) await k.snap('208m-mid'); }
      await k.snap('208n-end');
      await k.step(() => page.mouse('mouseReleased', hx + 6, hy - 110), 800);
      await k.settle(); await k.snap('208o-dropped');
      return { id: 'probe' };
    }
    await k.drag(hx + 84, hy - 3, hx + 6, hy - 110, 8);
    await k.hop(700, 900);
    await k.settle();
    await k.snap('208d-after');
    if (process.env.CLIP_PROBE) { await k.step(() => page.eval(`document.querySelector('[data-action="sketch-ok"]').click(); 0`), 500); await k.settle(); await k.snap('208e-finished'); await rec.skip(() => rec.wait(3000)); return { id: 'probe', doc: await page.eval(`(() => { const d = JSON.parse(localStorage.getItem('cad.autosave.v1') || '{}').doc; return JSON.stringify(d && d.features); })()`) }; }
    await k.caption('The curve now leaves that point going up; the others stay smooth', 4);
    await rec.wait(4000);
    if (process.env.CLIP_DRY) return { id: 'spline-tangent-handles', dry: true };
    return rec.finish('spline-tangent-handles', ctx.outDir, ctx.posterDir);
  },
};
