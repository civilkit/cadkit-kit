// Boss-foot fillet (0.8.24): a spline paddle (closed spline outline, extruded 8 mm) with a spline boss on its top face (closed spline sketch, extruded 10 mm). Fillet is opened on the boss foot (the concave junction),
// radius 4 mm builds a smooth strip (Errors 0); a radius of 8 mm is refused and the panel names the largest radius that builds. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const paddle = [[-62, 4], [-46, 28], [-8, 38], [32, 30], [66, 12], [66, -12], [30, -30], [-8, -38], [-46, -28]];
const boss = [[-14, 2], [-6, 14], [8, 16], [18, 6], [14, -8], [2, -14], [-10, -10]].map(([x, y]) => [Math.round(x * 1.9 - 5), Math.round(y * 1.9)]);
const sk = (id, name, plane, pts, pre) => ({ type: 'sketch', id, name, plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...pts.map(([x, y], i) => ({ id: pre + i, x, y }))], entities: [{ id: 'e1', type: 'spline', pts: pts.map((_, i) => pre + i), closed: true }], constraints: [] });
export const doc = () => ({ ...newDoc('Paddle', [
  sk('F1', 'Paddle outline', { kind: 'std', id: 'top' }, paddle, 'q'),
  { type: 'extrude', id: 'F2', name: 'Paddle', op: 'add', sketch: 'F1', end: 'blind', depth: 8 },
  sk('F3', 'Boss outline', { kind: 'face', id: 'F2.C1' }, boss, 'b'),
  { type: 'extrude', id: 'F4', name: 'Boss', op: 'add', sketch: 'F3', end: 'blind', depth: 10 },
]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'boss-foot-fillet',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Paddle' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.zoom(N('ZX', 900), N('ZY', 540), N('ZN', -6));
    await k.settle(800);
    await k.snap('133a-start');
    if (process.env.STOP === 'a') return { id: 'boss-foot-fillet', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A spline paddle with a spline boss on top', 1);
    await hold(2500);
    await k.caption('Edge mode: pick the edge where the boss meets the paddle, then Fillet', 2);
    await k.key('e');
    const cands = (process.env.EDGE ? process.env.EDGE.split(';').map((c) => c.split(',').map(Number)) : [[856, 572]]);
    for (const [cx, cy] of cands) {
      await k.click(cx, cy, 'left', 500);
      const picked = await text(`[...document.querySelectorAll('[data-testid=selection-bar] *, .sel-chip, .chip')].map((e) => e.textContent).join('|') + '#' + (document.querySelector('.status')?.innerText || '')`);
      console.error('PICK', cx, cy, picked.slice(0, 160));
      if (/Boss/.test(picked) && /Selected 1/.test(picked) || cands.length === 1) break;
      await k.key('Escape');
    }
    await k.hop(1450, 330);
    await hold(1200);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle(1500);
    const F = `document.querySelector('${CARD} label[data-path="radius"] input')`;
    const setR = async (v) => {
      const r = await k.rect(F);
      await k.click(r.x, r.y, 'left', 300);
      await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
      await k.step(() => page.send('Input.insertText', { text: String(v) }), 400);
      await k.step(() => page.key('Tab'), 250);
      await k.settle(2000);
      await k.hop(1450, 330);
      await noTip();
    };
    await k.caption('Radius 4 mm', 3);
    await setR(4);
    await k.snap('133b-r1');
    rec.mark('poster');
    console.error('INFO1', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ').slice(0, 300)`));
    await hold(4500);
    await k.caption(`Radius ${N('R2', 8)} mm`, 4);
    await setR(N('R2', 8));
    await k.waitUi(`!!document.querySelector('[data-testid=problem-badge]')`, 'the alert icon', 90000).catch(() => {});
    await k.snap('133c-r3');
    await hold(1500);
    await k.clickEl(`document.querySelector('[data-testid=problem-badge]')`, 'left', 300).catch(() => {});
    await k.waitUi(`!!document.querySelector('[data-testid=problem-popover]')`, 'the problem flyout', 30000).catch(() => {});
    await k.settle(800);
    await k.hop(1450, 330);
    console.error('FLYOUT', await text(`document.querySelector('[data-testid=problem-popover]')?.innerText.replace(/\\s+/g, ' | ')`));
    console.error('INFO3', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ').slice(0, 400)`));
    await k.snap('133d-flyout');
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'boss-foot-fillet', dry: true };
    return rec.finish('boss-foot-fillet', ctx.outDir, ctx.posterDir);
  },
};
