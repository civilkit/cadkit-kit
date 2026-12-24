// Print plate: bed size and spacing in mm, in sections like the other panels.
import { docs, start } from './batch58.mjs';

export default {
  id: 'plate-sections', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, docs.pressFit());
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Export, then Print plate', 1);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => /Search commands/.test(b.textContent))`, 'left', 400);
    await k.typeOut('print plate', 40); await k.settle(800);
    await k.step(async () => { await page.eval(`document.querySelector('.pal .it')?.click(); 0`); await k.sleep(900); }, 400); await k.settle(2500);
    await k.caption('The bodies are laid out on the printer bed', 2); await k.snap('282a'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('Bed size and part spacing are typed in mm', 3); await k.snap('282b'); await rec.wait(2500);
    await k.caption('');
  },
};
