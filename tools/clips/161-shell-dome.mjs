// Shell opened at a dome (0.8.29): a cylinder with a domed top (40 mm round, 30 mm tall, 10 mm dome). Face mode: click the dome, open Shell with 2 mm walls: the dome is left open and the solid becomes a cup.
// Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const circ = { type: 'sketch', id: 'F1', name: 'Round outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }],
  entities: [{ id: 'k1', type: 'circle', c: 'c', r: 20 }], constraints: [] };
export const doc = () => newDoc('Domed cylinder', [circ, { type: 'extrude', id: 'F2', name: 'Cylinder', op: 'add', sketch: 'F1', end: 'blind', depth: 30 }, { type: 'dome', id: 'F3', name: 'Dome', face: 'F2.C1', height: 10 }]);
const CARD = `[data-testid=editor-card]`;
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'shell-dome',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Domed cylinder' });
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
    await k.snap('161a-start');
    if (process.env.STOP === 'a') return { id: 'shell-dome', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A cylinder with a domed top: a solid, to hollow into a cup', 1);
    await hold(2200);
    await k.caption('Face mode: click the dome, then open Shell', 2);
    await k.key('q');
    const [tx, ty] = P('DOME', '1000,420');
    await k.click(tx, ty, 'left', 700);
    await k.hop(1450, 330);
    console.error('SEL', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('161b-picked');
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Shell"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Shell editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('PATHS', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path + '=' + (e.querySelector('input')?.value ?? '')).join(' ')`));
    await k.snap('161c-card');
    await hold(1500);
    await k.caption('Wall thickness 2 mm', 3);
    {
      const W = `document.querySelector('${CARD} [data-path="thickness"] input')`;
      const r0 = await k.rect(W);
      await k.click(r0.x, r0.y, 'left', 300);
      await k.step(() => page.eval(`(() => { const i = ${W}; i.focus(); i.select(); })()`), 250);
      await k.step(() => page.send('Input.insertText', { text: '2' }), 400);
      await k.key('Tab');
      await k.settle(2500);
      await k.hop(1450, 330);
      await noTip();
      await k.snap('161d-2mm');
    }
    rec.mark('poster');
    await k.caption('The dome is left open: the solid becomes a cup', 4);
    await hold(4500);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 700);
    await k.settle(2000);
    await k.hop(1450, 330);
    await k.caption('Add: Shell is one feature in the tree', 5);
    await k.snap('161e-added');
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'shell-dome', dry: true };
    return rec.finish('shell-dome', ctx.outDir, ctx.posterDir);
  },
};
