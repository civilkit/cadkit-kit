// Right-click a fillet in the history: Change to chamfer, and back.
import { docs, start } from './batch58.mjs';
export default {
  id: 'fillet-to-chamfer', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.rounded());
    await k.zoom(900, 500, -3);
    const row = `document.querySelector('.tree .row[data-id="F3"]')`;
    const swap = async (re, hold) => { const r = await k.rect(row); await k.rightClick(r.x, r.y); await k.snap('263menu'); await k.clickEl(k.menuItem(re), 'left', 700); await k.settle(2500); await rec.wait(hold); };
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Right-click a fillet in the history', 1); await rec.wait(1500);
    await swap('/Change to chamfer/', 1200); await k.snap('263a'); rec.mark('poster');
    await k.caption('The same edges, now a chamfer of the same size', 2); await rec.wait(2500);
    await k.caption('And back again. It is refused if anything later would break', 3);
    await swap('/Change to fillet/', 2000); await k.snap('263b'); await k.caption('');
  },
};
