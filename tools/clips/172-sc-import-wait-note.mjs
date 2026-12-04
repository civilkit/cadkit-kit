// The import line says when it is waiting (0.8.33): when a SolidCraft import has not moved to the next feature for 15 seconds, the line adds how long ago the last feature finished.
// The real import of the owner's file; the early waiting is cut (and captioned), the stalled moment is shown on the real clock.
import { kit } from './clipkit.mjs';
import { prepare, open, trimmedWait, hold } from './scfile.mjs';

const QUIET = `/last feature finished/i.test(document.querySelector('.busy-overlay')?.textContent || '')`;

export default {
  id: 'import-wait-note',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    await prepare(ctx, 'suspension_model.sc');
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('Open a large SolidCraft part', 1);
    await hold(rec, 1500);
    await k.step(() => open(ctx, 'suspension_model.sc'), 800);
    await rec.waitFor(`!!document.querySelector('.busy-overlay')`, 'the progress line', 60000);
    await k.caption('The import runs feature by feature. The early waiting is cut here', 2);
    await trimmedWait(rec, ctx, QUIET, { shown: 2000, cut: 8000 });
    await k.caption('A long feature: after 15 seconds the line says when the last one finished', 3);
    rec.mark('poster');
    await hold(rec, 9000);
    await k.caption('So a long feature is not mistaken for a stuck import. The clock is real', 4);
    await hold(rec, 5000);
    if (process.env.CLIP_DRY) return { id: 'import-wait-note', dry: true };
    return rec.finish('import-wait-note', ctx.outDir, ctx.posterDir);
  },
};
