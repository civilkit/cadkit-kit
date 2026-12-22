// Thicken opens its panel with a 1 mm wall: add surfaces by clicking them, see the largest wall that fits, and change the thickness.
import { boundaryDoc, open, pick, button, CARD } from './boundarySheets.mjs';

export default {
  id: 'thicken-panel', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await open(rec, ctx, boundaryDoc.four());
    const log = async (label) => console.log(label, await ctx.page.eval(`JSON.stringify({ card: document.querySelector('${CARD}')?.innerText.replace(/\\n+/g, ' | ') })`));
    const type = async (v) => {
      await k.clickEl(`document.querySelector('input[name="thickness"], [data-path="thickness"] input, input[data-path="thickness"]')`, 'left', 200);
      await k.step(() => ctx.page.eval(`document.activeElement.select(); 0`), 100);
      await k.typeOut(v);
      await k.step(() => ctx.page.key('Tab'), 300);
    };
    await rec.begin(); rec.x = 1300; rec.y = 800;
    await k.caption('Click a surface, then Surfaces > Thicken', 1);
    await pick(k, ctx, [0, -25, 12]);
    await button(k, 'Thicken');
    await k.waitUi(`!!document.querySelector('[data-testid=editor-card] [data-path="surfaces"]')`, 'the Thicken panel', 120000);
    await k.settle(3000); await k.snap('258a'); await log('open');
    await k.caption('Add or remove: click more surfaces', 2);
    await k.clickEl(`document.querySelector('${CARD} [data-act="pick-surfaces"]')`, 'left', 600);
    await k.click(832, 672, 'left', 400); await k.settle(2500); await log('one more');
    await k.click(1096, 680, 'left', 400); await k.settle(2500);
    await k.snap('258b'); rec.mark('poster'); await log('added');
    await k.clickEl(`document.querySelector('${CARD} [data-act="pick-surfaces"]')`, 'left', 600);
    await k.caption('The panel says the largest wall that fits', 3);
    await k.settle(4000); await log('max');
    await k.choose(`document.querySelector('${CARD} [data-path="side"] select, ${CARD} select[data-path="side"]')`, /Back/, 900); await k.settle(5000); await log('back');
    await k.caption('A wall past the largest is refused: change it', 4);
    await type('60'); await k.settle(6000); await k.snap('258c'); await log('toobig');
    { const r = await k.rect(`[...document.querySelectorAll('${CARD} [data-path="surfaces"] .fedit-chip, ${CARD} [data-path="surfaces"] [role=listitem], ${CARD} [data-path="surfaces"] span')].find((e) => e.textContent.trim().startsWith('F2'))`); await k.step(() => ctx.page.mouse('mouseMoved', r.x, r.y), 500); await k.snap('258h'); }
    await type('1.5'); await k.settle(3000); await k.snap('258d'); await log('fixed');
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 900);
    await k.settle(3000); await k.snap('258e'); await rec.wait(1500); await k.caption('');
    console.log('features', await ctx.page.eval(`document.body.innerText.match(/Thicken[^\\n]*/g)?.join(';')`));
  },
};
