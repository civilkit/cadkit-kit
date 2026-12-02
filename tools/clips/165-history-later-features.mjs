// History: Later features (0.8.31). A bracket (plate, hole centres, holes, rim fillet): the Plate's depth is edited from 12 to 8 mm, the History drawer shows the
// entry with a chip and, expanded, the later features with what happened to each (inferred from the result, v1); then Undo and Redo. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { doc } from './130-export-history-script.mjs';

const CARD = `[data-testid=editor-card]`;
export default {
  id: 'history-later-features',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, drawerOpen: false }, name: 'Bracket' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    const ROW = `[...document.querySelectorAll('.tree .row[data-id]')].find((r) => r.dataset.id === 'F2').querySelector('.row-edit')`;
    if (process.env.CLIP_PROBE) {
      await k.clickEl(ROW, 'left', 500);
      await k.settle(1000);
      await k.snap('h0-row');
      console.error('CARD', await page.eval(`!!document.querySelector('${CARD}')`));
      return { id: 'history-later-features', probe: true };
    }
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A bracket: plate, hole centres, holes, rim fillet', 1);
    await hold(1800);
    await k.caption('Edit an earlier feature: the Plate, 12 mm to 8 mm', 2);
    await k.clickEl(ROW, 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the editor', 90000);
    const F = `document.querySelector('${CARD} label[data-path="depth"] input')`;
    const r = await k.rect(F);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '8' }), 400);
    await k.step(() => page.key('Tab'), 250);
    await k.settle(1500);
    await k.snap('h1-edited');
    await k.hop(1400, 900);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 700);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 90000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await hold(1200);
    await k.caption('Open History: the edit, and what happened to the later features', 3);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => /^Drawer/.test(b.textContent.trim()))`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.hist-log, .hlog')`, 'the drawer');
    await k.step(() => page.eval(`[...document.querySelectorAll('.dtab')].find((b) => /history/i.test(b.textContent))?.click(); 0`), 500);
    await k.settle();
    await k.waitUi(`!!document.querySelector('.he details.later')`, 'the later features');
    await k.step(() => page.eval(`document.querySelectorAll('.he details.later').forEach((d) => { d.open = true; }); const l = [...document.querySelectorAll('.he')].pop(); l?.scrollIntoView({ block: 'nearest' }); 0`), 300);
    await k.hop(1400, 900);
    await noTip();
    console.error('HIST', await page.eval(`document.querySelector('.hlog')?.innerText.replace(/\\s+/g, ' | ')`));
    await k.snap('h2-history');
    rec.mark('poster');
    await hold(2000);
    await k.caption('Inferred from the rebuilt result (v1), not a guarantee', 4);
    await hold(2000);
    await k.caption('Undo and Redo: the entry, and its list, come back', 5);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Undo"]')?.click(); 0`), 900);
    await k.settle();
    await k.snap('h3-undone');
    await hold(1500);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Redo"]')?.click(); 0`), 900);
    await k.settle();
    await k.snap('h4-redone');
    await hold(2000);
    if (process.env.CLIP_DRY) return { id: 'history-later-features', dry: true };
    return rec.finish('history-later-features', ctx.outDir, ctx.posterDir);
  },
};
