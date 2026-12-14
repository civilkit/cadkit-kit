// Perforate (0.8.44): the editor reads back the open area of the grid as it changes, and the cut follows. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { doc } from './102-cell-grid-keep-partial.mjs';

export default {
  id: 'perforate-open-area',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    const CARD = `[data-testid=editor-card]`;
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A perforated plate', 1);
    await hold(3000);
    await k.caption('Open the Perforate (cell grid) editor: it shows the open area', 2);
    const row = k.row(/cell grid/i);
    const r = await k.rect(row);
    await k.glide(r.x, r.y, 3);
    await k.step(() => page.eval(`(${row}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the editor', 30000);
    await k.waitUi(`!!document.querySelector('[data-testid="cell-grid-open"]')`, 'the open area readout', 120000);
    await k.settle(1500);
    await k.snap('214a-open');
    rec.mark('poster');
    await hold(4000);
    await k.caption('Make the wall between holes thinner: the open area goes up', 3);
    const F = `document.querySelector('${CARD} label[data-path="web"] input')`;
    const f = await k.rect(F);
    await k.click(f.x, f.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '1' }), 500);
    await k.step(() => page.key('Tab'), 250);
    await k.settle(2500);
    await k.snap('214b-bigger');
    await hold(6000);
    if (process.env.CLIP_DRY) return { id: 'perforate-open-area', dry: true };
    return rec.finish('perforate-open-area', ctx.outDir, ctx.posterDir);
  },
};
