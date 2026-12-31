// Physics in the Motion tab: the tennis ball sample falls and bounces, then Reset puts it back.
import { readFileSync } from 'node:fs';
import { openDoc, kit } from './clipkit.mjs';
const name = 'tennis-balls';
const doc = () => JSON.parse(readFileSync(new URL(`../../apps/cad/public/samples/assembly-${name}.ckpart`, import.meta.url), 'utf8'));
export default {
  id: 'physics-bounce', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const d = doc();
    await openDoc(ctx, d, { workspace: null, name: d.name ?? name });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    rec.x = 1300; rec.y = 800;
    await k.clickEl(`[...document.querySelectorAll('[role=tab], .ribbon-tab, button')].find((b) => b.textContent.trim() === 'Motion' && b.getBoundingClientRect().width > 0)`, 'left', 600);
    await k.settle(1200);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Physics' && b.getBoundingClientRect().width > 0)`, 'left', 600);
    await k.settle(1500);
    await page.eval(`(() => { const s = document.querySelector('[data-section="motion.physics"]'); s?.scrollIntoView({ block: 'start' }); document.querySelector('[data-testid=physics-ground]').click(); })()`);
    await page.key('z');
    await k.settle(2000);
    const PLAY = `document.querySelector('[data-testid=physics-section] button')`;
    const RESET = `document.querySelectorAll('[data-testid=physics-section] button')[1]`;
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    await rec.begin();
    await k.caption('Motion tab, Physics: two tennis balls above a court', 1);
    await hold(2000);
    rec.mark('poster');
    await k.caption('Press Play: they fall and bounce', 2);
    await k.clickEl(PLAY, 'left', 300);
    await hold(4500);
    await k.caption('The pressurized ball is set to bounce higher than the pressureless one', 3);
    await k.clickEl(RESET, 'left', 500);
    await k.clickEl(PLAY, 'left', 300);
    await hold(4500);
    await k.caption('Reset puts everything back where the model has it', 4);
    await k.clickEl(RESET, 'left', 500);
    await hold(2000);
    if (process.env.CLIP_DRY) return { id: 'physics-bounce', dry: true };
    return rec.finish('physics-bounce', ctx.outDir, ctx.posterDir);
  },
};
