// The status bar says Rebuilding once (0.8.33): while a part opens from its saved picture, the left of the status bar says Rebuilding and the Cached view item says the picture is saved with the part.
import { kit } from './clipkit.mjs';
import { prepare, open, trimmedWait, ready, hold } from './scfile.mjs';

export default {
  id: 'cached-view-chip',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    await prepare(ctx, 'suspension_model.ckpart');
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('Open a part that was saved with its geometry', 1);
    await hold(rec, 1800);
    await k.step(() => open(ctx, 'suspension_model.ckpart'), 300);
    await rec.waitFor(`document.querySelectorAll('.tree .row[data-id]').length > 8 && /rebuilding/i.test(document.querySelector('.status')?.textContent || '')`, 'the picture and Rebuilding', 60000);
    await k.caption('Look at the status bar: Rebuilding says the model is being built', 2);
    rec.mark('poster');
    await hold(rec, 6000);
    await k.caption('The Cached view item says the picture is saved with the part. Rebuilding is not shown twice', 3);
    await hold(rec, 6000);
    await k.caption('When the build ends both go away. The wait is shortened here', 4);
    await trimmedWait(rec, ctx, ready, { shown: 3000, cut: 15000 });
    await hold(rec, 3500);
    if (process.env.CLIP_DRY) return { id: 'cached-view-chip', dry: true };
    return rec.finish('cached-view-chip', ctx.outDir, ctx.posterDir);
  },
};
