// Wizard size limit (0.8.20): in the Case wizard 99999 typed into the width is set to 5000 and the field says "The largest value is 5000 mm." (a case that wide used to keep the kernel busy for about 95 s).
// Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const BTN = (label) => `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.title) === '${label}')`;
const FIELD = (path) => `document.querySelector('label[data-path="${path}"] input')`;

export default {
  id: 'wizard-limit',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Case', []), upAxis: 'z' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await k.settle();
    await rec.begin();
    rec.x = 1200; rec.y = 800;
    await k.caption('Create > Case: the wizard opens', 1);
    const g = await k.rect(BTN('Gear'));
    await k.glide(g.x, g.y, 3);
    await k.step(async () => { await page.mouse('mousePressed', g.x, g.y, 'right'); await page.mouse('mouseReleased', g.x, g.y, 'right'); }, 600);
    await k.waitUi(`!!document.querySelector('[data-testid=cmd-add-case]')`, 'the Case command');
    await hold(1500);
    await k.clickEl(`document.querySelector('[data-testid=cmd-add-case]')`, 'left', 300);
    await k.waitUi(`!!${FIELD('width')} && !!document.querySelector('[data-testid=case-wizard]')`, 'the Case wizard');
    await k.settle();
    await k.hop(1200, 800);
    await noTip();
    await k.snap('111a-wizard');
    await hold(3500);
    await k.caption('Type 99999 into the width', 2);
    const f = await k.rect(FIELD('width'));
    await k.click(f.x, f.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${FIELD('width')}; i.focus(); i.select(); })()`), 250);
    await k.typeOut('99999', 400);
    await hold(1500);
    await k.step(() => page.key('Tab'), 300);
    await k.settle();
    await k.hop(1200, 800);
    await noTip();
    console.error('WIDTH', await page.eval(`${FIELD('width')}.value + ' | ' + document.querySelector('[data-testid=case-wizard] [data-path="width"]')?.getAttribute('data-capped')`));
    await k.caption('The width is set to 5000, and the field says why', 3);
    await k.snap('111b-capped');
    rec.mark('poster');
    await hold(9000);
    if (process.env.CLIP_DRY) return { id: 'wizard-limit', dry: true };
    return rec.finish('wizard-limit', ctx.outDir, ctx.posterDir);
  },
};
