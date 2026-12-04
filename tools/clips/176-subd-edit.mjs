// Edit SubD (0.8.34): select a SubD solid and shape its cage; the smooth solid follows. Drag a point with the mouse, pick a face and extrude, crease an edge, undo one step.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';

export default {
  id: 'subd-edit',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.seenVersion', '0.8.33'); } catch {}` });
    await ctx.openApp();
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.start-card{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('First release of SubD integration', 1);
    await hold(rec, 1800);
    await k.clickEl(`document.querySelector('[aria-label="SubD box"]')`, 'left', 500);
    await k.waitUi(ready, 'the SubD solid'); await k.settle(2000);
    await k.glide(1480, 760, 3);
    await k.caption('A new SubD solid opens Edit SubD beside the tree, with its cage drawn over it', 2);
    await hold(rec, 3000);
    await k.caption('Drag a point of the cage with the mouse: the solid follows', 3);
    await k.drag(1369, 387, 1425, 305, 8);
    await k.waitUi(ready, 'the drag'); await k.settle(2000);
    await hold(rec, 1800);
    await k.clickEl(`document.querySelector('[data-mode="face"]')`, 'left', 500);
    await k.caption('Pick a face of the cage and extrude it', 4);
    await k.click(1131, 386, 'left', 900);
    await k.clickEl(`document.querySelector('[data-act="extrude"]')`, 'left', 500);
    await k.waitUi(ready, 'the extrude'); await k.settle(2000);
    await hold(rec, 1800);
    await k.clickEl(`document.querySelector('[data-mode="edge"]')`, 'left', 500);
    await k.caption('Pick an edge and crease it for a sharp edge', 5);
    await k.click(815, 492, 'left', 900);
    await k.clickEl(`document.querySelector('[data-act="crease"]')`, 'left', 500);
    await k.waitUi(ready, 'the crease'); await k.settle(2000);
    await hold(rec, 2000);
    rec.mark('poster');
    await k.caption('Every change, by drag or by button, is one undo step', 6);
    await k.clickEl(`document.querySelector('[aria-label="Undo"]') || [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Undo')`, 'left', 500);
    await k.waitUi(ready, 'the undo'); await k.settle(2000);
    await hold(rec, 3500);
    if (process.env.CLIP_DRY) return { id: 'subd-edit', dry: true };
    return rec.finish('subd-edit', ctx.outDir, ctx.posterDir);
  },
};
