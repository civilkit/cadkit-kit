// Wire frame: the skin becomes single wires, in a choice of patterns, and can be added to the model.
import { openPanel, openTank, select, wm } from './wireclips.mjs';

export default {
  id: 'wire-frame', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await openTank(rec, ctx, { mode: 'drape', framePattern: 'hexagons', spacing: 30, wire: 2.5 });
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Evaluate > Wire mesh, then Wire frame', 1);
    await openPanel(k); await k.clickEl(wm('mode-frame'), 'left', 800); await k.settle(1500); await rec.wait(1200);
    await k.caption('The whole skin as wires: hexagons', 2); await rec.wait(1800); await k.snap('270a'); rec.mark('poster');
    await k.caption('Or triangles, or flat sections', 3);
    await select(k, ctx, 'framePattern', 'triangles'); await k.settle(2000); await rec.wait(1300);
    await select(k, ctx, 'framePattern', 'sections'); await k.settle(2000); await rec.wait(1300); await k.snap('270b');
    await k.caption('Add the wires to the model as a body', 4);
    await select(k, ctx, 'framePattern', 'hexagons'); await k.settle(2000);
    await k.clickEl(wm('addBodies'), 'left', 900); await k.settle(2000); await k.clickEl(wm('close'), 'left', 700); await k.settle(2000); await k.snap('270c'); await rec.wait(2500);
    await k.caption('');
  },
};
