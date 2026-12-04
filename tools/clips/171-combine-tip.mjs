// The Combine editor says what it will do (0.8.33): a tip next to Join, Cut, Intersect and Split says in words what happens to the target and the tool bodies, and a note appears at once when no tool body is picked.
// Load-tolerant (see clipkit.mjs).
import { openDoc, kit, realButtons } from './clipkit.mjs';

import { rectSketch, newDoc } from '../doc_shots_defs.mjs';
const box = (n, name, w, d, h, cx, cy) => [rectSketch(`F${n}`, `${name} outline`, 'top', w, d, { cx, cy }), { type: 'extrude', id: `F${n + 1}`, name, op: n === 1 ? 'add' : 'newBody', sketch: `F${n}`, end: 'blind', depth: h }];
const doc = () => ({ ...newDoc('Block and plate', [...box(1, 'Block', 40, 40, 30, -10, 0), ...box(3, 'Plate', 30, 40, 20, 30, 0)]), upAxis: 'z' });
const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;

export default {
  id: 'combine-tip',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const d = doc();
    await openDoc(ctx, d, { workspace: null, name: d.name });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    await k.settle();
    await page.eval(`(${BTN('Features')} || [...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.trim() === 'Features'))?.click(); 0`);
    await k.settle(800);
    console.error('BODIES', await text(`document.querySelectorAll('.tree .row[data-id]').length + ' rows; ' + [...document.querySelectorAll('button')].filter((b) => /combine/i.test(b.textContent + b.title + (b.getAttribute('aria-label') || '')) && b.getBoundingClientRect().width > 0).map((b) => b.textContent.trim() + '|' + b.title).join(' ## ')`));
    await k.snap('171a-features');
    if (process.env.STOP === 'a') return { id: 'combine-tip', dry: true };
    const BB = (label) => `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.title) === '${label}')`;
    const ROW = (re) => `[...document.querySelectorAll('li.body-row')].find((r) => ${re}.test(r.getAttribute('aria-label') || ''))`;
    await page.eval(`${BB('Bodies')}?.click(); 0`);
    await k.waitUi(`document.querySelectorAll('li.body-row').length >= 2`, 'the bodies', 60000);
    await page.eval(`(${ROW('/Block/')}).click(); 0`);
    await k.settle(600);
    await page.eval(`(${ROW('/Plate/')}).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, metaKey: true })); 0`);
    await k.settle(600);
    console.error('COMBINE-ENABLED', await text(`!(${BTN('Combine')}).disabled`));
    await page.eval(`(${BTN('Join')})?.click(); 0`);
    await k.settle(1200);
    console.error('TABS', await text(`[...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().left < 420 && b.getBoundingClientRect().top < 320 && b.getBoundingClientRect().top > 180).map((b) => (b.getAttribute('aria-label') || '') + '|' + b.title + '|' + b.textContent.trim()).join(' ## ')`));
    await page.eval(`(() => { const e = document.elementFromPoint(58, 190); (e.closest('button') || e).click(); return 0; })()`);
    await k.settle(800);
    console.error('TREE', await text(`[...document.querySelectorAll('.tree .row[data-id]')].map((r) => r.dataset.id + ':' + r.innerText.replace(/\\s+/g, ' ')).join(' | ')`));
    await page.eval(`document.querySelector('.tree .row[data-id=F5]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`);
    await k.settle(1200);
    await k.snap('171b-editor');
    if (process.env.STOP === 'b') return { id: 'combine-tip', dry: true };
    const OP = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().left > 420 && b.getBoundingClientRect().width > 0)`;
    const INFO = `document.querySelector('[data-testid="info-combine-op"]')`;
    const tip = async (cap, n, ms = 4500, poster = false) => { await k.caption(cap, n); await k.clickEl(INFO, 'left', 500); await k.settle(400); await hold(ms / 2); if (poster) rec.mark('poster'); await hold(ms / 2); await k.clickEl(INFO, 'left', 300); };
    await rec.begin();
    rec.x = 1000; rec.y = 700;
    await k.caption('The Combine editor. Operation: Join', 1);
    await hold(2200);
    await tip('The (i) next to the operation says in words what it will do', 2, 4500, true);
    await k.clickEl(OP('Cut'), 'left', 600);
    await tip('Cut: the tool bodies are taken out of the target', 3);
    await k.clickEl(OP('Intersect'), 'left', 600);
    await tip('Intersect: only the part both bodies share is kept', 4);
    await k.clickEl(OP('Split'), 'left', 600);
    await tip('Split: the target is cut into two bodies by the tool', 5);
    await hold(1500);
    if (process.env.CLIP_DRY) return { id: 'combine-tip', dry: true };
    return rec.finish('combine-tip', ctx.outDir, ctx.posterDir);
  },
};
