// A SolidCraft import lists one row per feature (0.8.32): the helper plane, sketch and extrude sit folded under the feature they serve.
import { kit } from './clipkit.mjs';
import { prepare, open, ready, hold } from './scfile.mjs';

export default {
  id: 'features-grouping',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    await prepare(ctx, 'suspension_model.sc');
    const { page } = ctx;
    await open(ctx, 'suspension_model.sc');   // off camera: the import takes about 2 minutes (see rebuild-progress)
    await rec.waitFor(`!!document.querySelector('.busy-overlay')`, 'the import to start', 60000);
    await rec.waitFor(ready, 'the import to end', 420000);
    await rec.waitFor(`document.querySelectorAll('.tree .row[data-id]').length > 8`, 'the feature rows', 60000);
    await page.eval(`document.querySelectorAll('.toast').forEach((e) => e.remove()); 0`);
    const k = kit(rec, ctx);
    await k.settle(1500);
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    const fam = (name) => `[...document.querySelectorAll('.tree .row')].find((e) => e.querySelector('.row-name')?.textContent.trim() === ${JSON.stringify(name)})`;
    await k.caption('A SolidCraft import: one row per feature', 1);
    await hold(rec, 4500);
    await k.caption('The plane, sketch and helper extrude it was built from are folded under it', 2);
    const chev = `(${fam('Upright L')}).querySelector('.row-chev')`;
    const r = await k.rect(chev);
    await k.glide(r.x, r.y, 4);
    rec.mark('poster');
    await k.click(r.x, r.y, 'left', 600);
    await rec.waitFor(`(${fam('Upright L')}).querySelector('.row-chev')?.getAttribute('aria-expanded') === 'true'`, 'the row to open', 15000);
    await k.settle(1000);
    await k.caption('Open one to see them', 3);
    await hold(rec, 5500);
    await k.caption('Planes and sketches you made yourself are not folded', 4);
    await hold(rec, 4500);
    if (process.env.CLIP_DRY) return { id: 'features-grouping', dry: true };
    return rec.finish('features-grouping', ctx.outDir, ctx.posterDir);
  },
};
