// The two new motion samples: a slider-crank turned by its slider, and a pin in a slot.
import { button } from './batch58.mjs';
import { kit, realButtons } from './clipkit.mjs';
import { hideTips } from './wireclips.mjs';

const range = `document.querySelector('input[type=range]:not([disabled])')`;
export default {
  id: 'motion-samples', viewport: [1600, 1000],
  async run(rec, ctx) {
    realButtons(ctx.page);
    const k = kit(rec, ctx);
    const drive = async (values) => { for (const v of values) await k.step(async () => { await ctx.page.eval(`(() => { const r = ${range}; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '${v}'); r.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); await k.sleep(350); }, 120); };
    await ctx.openApp(); await ctx.openSample('assembly-slider-crank'); await k.settle(2000); await hideTips(ctx);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('New sample: a slider-crank. Open the Motion tab', 1); await rec.wait(800);
    await k.clickEl(button('Motion'), 'left', 900); await k.settle(2500); await rec.wait(700);
    await k.clickEl(button('Sliders'), 'left', 900); await k.settle(2500); await k.snap('273b'); console.log('RANGES', await ctx.page.eval(`[...document.querySelectorAll('input[type=range]')].map((r) => (r.getAttribute('aria-label') || '?') + ':' + r.min + '..' + r.max + (r.disabled ? ' off' : '')).join(' | ')`));
    await k.caption('Turn the crank with its slider and the pin runs along the slot', 2);
    await drive([0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360].map((v) => v)); await rec.wait(500); await drive([30, 60, 90]); await k.snap('273a'); rec.mark('poster'); await rec.wait(1200);
    await k.caption('');
  },
};
