// Cell grid round a tube (0.8.29): a pen-holder tube (80 mm tall). Face mode: pick the outside wall, Home > Pattern > Cell grid, Fill an area as wide as the tube is round (125.6 mm; the width field cannot be emptied in the form): a ring of vents; the view is turned to show it. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const ring = { type: 'sketch', id: 'F1', name: 'Tube outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }],
  entities: [{ id: 'k1', type: 'circle', c: 'c', r: 20 }, { id: 'k2', type: 'circle', c: 'c', r: 17 }], constraints: [] };
export const doc = () => newDoc('Pen holder', [ring, { type: 'extrude', id: 'F2', name: 'Tube', op: 'add', sketch: 'F1', end: 'blind', depth: 80 }]);
const CARD = `[data-testid=editor-card]`;
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'cell-grid-tube',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Pen holder' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`);
    await k.settle(800);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle(800);
    await k.snap('159a-start');
    if (process.env.STOP === 'a') return { id: 'cell-grid-tube', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A pen-holder tube, 80 mm tall', 1);
    await hold(1500);
    await k.caption('Face mode: click the outside wall', 2);
    await k.key('q');
    const [tx, ty] = P('WALL', '960,600');
    await k.click(tx, ty, 'left', 700);
    await k.hop(1450, 330);
    await k.snap('159b-picked');
    console.error('STATUS', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.caption('Home > Pattern > Cell grid', 3);
    await k.clickEl(`document.querySelector('button[aria-label="More tools like Linear pattern"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-testid="cmd-add-cell-grid"]')`, 'the pattern list', 30000);
    await k.clickEl(`document.querySelector('[data-testid="cmd-add-cell-grid"]')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Cell grid editor', 150000);
    const COUNT = `/cells/.test(document.querySelector('[data-testid="cell-grid-count"]')?.textContent || '') && !/Counting|Building/.test(document.querySelector('[data-testid="cell-grid-count"]')?.textContent || '')`;
    await k.waitUi(COUNT, 'the cell count', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('PATHS', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path).join(' ')`));
    await k.snap('159c-card');
    const setF = async (path, v, hold2 = 600) => {
      const W = `document.querySelector('${CARD} [data-path="${path}"] input')`;
      for (let attempt = 0; attempt < 3; attempt++) {
        const r0 = await k.rect(W);
        await k.click(r0.x, r0.y, 'left', 300);
        await k.step(() => page.eval(`(() => { const i = ${W}; i.focus(); i.select(); })()`), 250);
        if (v === '') await k.step(async () => { const b = { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 }; await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...b }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...b }); }, 400);
        else await k.typeOut(v, 250);
        await k.key('Tab');
        await rec.skip(() => rec.waitFor(COUNT, 'the cell count', 25000).catch(() => {}));
        await k.settle(2500);
        const now = await text(`${W}.value`);
        console.error('SET', path, v, '->', now, 'attempt', attempt);
        if (now === v) break;
      }
      await k.hop(1450, 330);
      await noTip();
      await k.snap('159d-' + path + v);
      await hold(hold2);
    };
    await k.caption('How many: Fill an area: leave the width empty to go all the way round', 5);
    await k.choose(`document.querySelector('${CARD} [data-path="fill"] select')`, '/Fill an area/', 900);
    await k.waitUi(COUNT, 'the cell count', 150000);
    await k.settle(1000);
    await k.hop(1450, 330);
    console.error('PATHS2', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path + '=' + (e.querySelector('input')?.value ?? '')).join(' ')`));
    await k.snap('159e-area');
    if (process.env.STOP === 'e') return { id: 'cell-grid-tube', dry: true };
    await setF('area.width', '');
    await setF('area.height', '50');
    await k.caption('A ring of vents all the way round the tube', 6);
    rec.mark('poster');
    await hold(3500);
    await k.caption('Turn the view to see the ring', 7);
    {
      const [ox, oy] = P('OR', '1100,900');
      await k.drag(ox, oy, ox + Number(process.env.ODX ?? 500), oy, 12);
      await k.hop(1450, 330);
      await k.snap('159f-orbit');
      await hold(4500);
    }
    await k.caption('Add: the vents are cut as one feature', 8);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 600);
    await k.settle(1500);
    await k.hop(1450, 330);
    await k.snap('159g-added');
    await hold(4000);
    if (process.env.CLIP_DRY) return { id: 'cell-grid-tube', dry: true };
    return rec.finish('cell-grid-tube', ctx.outDir, ctx.posterDir);
  },
};
