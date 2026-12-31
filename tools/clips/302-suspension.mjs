// The sample double wishbone from an empty part: one click, then the wheel through its travel and the rack both ways.
import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';

export default {
  id: 'suspension', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, { format: 'ck-part', version: 1, name: 'Part', features: [] });
    const s = stills(rec, ctx);
    await s.press('Motion'); await sleep(1000); await s.press('Suspension and steering'); await sleep(4000); await s.hideTimeline();
    await s.caption('A double wishbone sample, ready in one click'); await s.shot(2);
    await s.press('Open the sample double wishbone'); await sleep(9000); await s.hideTimeline(); await s.press('Fit'); await ctx.page.key('z'); await sleep(1500);
    await ctx.page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 760, y: 420, deltaX: 0, deltaY: 260 }); await sleep(1500);
    await s.caption('Move the wheel and read camber, caster and toe'); rec.mark('poster'); await s.shot(1.2);
    await s.slide('Wheel travel', 40, 60);
    await s.caption('Then steer it'); await s.shot(1); await s.slide('Steering rack', 25, 60); await s.shot(1.5);
  },
};
