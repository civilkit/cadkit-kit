// A fillet that would come out off its radius on a thin lofted strip is refused, with what to do.
import { readFileSync } from 'node:fs';
import { start } from './batch58.mjs';

const doc = JSON.parse(readFileSync(new URL('./assets/thin-strip.ckpart', import.meta.url), 'utf8'));

export default {
  id: 'thin-fillet', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, { ...doc, name: 'Thin strip' });
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A fillet on one edge of a thin strip, where the run carries on past it', 1); await rec.wait(1800);
    await k.caption('Refused, with what to do, not built off its radius', 2);
    await k.key('\\'); await k.settle(1200);
    await k.clickEl(`[...document.querySelectorAll('[role=tab]')].find((b) => /Diagnostics/.test(b.textContent))`, 'left', 900); await k.settle(1000);
    await k.snap('287a'); rec.mark('poster'); await rec.wait(3500);
    await k.caption('');
  },
};
