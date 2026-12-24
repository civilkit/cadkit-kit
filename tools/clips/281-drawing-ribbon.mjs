// The Drawing tab's ribbon: views, notes and outputs with icons, the same as the part's.
import { docs, start } from './batch58.mjs';

const cmd = (id) => `document.querySelector('[data-testid="cmd-dwg-${id}"]')`;
export default {
  id: 'drawing-ribbon', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, docs.pressFit());
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Open the Drawing tab', 1);
    await k.clickEl(`[...document.querySelectorAll('.mode-tabs [role=tab]')][1]`, 'left', 800);
    await k.waitUi(`!!document.querySelector('.dwg-ribbon')`, 'the drawing'); await k.settle(2500); await rec.wait(1500);
    await k.caption('The drawing tools are a ribbon with icons', 2); await k.snap('281a'); await rec.wait(1800);
    await k.caption('Standard views', 3); await k.clickEl(cmd('standard'), 'left', 900);
    await k.waitUi(`document.querySelectorAll('#dwg .dwg-sheet svg').length > 0`, 'the views', 120000); await k.settle(3000); await k.snap('281b'); rec.mark('poster'); await rec.wait(2000);
    await k.caption('');
  },
};
