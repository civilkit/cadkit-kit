// Drop a SolidWorks assembly with its part files: the components come in placed.
import { docs, start } from './batch58.mjs';
import { dropAssembly, fit, importButton } from './asmkit.mjs';

export default {
  id: 'asm-import', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.block());
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Drop a SolidWorks assembly and its part files on the window', 1); await rec.wait(1200);
    await dropAssembly(ctx, k); await k.settle(1200); await k.snap('289a'); await rec.wait(2000);
    await k.caption('It lists the parts it needs. Import', 2); await k.clickEl(importButton, 'left', 900);
    await k.waitUi(`!document.querySelector('[data-testid=asm-import]')`, 'the import', 120000); await k.settle(3000); await fit(ctx, k);
    await k.caption('The components come in where the assembly had them', 3); await k.settle(800); await k.snap('289b'); rec.mark('poster'); await rec.wait(2800);
    await k.caption('');
  },
};
