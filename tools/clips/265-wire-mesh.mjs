// Evaluate > Wire mesh: square mesh draped over a tank, a coarser cell, another side, a picked start point.
import { tankDoc } from './tankdoc.mjs';
import { button, start } from './batch58.mjs';

const field = (id) => `document.querySelector('[data-wm="${id}"]')`;
export default {
  id: 'wire-mesh', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, tankDoc());
    const set = (id, v) => k.step(async () => { await page.eval(`(() => { const e = ${field(id)}; e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); await k.sleep(900); }, 600);
    await k.settle(1500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1500);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Evaluate > Wire mesh', 1); await rec.wait(1000);
    await k.clickEl(button('Evaluate'), 'left', 700); await k.clickEl(button('Wire mesh'), 'left', 700); await k.settle(2500);
    await k.snap('265a'); rec.mark('poster');
    await k.caption('Square mesh laid over the side you are looking at, coloured by how far each cell skews', 2); await rec.wait(2800);
    await k.caption('Change the cell size or wire gauge and it redraws, with length and weight', 3);
    await set('cell', '20'); await set('wire', '1.6'); await k.snap('265b'); await rec.wait(1800);
    await k.caption('Cover another side', 4); await set('side', '+z'); await k.snap('265c'); await rec.wait(1800);
    await k.caption('Pick where the mesh is fixed first', 5);
    await k.clickEl(field('pick'), 'left', 500); await k.click(1050, 500, 'left', 900); await k.settle(1500); await k.snap('265d'); await rec.wait(1500);
    await k.caption('Export the flat blank (SVG, DXF) and a printable former', 6);
    await page.eval(`${field('former')}.scrollIntoView({ block: 'end' }); 0`); await k.clickEl(field('former'), 'left', 900); await k.waitUi(`document.querySelector('[data-wm="pieces"]')`, 'the former'); await page.eval(`document.querySelector('[data-wm="pieces"]').scrollIntoView({ block: 'end' }); 0`); await rec.wait(2000); await k.snap('265e');
    await k.caption('');
  },
};
