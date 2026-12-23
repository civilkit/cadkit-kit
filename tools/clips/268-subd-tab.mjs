// A new part: the SubD tab has the shapes to start from. Box, then shape it.
import { button, docs, start } from './batch58.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
export default {
  id: 'subd-tab', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, { ...docs.block(), name: 'Part1', features: [] });
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A new part: open the SubD tab', 1); await rec.wait(800);
    await k.clickEl(button('SubD'), 'left', 900); await rec.wait(900);
    await k.caption('Start with a box, ball, cylinder or plane', 2);
    await k.clickEl(button('SubD box'), 'left', 900); await k.settle(3500); await k.zoom(1050, 560, 5); await k.settle(1200); await k.snap('268a'); await rec.wait(1600);
    await k.caption('Click a point of the cage and move it: the smooth skin follows', 3);
    await k.click(...P('E1', '1098,306'), 'left', 900); await k.settle(1200); await k.snap('268b');
    const plusZ = `[...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === '+' && !b.disabled && b.getBoundingClientRect().top > 420).at(-1)`;
    for (let i = 0; i < 2; i++) { await k.clickEl(plusZ, 'left', 500); await k.settle(700); }
    await k.snap('268c'); rec.mark('poster'); await rec.wait(2200);
    await k.caption('');
  },
};
