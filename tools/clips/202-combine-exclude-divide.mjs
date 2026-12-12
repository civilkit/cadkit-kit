// What's new 0.8.41: Combine has two more operations. Exclude keeps what the target and the tool do NOT share (both bodies, minus the overlap); Divide cuts both bodies into every piece (the part only the target has, the shared part, the part only the tool has).
// Load-tolerant (see clipkit.mjs). Probe with STOP=a and CLIP_SNAPS.
import { openDoc, kit, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const box = (n, name, w, d, h, cx, cy) => [rectSketch(`F${n}`, `${name} outline`, 'top', w, d, { cx, cy }), { type: 'extrude', id: `F${n + 1}`, name, op: n === 1 ? 'add' : 'newBody', sketch: `F${n}`, end: 'blind', depth: h }];
const doc = () => ({ ...newDoc('Block and plate', [...box(1, 'Block', 40, 40, 30, -10, 0), ...box(3, 'Plate', 30, 40, 20, 14, 0)]), upAxis: 'z' });
const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;

export default {
  id: 'combine-exclude-divide',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const d = doc();
    await openDoc(ctx, d, { workspace: null, name: d.name });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast,.tip{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    const BB = (label) => `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.title) === '${label}')`;
    const ROW = (re) => `[...document.querySelectorAll('li.body-row')].find((r) => ${re}.test(r.getAttribute('aria-label') || ''))`;
    await k.settle();
    await page.eval(`document.querySelector('button[aria-label="Zoom to fit"]')?.click(); 0`);
    await page.eval(`${BB('Bodies')}?.click(); 0`);
    await k.waitUi(`document.querySelectorAll('li.body-row').length >= 2`, 'the bodies', 60000);
    await k.settle(800);
    await k.snap('202a');
    if (process.env.STOP === 'a') return { id: 'combine-exclude-divide', dry: true };
    await rec.begin();
    rec.x = 300; rec.y = 500;
    await k.caption('Two bodies that overlap', 1);
    await hold(1800);
    await k.clickEl(ROW('/Block/'), 'left', 500);
    await rec.skip(() => page.eval(`(${ROW('/Plate/')}).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, metaKey: true })); 0`));
    await rec.wait(700);
    await k.snap('202b');
    await k.caption('Exclude: keep what they do not share', 2);
    await k.clickEl(BTN('Exclude'), 'left', 900);
    await k.settle(1500);
    await k.snap('202c');
    rec.mark('poster');
    await hold(3200);
    await k.clickEl(BB('Undo'), 'left', 900);
    await k.settle(1500);
    await k.waitUi(`document.querySelectorAll('li.body-row').length >= 2`, 'the bodies back', 60000);
    await k.clickEl(ROW('/Block/'), 'left', 500);
    await rec.skip(() => page.eval(`(${ROW('/Plate/')}).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, metaKey: true })); 0`));
    await rec.wait(700);
    await k.caption('Divide: cut both into every piece', 3);
    await k.clickEl(BTN('Divide'), 'left', 900);
    await k.settle(1500);
    await k.snap('202d');
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'combine-exclude-divide', dry: true };
    return rec.finish('combine-exclude-divide', ctx.outDir, ctx.posterDir);
  },
};
