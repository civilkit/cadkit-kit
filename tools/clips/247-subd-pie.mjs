// SubD pie menu (next release): R opens a pie (tap or hold) of the Edit SubD actions; a flick from the centre picks one, and a slice that cannot run now is
// greyed with its reason. On a motorcycle petrol tank (tools/clips/tankdoc.mjs). Positions are for 1600 x 1000: SPIE_EDGE is a cage edge.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-pie',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    // tap R: the pie opens under the pointer and stays open; a flick towards slice i of 8 (0 at the top, clockwise) and a click picks it
    const pie = async (x, y, i, caption) => {
      await k.glide(x, y, 3);
      await k.key('r');
      await k.settle(900);
      await k.snap('open' + i);
      if (caption) await k.caption(caption, 0);
      const a = (i / 8) * Math.PI * 2;
      await k.glide(x + Math.sin(a) * 110, y - Math.cos(a) * 110, 6);
      await hold(rec, 900);
      await k.snap('flick' + i);
      await k.step(async () => { await page.mouse('mousePressed', x + Math.sin(a) * 110, y - Math.cos(a) * 110, 'left'); await page.mouse('mouseReleased', x + Math.sin(a) * 110, y - Math.cos(a) * 110, 'left'); }, 300);
      await k.waitUi(ready, 'the pie pick'); await k.settle(1800);
    };
    await openTankInEditSubd(ctx, k);
    await k.snap('start');
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    const [ex, ey] = P('SPIE_EDGE', '1150,452');
    await k.caption('SubD pie: pick an edge, then press R', 1);
    await k.click(ex, ey, 'left', 1200);
    await pie(ex + 120, ey + 150, 1, 'Flick to a slice: Select ring');
    await k.snap('ring');
    await hold(rec, 1200);
    await pie(ex + 120, ey + 150, 4, 'Flick again: Crease');
    await k.snap('creased');
    rec.mark('poster');
    await hold(rec, 2500);
    if (process.env.CLIP_DRY) return { id: 'subd-pie', dry: true };
    return rec.finish('subd-pie', ctx.outDir, ctx.posterDir);
  },
};
