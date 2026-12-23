// Boundary surface with nothing picked: the panel opens, each edge is clicked into its row, and the surface follows.
import { boundaryDoc, open, boundaryButton, CARD } from './boundarySheets.mjs';

export default {
  id: 'boundary-panel', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await open(rec, ctx, boundaryDoc.cap());
    const log = async (label) => console.log(label, await ctx.page.eval(`JSON.stringify({ card: document.querySelector('${CARD}')?.innerText.replace(/\\n+/g, ' | ') })`));
    // where the patch's four sides are on screen after Fit, at this viewport
    const u1 = [840, 512], u2 = [1042, 614], v1 = [946, 663], v2 = [944, 502];
    await rec.begin(); rec.x = 1300; rec.y = 800;
    await k.caption('Press Surfaces > Boundary with nothing picked', 1);
    await boundaryButton(k); await k.snap('259a'); await log('open');
    await k.caption('Click the two U curves: the surface appears', 2);
    await k.click(...u1, 'left', 300); await k.settle(2000); await log('u1');
    await k.click(...u2, 'left', 300); await k.settle(3000); await k.snap('259b'); await log('u2');
    await k.caption('The V curves are optional: click them to shape the sides', 3);
    await k.click(...v1, 'left', 300); await k.settle(2000); await log('v1');
    await k.click(...v2, 'left', 300); await k.settle(4000); await k.snap('259c'); rec.mark('poster'); await log('v2');
    await rec.wait(2000);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 900);
    await k.settle(3000); await k.snap('259d'); await log('done'); await rec.wait(1500); await k.caption('');
  },
};
