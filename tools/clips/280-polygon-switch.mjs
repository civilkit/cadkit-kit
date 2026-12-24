// Polygon: M (or a tap on the switch) measures the radius to a corner or to a side.
import { docs, start } from './batch58.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const sw = `document.querySelector('[data-testid="field-mode"]')`;
export default {
  id: 'polygon-switch', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, { ...docs.block(), name: 'Part1', features: [] });
    await ctx.page.send('Page.reload'); await rec.waitFor(`!!document.querySelector('.start-card, .status')`, 'the app'); await k.settle(2000);
    // the start card offers the sketch; the polygon tool is on the sketch ribbon
    const byText = (re) => `[...document.querySelectorAll('button, [role=tab]')].find((b) => ${re}.test((b.getAttribute('aria-label') || b.textContent).trim()) && b.getBoundingClientRect().width > 0)`;
    await k.clickEl(byText('/Top Plane/'), 'left', 500); await k.settle(2500);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => /Search commands/.test(b.textContent))`, 'left', 300); await k.typeOut('polygon', 30); await k.settle(800);
    console.log('PAL', await page.eval(`[...document.querySelectorAll('.pal .it')].map((e) => e.textContent).join(' | ')`));
    await k.step(async () => { await page.eval(`document.querySelector('.pal .it')?.click(); 0`); await k.sleep(900); }, 300); await k.settle(1200);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.snap('280a');
    await k.caption('Polygon: click the centre', 1); await k.click(...P('C', '900,580'), 'left', 900);
    await k.glide(...P('R', '1100,580'), 4); await k.settle(800); await k.snap('280b'); rec.mark('poster'); await rec.wait(1600);
    await k.caption('M switches the radius: to a corner, or to a side', 2);
    await k.key('m'); await k.glide(...P('R', '1100,580'), 2); await k.settle(800); await k.snap('280c'); await rec.wait(2200);
    await k.caption('A typed radius is kept as a dimension', 3); await k.key('2'); await rec.wait(250); await k.step(async () => { await page.key('5'); await k.sleep(900); await page.key('Enter'); }, 400); await k.settle(900); await k.click(...P('R', '1100,580'), 'left', 700); await k.settle(1800); await k.settle(1500); await k.snap('280d'); await rec.wait(2500);
    await k.caption('');
  },
};
