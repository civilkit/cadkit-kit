// SubD solids (0.8.34): SubD box makes a smooth solid from a cage the part keeps; the tree note says how many faces are exact and the largest deviation of the rest.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';

export default {
  id: 'subd-create',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.seenVersion', '0.8.33'); } catch {}` });
    await ctx.openApp();
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.start-card{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 600;
    await k.caption('First release of SubD integration', 1);
    await hold(rec, 2000);
    await k.caption('SubD box makes a smooth solid from a cage of points and faces', 2);
    await k.clickEl(`document.querySelector('[aria-label="SubD box"]')`, 'left', 600);
    await k.waitUi(`document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the SubD solid');
    await k.settle(2500);
    await k.glide(1480, 760, 3);
    await k.caption('The cage stays with the part; the solid is made of smooth B-spline faces', 3);
    rec.mark('poster');
    await hold(rec, 5500);
    await k.caption('Faces on regular parts of the cage are exact; the rest are a measured approximation, noted in the tree', 4);
    await hold(rec, 5500);
    if (process.env.CLIP_DRY) return { id: 'subd-create', dry: true };
    return rec.finish('subd-create', ctx.outDir, ctx.posterDir);
  },
};
