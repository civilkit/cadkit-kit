// Sweep body: the solid a block fills while it slides, then while it turns.
import { docs, start, button } from './batch58.mjs';
export default {
  id: 'sweep-body', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.block());
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Features > Sweep body: the space a body fills as it moves', 1); await rec.wait(800);
    await k.clickEl(button('Features'), 'left', 700);
    if (await ctx.page.eval(`!!(${button('Sweep body')})`)) await k.clickEl(button('Sweep body'), 'left', 900);
    else { console.log('via search'); await k.clickEl(button('Search commands F'), 'left', 500); await k.typeOut('Sweep body', 60); await k.key('Enter'); }
    await k.settle(3000); await k.clickEl(button('Fit'), 'left', 500); await k.settle(1500); await k.snap('261a');
    await k.caption('It starts as a slide: type how far', 2); await rec.wait(2000);
    const motion = `[...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent === 'Screw'))`;
    await k.caption('Or turn it about an axis', 3);
    await k.choose(motion, /^Turn$/, 800); await k.clickEl(button('Fit'), 'left', 500); await k.settle(1500); await k.snap('261b'); rec.mark('poster');
    await rec.wait(1500);
    await k.clickEl(`document.querySelector('.editor-card .fedit-confirm')`, 'left', 900);
    await k.settle(3000); await k.clickEl(button('Fit'), 'left', 500); await k.settle(2000); await k.snap('261c'); await rec.wait(1500); await k.caption('');
  },
};
