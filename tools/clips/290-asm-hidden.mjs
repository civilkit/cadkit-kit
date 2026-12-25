// A component SolidWorks had hidden opens hidden, and can be shown from the assembly list.
import { button, docs, start } from './batch58.mjs';
import { dropAssembly, fit, importButton } from './asmkit.mjs';

const row = `[...document.querySelectorAll('.asm-row')].find((r) => r.classList.contains('hid'))`;
export default {
  id: 'asm-hidden', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.block());
    await dropAssembly(ctx, k); await k.settle(800); await ctx.page.eval(`${importButton}.click(); 0`);
    await k.waitUi(`!document.querySelector('[data-testid=asm-import]')`, 'the import', 120000); await k.settle(3000); await fit(ctx, k);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A part hidden in SolidWorks stays hidden here', 1);
    await k.clickEl(button('Assembly'), 'left', 700); await k.settle(800);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => /BOM|Insert part/.test(b.textContent))`, 'left', 700); await k.settle(1500);
    await ctx.page.eval(`[...document.querySelectorAll('[role=radio], .fedit-seg-btn')].find((b) => b.textContent.trim() === 'Components')?.click(); 0`); await k.settle(1200);
    await ctx.page.eval(`${row}?.scrollIntoView({ block: 'center' }); 0`); await k.settle(600);
    await k.snap('290a'); await rec.wait(2000);
    await k.caption('Show it from the list', 2);
    await k.clickEl(`${row}?.querySelector('button[aria-pressed]')`, 'left', 900); await k.settle(2000); await k.snap('290b'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('');
  },
};
