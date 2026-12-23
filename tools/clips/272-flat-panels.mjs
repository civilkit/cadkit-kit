// Flat panels: the skin cut into panels, laid flat, with the stretch shown and a seam allowance.
import { openPanel, openTank, savedBase64, showFile, wm } from './wireclips.mjs';

export default {
  id: 'flat-panels', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await openTank(rec, ctx, { mode: 'drape', split: 'sides', framePattern: 'sections', spacing: 40, wire: 2.5 });
    await openPanel(k);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Flat panels: the skin cut along seams and laid flat', 1);
    await k.clickEl(wm('mode-panels'), 'left', 900); await k.waitUi(wm('preview'), 'the panels', 180000); await k.settle(1500); await rec.wait(1800); await k.snap('272a');
    await k.caption('The colour is how much each part must stretch. Double curvature needs seams', 2); await rec.wait(2600);
    await ctx.page.eval(`${wm('flat-svg')}.scrollIntoView({ block: 'end' }); 0`);
    await k.caption('Add a seam allowance and the wire pattern, then save full size', 3);
    await k.step(async () => { await ctx.page.eval(`(() => { const a = ${wm('allowance')}; a.value = '8'; a.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); await k.sleep(900); }, 500);
    await k.clickEl(wm('onPanels'), 'left', 900); await k.settle(1500);
    await k.clickEl(wm('flat-svg'), 'left', 900); await k.settle(1500);
    await showFile(k, ctx, Buffer.from(await savedBase64(ctx), 'base64').toString('utf8'), 'The saved SVG: cut on the solid line, join on the dashed');
    await k.snap('272b'); rec.mark('poster'); await rec.wait(4200);
    await k.caption('');
  },
};
