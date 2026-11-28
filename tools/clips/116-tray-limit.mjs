// Tray wizard limit (0.8.21): in the Tray wizard, 99999 typed into Width (grid units) becomes 20 and the field says "The largest value is 20." Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const emptyDoc = () => ({ ...newDoc('Tray', []), upAxis: 'z' });
const CARD = `[data-testid=tray-wizard]`;
const LBL = `document.querySelector('${CARD} label[data-path="widthUnits"]')`;
const FIELD = `document.querySelector('${CARD} label[data-path="widthUnits"] input')`;

export default {
  id: 'tray-limit',
  viewport: [1400, 900],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, emptyDoc(), { workspace: null, name: 'Tray' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important} #__cap{bottom:auto !important;top:130px !important;left:72% !important;max-width:560px !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await page.eval(`[...document.querySelectorAll('[role=tab], button')].find((b) => b.textContent.trim() === 'Features').click(); 0`);
    await k.sleep(800);
    await page.eval(`document.querySelector('button[aria-label="Gear"]').closest('.slot').querySelector('.slot-more').click(); 0`);
    await k.waitUi(`!!document.querySelector('[data-testid="cmd-add-tray"]')`, 'the gear flyout', 30000);
    await page.eval(`document.querySelector('[data-testid="cmd-add-tray"]').click(); 0`);
    await k.waitUi(`!!${FIELD}`, 'the Tray wizard', 60000);
    await k.settle(2500);
    await rec.begin();
    rec.x = 1150; rec.y = 820;
    const w0 = await rec.skip(() => page.eval(`${FIELD}.value`));
    await k.caption(`The Tray wizard: Width is ${w0}`, 1);
    await k.snap('116a-open');
    await hold(4500);
    await k.caption('Type 99999 into Width', 2);
    const r = await k.rect(FIELD);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${FIELD}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '99999' }), 700);
    await k.step(() => page.key('Tab'), 250);
    await k.settle();
    await k.hop(1150, 820);
    await noTip();
    const v = await rec.skip(() => page.eval(`${FIELD}.value`));
    const cap = await rec.skip(() => page.eval(`${LBL}.getAttribute('data-capped')`));
    console.error('width after', v, '| capped:', cap);
    await k.caption(`Width becomes ${v}; the field says "${cap}"`, 3);
    await k.snap('116b-capped');
    rec.mark('poster');
    await hold(8000);
    if (process.env.CLIP_DRY) return { id: 'tray-limit', dry: true };
    return rec.finish('tray-limit', ctx.outDir, ctx.posterDir);
  },
};
