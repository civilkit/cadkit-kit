// The Variables panel lists the parameters nothing uses and deletes them in one step.
import { docs, start, button } from './batch58.mjs';
export default {
  id: 'unused-parameters', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.spare());
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Open Variables', 1);
    await k.clickEl(button('Variables'), 'left', 900); await k.settle(1500); await k.snap('264a');
    await k.caption('The panel says which parameters nothing uses', 2); rec.mark('poster'); await rec.wait(2500);
    await k.clickEl(`document.querySelector('[data-testid="vars-delete-unused"]')`, 'left', 900);
    await k.settle(2000); await k.snap('264b');
    await k.caption('Gone in one step, and Undo brings them back', 3); await rec.wait(2500); await k.caption('');
  },
};
