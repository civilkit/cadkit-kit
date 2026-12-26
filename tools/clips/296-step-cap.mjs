// A STEP ball with its top sliced flat: it came in as only the small cap, with no error; now the whole ball and its volume.
import { readFileSync } from 'node:fs';
import { button, start } from './batch58.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const b64 = readFileSync(new URL('./assets/ball-flat.step', import.meta.url)).toString('base64');
export default {
  id: 'step-cap', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, { ...newDoc('Part1', []), upAxis: 'z' });
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{bottom:auto !important;top:130px !important}'; document.head.appendChild(st); return 1; })()`);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A STEP file of a ball with its top sliced flat', 1); await rec.wait(2000);
    const IMPORT = `[...document.querySelectorAll('[role="dialog"] button, .dlg button')].find((b) => b.textContent.trim() === 'Import')`;
    await rec.skip(async () => {
      await page.eval(`(() => { const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], 'ball-flat.step')); for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); return 0; })()`);
      await rec.waitFor(`!!${IMPORT}`, 'the import choice', 60000);
    });
    await k.caption('Drop it on the window and import it', 2); await rec.wait(1200);
    await k.clickEl(IMPORT, 'left', 700);
    await k.waitUi(`/Faces [1-9]/.test(document.querySelector('.status')?.textContent || '')`, 'the ball to build', 120000); await k.settle(1500);
    await k.caption('The whole ball, with its flat top', 3);
    await k.click(1566, 397, 'left', 500); await k.settle(1200); await k.key('z'); await k.settle(1500); await rec.wait(2000);
    await k.drag(1000, 520, 1000, 580, 10); await k.settle(800); await rec.wait(2000);
    await k.snap('296a');
    await k.caption('Mass shows its volume', 4);
    await k.clickEl(button('Evaluate'), 'left', 700); await k.settle(800);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => b.textContent.trim() === 'Mass')`, 'left', 900); await k.settle(2500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1500); await rec.wait(1500);
    await k.snap('296b'); rec.mark('poster'); await rec.wait(3500);
    await k.caption('');
    return rec.finish('step-cap', ctx.outDir, ctx.posterDir);
  },
};
