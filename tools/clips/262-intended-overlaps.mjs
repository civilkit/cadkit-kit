// Interference: a press fit marked as intended leaves only the real clashes.
import { docs, start, button } from './batch58.mjs';
export default {
  id: 'intended-overlaps', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.pressFit(), { drawerHeight: 330 });
    await k.zoom(900, 500, 3);
    await rec.begin(); rec.x = 900; rec.y = 500;
    await k.caption('Evaluate > Overlap: which bodies share volume', 1); await rec.wait(1000);
    await k.clickEl(button('Evaluate'), 'left', 900); await k.settle(800); await k.snap('262e');
    await k.clickEl(button('Overlap'), 'left', 900);
    await k.settle(2500); await k.snap('262a');
    const run = `document.querySelector('.insp-card[aria-label="Interference check"] .insp-bar .btn')`;
    if (!(await ctx.page.eval(`!!document.querySelector('[data-testid="overlap-mark"]')`))) { await ctx.page.eval(`${run}?.scrollIntoView({ block: 'center' }); 0`); await k.clickEl(run, 'left', 900); }
    await k.settle(3000); await ctx.page.eval(`document.querySelector('.insp-card[aria-label="Interference check"]')?.scrollIntoView({ block: 'start' }); 0`); await k.settle(800); await k.snap('262b');
    await k.caption('The pin is a press fit: mark it as intended', 2); rec.mark('poster'); await rec.wait(2000);
    await k.clickEl(`document.querySelector('[data-testid="overlap-mark"]')`, 'left', 900);
    await k.settle(1500); await ctx.page.eval(`document.querySelector('[data-testid="overlaps-intended"] summary')?.click(); 0`); await k.settle(800); await k.snap('262c');
    await k.caption('Only the real clashes are counted. It comes back if the overlap grows', 3); await rec.wait(3000); await k.caption('');
  },
};
