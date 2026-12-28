// A ball trimmed flat on two sides: the drawing has both flats open (one could be drawn as round ball).
import { start } from './batch58.mjs';
import { fit } from './asmkit.mjs';
import { die } from './fix869docs.mjs';

export default {
  id: 'ball-flats', viewport: [1600, 1000],
  async run(rec, ctx) {
    const doc = { ...die(12.9, 'top', 10, 40, 40), name: 'Trimmed ball' };
    const k = await start(rec, ctx, doc);
    await fit(ctx, k);
    await rec.begin(); rec.x = 750; rec.y = 620;
    await k.caption('A ball trimmed flat on two sides', 1); await k.snap('299a'); rec.mark('poster'); await rec.wait(1500);
    await k.caption('Turn it: each side has its flat face', 2);
    for (let i = 0; i < 18; i++) { await k.drag(760, 600, 840, 600, 3); if (i % 3 === 2) await k.snap('299t' + String(i).padStart(2, '0')); }
    await rec.wait(1800);
    await k.caption('');
  },
};
