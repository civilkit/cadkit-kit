// Thicken on several picked surfaces: one Thicken each.
import { boundaryDoc, open, pick, button } from './boundarySheets.mjs';

export default {
  id: 'thicken-several', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await open(rec, ctx, boundaryDoc.two());
    await k.snap('252a'); await rec.begin(); rec.x = 1300; rec.y = 800;
    await k.caption('Click one surface, then Shift+click another', 1);
    await rec.wait(1200);
    await pick(k, ctx, boundaryDoc.faceAt[0]); await pick(k, ctx, boundaryDoc.faceAt[1], true);
    await rec.wait(900); await k.snap('252b');
    await k.caption('Surfaces > Thicken makes one Thicken for each of them', 2);
    await button(k, 'Thicken');
    await k.settle(2500); await k.snap('252c'); rec.mark('poster');
    await rec.wait(3000); await k.caption('');
  },
};
