// SubD plane (next release): a flat SubD sheet is the start of a body panel. Cut it in half and mirror it, then lift one point of the
// half: the other side follows. Positions are for 1600 x 1000: SP_PT is a cage point of the kept half, near its middle.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-plane',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.seenVersion', '0.8.50'); } catch {}` });
    await ctx.openApp();
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.start-card,.toast{display:none !important}'; document.head.appendChild(st); document.querySelector('.start-close')?.click(); return 1; })()`);
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    const flyout = `document.querySelector('.slot[data-slot="subd"] .slot-more')`;
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('SubD plane: a flat sheet, the start of a body panel', 1);
    await hold(rec, 1500);
    await k.clickEl(flyout, 'left', 700);
    await k.snap('flyout');
    await k.clickEl(`[...document.querySelectorAll('.slot-row')].find((r) => /SubD plane/.test(r.textContent))`, 'left', 700);
    await k.waitUi(ready, 'the plane'); await k.settle(2500);
    await k.snap('plane');
    await hold(rec, 1800);
    await k.caption('Cut in half and mirror: work one half, both sides follow', 2);
    await k.clickEl(`document.querySelector('[data-act="halfmirror"]')`, 'left', 700);
    await k.waitUi(ready, 'the cut'); await k.settle(2500);
    await k.snap('cut');
    await hold(rec, 1500);
    const [px, py] = P('SP_PT', '1242,552');
    await k.caption('Pick a point of the half and lift it', 3);
    await k.click(px, py, 'left', 900);
    await k.snap('picked');
    for (let i = 0; i < 3; i++) { await k.clickEl(`document.querySelector('[data-move="+Z"]')`, 'left', 500); await k.waitUi(ready, 'the lift'); await k.settle(1200); }
    await k.snap('lifted');
    rec.mark('poster');
    await hold(rec, 3000);
    if (process.env.CLIP_DRY) return { id: 'subd-plane', dry: true };
    return rec.finish('subd-plane', ctx.outDir, ctx.posterDir);
  },
};
