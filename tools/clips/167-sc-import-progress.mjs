// One progress line for a long rebuild (0.8.32): the real SolidCraft import, one overlay with the clock, the bar and "feature N of M" with the feature's name.
import { kit } from './clipkit.mjs';
import { prepare, open, trimmedWait, ready, hold } from './scfile.mjs';

export default {
  id: 'rebuild-progress',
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
    await k.caption('One progress line: a clock and a bar. The clock is real; the waiting is cut', 2);
    let phase = 2;
    await trimmedWait(rec, ctx, ready, {
      each: async () => {
        const txt = await ctx.page.eval(`document.querySelector('.busy-overlay')?.textContent || ''`);
        if (phase === 2 && /feature\s+\d+\s+of\s+\d+|\d+\s*\/\s*\d+/i.test(txt) && /rebuil/i.test(txt)) { phase = 3; rec.mark('poster'); await k.caption('Then "feature N of M" and the name of the feature being built', 3); }
      },
    });
    await k.caption('Done: the part is built', 4);
    await hold(rec, 4000);
    if (!rec.marks.poster) rec.mark('poster');
    if (process.env.CLIP_DRY) return { id: 'rebuild-progress', dry: true };
    return rec.finish('rebuild-progress', ctx.outDir, ctx.posterDir);
  },
};
