// A file saved with a rollback position opens rolled back; Roll forward builds the rest.
import { boundaryDoc, open } from './boundarySheets.mjs';
import { PRESET } from './clipkit.mjs';

export default {
  id: 'opens-rolled-back', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await open(rec, ctx, { ...boundaryDoc.four(), rollback: 6 }, { ...PRESET, ribbon: 'full', toolRail: false });
    await k.snap('253a'); await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('This file was saved rolled back: it opens that way, and the tree shows where the model stops', 1);
    rec.mark('poster'); await rec.wait(3500);
    await k.caption('Roll forward builds the rest', 2);
    await k.clickEl(`document.querySelector('.rb-fwd')`, 'left', 500);
    await k.settle(1800); await k.snap('253b'); await rec.wait(3000); await k.caption('');
  },
};
