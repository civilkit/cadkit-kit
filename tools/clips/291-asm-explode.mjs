// An imported assembly is a real assembly: exploded view and bill of materials.
import { button, docs, start } from './batch58.mjs';
import { dropAssembly, fit, importButton } from './asmkit.mjs';

export default {
  id: 'asm-explode', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.block());
    await dropAssembly(ctx, k); await k.settle(800); await ctx.page.eval(`${importButton}.click(); 0`);
    await k.waitUi(`!document.querySelector('[data-testid=asm-import]')`, 'the import', 120000); await k.settle(3000); await fit(ctx, k);
    await k.clickEl(button('Assembly'), 'left', 500); await k.settle(800);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('The imported components work like any assembly: a bill of materials', 1);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => b.textContent.trim() === 'BOM')`, 'left', 900); await k.settle(2000); await k.snap('291a'); await rec.wait(2200);
    await k.caption('And an exploded view', 2);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => b.textContent.trim() === 'Explode')`, 'left', 900); await k.settle(2500); await k.step(async () => { await ctx.page.eval(`(() => { const e = document.querySelector('.tree-wrap input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, String(Number(e.min) + (Number(e.max) - Number(e.min)) * 0.1)); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); await k.sleep(900); }, 500); await k.key('z'); await k.settle(1800); await k.snap('291b'); rec.mark('poster'); await rec.wait(2800);
    await k.caption('');
  },
};
