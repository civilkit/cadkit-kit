// Starting a sketch from an angled view puts the sketch square on the screen.
import { button, docs, start } from './batch58.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
export default {
  id: 'sketch-square', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.block());
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Looking at the part from an angle', 1); await rec.wait(1500);
    await k.caption('Click a face, then Sketch', 2);
    await k.click(...P('E1', '900,450'), 'left', 700); await k.clickEl(button('Sketch'), 'left', 900); await k.settle(2500); await k.snap('275a'); rec.mark('poster');
    await k.caption('The sketch comes up square: across is across', 3); await rec.wait(3500);
    await k.caption('');
  },
};
