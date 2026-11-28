// Bodies: Isolate (0.8.24): three bodies stand side by side. The middle one is selected in the Bodies panel and Isolate is pressed: it stays solid and the other two are ghosted (view only, nothing hidden);
// a pill says so, and Exit puts the view back exactly. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const box = (n, name, w, d, h, cx, cy) => [rectSketch(`F${n}`, `${name} outline`, 'top', w, d, { cx, cy }), { type: 'extrude', id: `F${n + 1}`, name, op: n === 1 ? 'add' : 'newBody', sketch: `F${n}`, end: 'blind', depth: h }];
export const doc = () => ({ ...newDoc('Three blocks', [...box(1, 'Left block', 30, 30, 16, -55, -15), ...box(3, 'Middle block', 30, 30, 28, -15, -15), ...box(5, 'Right block', 30, 30, 20, 25, -15)]), upAxis: 'z' });
const BTN = (label) => `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.title) === '${label}')`;
const ROW = (re) => `[...document.querySelectorAll('li.body-row')].find((r) => ${re}.test(r.getAttribute('aria-label') || ''))`;

export default {
  id: 'isolate-ghost',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Three blocks' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await k.step(() => page.eval(`${BTN('Bodies')}?.click(); 0`), 600, false);
    await k.waitUi(`document.querySelectorAll('li.body-row').length >= 3`, 'the three bodies', 60000);
    await k.settle();
    console.error('ROWS', await page.eval(`[...document.querySelectorAll('li.body-row')].map((r) => r.getAttribute('aria-label')).join(' | ')`));
    await k.snap('131a-start');
    if (process.env.STOP === 'a') return { id: 'isolate-ghost', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('Three bodies in the Bodies panel', 1);
    await hold(3000);
    await k.caption('Click the middle block, then Isolate', 2);
    await k.clickEl(ROW('/Middle/'), 'left', 700);
    await k.hop(1450, 330);
    await k.snap('131b-selected');
    await hold(1500);
    await k.clickEl(`document.querySelector('[data-action="isolate"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-testid=isolated-pill]')`, 'the pill', 60000);
    await k.settle(1000);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('131c-isolated');
    rec.mark('poster');
    await k.caption('The middle block stays solid, the other two are ghosts; the pill says so', 3);
    await hold(6000);
    await k.caption('Exit: the view is back exactly as it was', 4);
    await k.clickEl(`document.querySelector('[data-action="exit-isolate"]')`, 'left', 700);
    await k.settle(1000);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('131d-exit');
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'isolate-ghost', dry: true };
    return rec.finish('isolate-ghost', ctx.outDir, ctx.posterDir);
  },
};
