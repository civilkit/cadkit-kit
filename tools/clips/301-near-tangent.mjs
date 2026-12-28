// An arc that meets its line a little off tangent (0.1 degrees): the round along the rim is one clean band.
import { start } from './batch58.mjs';
import { plate } from './fix869docs.mjs';

export default {
  id: 'near-tangent', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const doc = plate(0.002, 'fillet');
    doc.features[2].suppressed = true;
    const k = await start(rec, ctx, doc);
    await k.key('z'); await k.settle(1500);
    await rec.begin(); rec.x = 800; rec.y = 600;
    await k.caption('This arc meets its straight edges 0.1 degrees off tangent', 1); await k.snap('301a'); await rec.wait(2000);
    await k.caption('Round its edges', 2);
    const row = await k.rect(`document.querySelector('.tree .row[data-id="F3"] .row-name')`); await k.glide(row.x, row.y, 3); await rec.wait(500);   // the row's buttons move in on hover
    await k.clickEl(`document.querySelector('.tree .row[data-id="F3"] button.row-sup')`, 'left', 700); await k.settle(1500); await k.glide(760, 760, 4); await k.settle(1500); await k.snap('301b');
    await k.caption('One clean round all the way', 3); await rec.wait(1500);
    await k.snap('301c'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('');
  },
};
