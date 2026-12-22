// Boundary surface from two edges: pick an edge of each sheet, make both sides tangent, change the magnitude.
import { boundaryDoc, open, pick, boundaryButton, CARD } from './boundarySheets.mjs';

export default {
  id: 'boundary-two-edges', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await open(rec, ctx, boundaryDoc.two());
    await k.snap('250a'); await rec.begin(); rec.x = 1300; rec.y = 800;
    await k.caption('Two sheets. Click an edge of one, then Shift+click an edge of the other', 1);
    await rec.wait(1500);
    await pick(k, ctx, [0, -20, 12]); await pick(k, ctx, [0, 20, 20], true);
    await rec.wait(900); await k.snap('250b');
    await k.caption('Surfaces > Boundary: the sides between the edges are made for you', 2);
    await boundaryButton(k);
    await k.snap('250c'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('Set both edges to Tangent', 3);
    for (const i of [0, 1]) await k.choose(`document.querySelector('[data-path="continuity.${i}"]')`, /Tangent/, 900);
    await k.caption('Magnitude sets how far the tangent holds', 4);
    for (const v of ['2', '0.5']) {
      for (const n of [0, 1]) {
        await k.clickEl(`document.querySelector('input[name="magnitude.${n}"], [data-path="magnitude.${n}"] input, input[data-path="magnitude.${n}"]')`, 'left', 200);
        await k.step(() => ctx.page.eval(`document.activeElement.select(); 0`), 100);
        await k.typeOut(v);
        await k.step(() => ctx.page.key('Tab'), 300);
      }
      await k.settle(1200); await k.snap('250d-' + v); await rec.wait(2000);
    }
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 900);
    await rec.wait(1500); await k.caption('');
  },
};
