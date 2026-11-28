// Cell grid (0.8.29): a speaker-cover plate (80 x 50 mm). Face mode: pick the top face, Home > Pattern > Cell grid: a honeycomb appears with the live cell count;
// the wall width goes 1.5 -> 3 mm and the grille redraws; Add. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Speaker cover', [rectSketch('F1', 'Plate outline', 'top', 80, 50, { cx: -40, cy: -25 }), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 4 }]) });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'cell-grid-honeycomb',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Speaker cover' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`);
    await k.settle(800);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.zoom(N('ZX', 800), N('ZY', 520), N('ZN', 0));
    await k.settle(800);
    await k.snap('158a-start');
    await k.snap('158a-start');
    if (process.env.STOP === 'a') return { id: 'cell-grid-honeycomb', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A speaker cover plate, 80 x 50 mm', 1);
    await hold(1500);
    await k.caption('Face mode: click the top face', 2);
    await k.key('q');
    const [tx, ty] = P('TOP', '960,592');
    await k.click(tx, ty, 'left', 700);
    await k.hop(1450, 330);
    await k.snap('158b-picked');
    await k.caption('Home > Pattern > Cell grid', 3);
    await k.clickEl(`document.querySelector('button[aria-label="More tools like Linear pattern"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-testid="cmd-add-cell-grid"]')`, 'the pattern list', 30000);
    await k.snap('158c-flyout');
    await k.clickEl(`document.querySelector('[data-testid="cmd-add-cell-grid"]')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Cell grid editor', 150000);
    await k.waitUi(`/cells/.test(document.querySelector('[data-testid="cell-grid-count"]')?.textContent || '') && !/Counting|Building/.test(document.querySelector('[data-testid="cell-grid-count"]')?.textContent || '')`, 'the cell count', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('PATHS', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path).join(' ')`));
    console.error('CBTN', await text(`[...document.querySelectorAll('${CARD} button')].map((e) => (e.getAttribute('aria-label') || e.title || e.textContent.trim()) + '/' + (e.dataset.testid || e.dataset.act || '')).join(' | ')`));
    console.error('COUNT', await text(`document.querySelector('[data-testid="cell-grid-count"]')?.textContent`));
    await k.snap('158d-card');
    const COUNT = `/cells/.test(document.querySelector('[data-testid="cell-grid-count"]')?.textContent || '') && !/Counting|Building/.test(document.querySelector('[data-testid="cell-grid-count"]')?.textContent || '')`;
    const setF = async (path, v, hold2 = 1500) => {
      const W = `document.querySelector('${CARD} [data-path="${path}"] input')`;
      const r0 = await k.rect(W);
      await k.click(r0.x, r0.y, 'left', 300);
      await k.step(() => page.eval(`(() => { const i = ${W}; i.focus(); i.select(); })()`), 250);
      await k.typeOut(v, 250);
      await k.key('Tab');
      await k.waitUi(COUNT, 'the cell count', 150000);
      await k.settle(1200);
      await k.hop(1450, 330);
      await noTip();
      await k.snap('158e-' + path + v);
      console.error('COUNT ' + path + '=' + v, await text(`document.querySelector('[data-testid="cell-grid-count"]')?.textContent`));
      await hold(hold2);
    };
    await k.caption('A honeycomb appears at once, with the live cell count', 4);
    rec.mark('poster');
    await hold(3500);
    if (process.env.STOP === 'd') return { id: 'cell-grid-honeycomb', dry: true };
    await k.caption('Wall width 1.5 mm to 3 mm: the grille redraws', 5);
    await setF('web', '3', 4000);
    await k.caption('Add: the grille is cut as one feature', 6);
    await k.clickEl(`document.querySelector('${CARD} [data-testid="feature-ok"]')`, 'left', 600);
    await k.settle(1500);
    await k.hop(1450, 330);
    await k.snap('158f-added');
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'cell-grid-honeycomb', dry: true };
    return rec.finish('cell-grid-honeycomb', ctx.outDir, ctx.posterDir);
  },
};
