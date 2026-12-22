// Delete faces and the SubD tab (next release): the Edit SubD actions are commands now, on a SubD ribbon tab. Pick a face of the tank's cage and
// Delete faces opens the cage there (the body becomes a sheet, with a hole where the face was); then pick the creased edges in one go.
// On a motorcycle petrol tank (tools/clips/tankdoc.mjs). Positions are for 1600 x 1000: SDF_FACE is a point on a top face of the cage.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-delete-faces',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    await openTankInEditSubd(ctx, k);
    await k.clickEl(`document.querySelector('[data-mode="face"]')`, 'left', 400);
    await k.snap('start');
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('The Edit SubD actions are on a SubD tab, and in the pie and the command search', 1);
    await k.clickEl(`[...document.querySelectorAll('.rb-tabs [role="tab"], .rb-tab')].find((b) => b.textContent.trim() === 'SubD')`, 'left', 900);
    await k.snap('tab');
    const [fx, fy] = P('SDF_FACE', '1114,494');
    await k.caption('Pick a face of the cage and Delete faces: it opens, like a filler cap', 2);
    await k.click(fx, fy, 'left', 1100);
    await k.snap('picked');
    await k.clickEl(`[...document.querySelectorAll('.rb-btn')].find((b) => /Delete\\s*faces/.test(b.textContent))`, 'left', 700);
    await k.waitUi(ready, 'the delete'); await k.settle(2500);
    await k.snap('deleted');
    rec.mark('poster');
    await hold(rec, 2800);
    if (process.env.CLIP_DRY) return { id: 'subd-delete-faces', dry: true };
    return rec.finish('subd-delete-faces', ctx.outDir, ctx.posterDir);
  },
};
