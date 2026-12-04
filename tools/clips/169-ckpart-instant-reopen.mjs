// Open a saved part and see it in seconds (0.8.32): a part saved with "Save geometry in file" shows its picture at once while the model rebuilds, and the status bar says Rebuilding.
import { kit } from './clipkit.mjs';
import { prepare, open, trimmedWait, ready, hold } from './scfile.mjs';

export default {
  id: 'instant-reopen',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    await prepare(ctx, 'suspension_model.ckpart');
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('Open a part that was saved with its geometry', 1);
    await hold(rec, 1800);
    await k.step(() => open(ctx, 'suspension_model.ckpart'), 300);
    await rec.waitFor(`document.querySelectorAll('.tree .row[data-id]').length > 8`, 'the picture', 60000);
    await k.caption('The picture is there at once', 2);
    rec.mark('poster');
    await hold(rec, 5000);
    await k.caption('The status bar says Rebuilding while the model is built behind it', 3);
    await hold(rec, 6000);
    await k.caption('When the real build ends, the picture is swapped for the model. The wait is shortened here', 4);
    await trimmedWait(rec, ctx, ready, { shown: 3500, cut: 15000 });
    await hold(rec, 4000);
    if (process.env.CLIP_DRY) return { id: 'instant-reopen', dry: true };
    return rec.finish('instant-reopen', ctx.outDir, ctx.posterDir);
  },
};
