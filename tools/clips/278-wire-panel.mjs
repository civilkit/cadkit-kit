// The Wire mesh panel, laid out again: three modes, sections that fold, help behind "?".
import { openPanel, openTank, wm } from './wireclips.mjs';

export default {
  id: 'wire-panel', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await openTank(rec, ctx, { mode: 'drape', framePattern: 'sections', spacing: 40, wire: 2.5 });
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Wire mesh, laid out again: three modes across the top', 1);
    await openPanel(k); await k.snap('278a'); rec.mark('poster'); await rec.wait(2200);
    await k.caption('Wire frame', 2); await k.clickEl(wm('mode-frame'), 'left', 900); await k.settle(2000); await rec.wait(1600);
    await k.caption('Flat panels', 3); await k.clickEl(wm('mode-panels'), 'left', 900); await k.settle(3000); await k.snap('278b'); await rec.wait(2500);
    await k.caption('');
  },
};
