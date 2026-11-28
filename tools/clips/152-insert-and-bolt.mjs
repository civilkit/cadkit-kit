// A heat-set insert and its bolt in one step (0.8.29): "Fasten this hole" > "Use a heat-set insert instead"; in the Heat-set insert panel "Also add the bolt" is ticked
// (type, part clamped under the head); Add puts the insert and a bolt in the hole as separate bodies. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

/** A 40 x 40 x 20 plate with one blind M5 hole, 14 mm deep (deep enough for the insert). */
export const doc = () => {
  const plate = rectSketch('F1', 'Plate outline', 'front', 40, 40, { cx: -20, cy: -20 });
  const holes = { type: 'sketch', id: 'F3', name: 'Hole centre', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'h1', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'point', p: 'h1' }], constraints: [] };
  return newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 20 }, holes,
    { type: 'hole', id: 'F4', name: 'Blind hole', sketch: 'F3', kind: 'simple', standard: 'iso', size: 'M5', fit: 'normal', end: 'blind', depth: 14 }]);
};
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'insert-and-bolt',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const PANEL = `document.querySelector('[data-testid="insert-wizard"]')`;
    await k.settle(800);
    await k.snap('152a-start');
    if (process.env.STOP === 'a') return { id: 'insert-and-bolt', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate with a blind M5 hole, 14 mm deep', 1);
    await rec.wait(2200);
    const [hx, hy] = P('HOLE', '860,546');
    await k.caption('Right-click the hole wall: Add fastener to hole', 2);
    await k.rightClick(hx, hy, 1400);
    await k.snap('152b-menu');
    await k.clickEl(k.menuItem('/^Add fastener to hole$/'), 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="fasten-wizard"] select')`, 'the dialog');
    await rec.wait(1200);
    await k.caption('Use a heat-set insert instead', 3);
    await rec.wait(2000);
    await k.clickEl(`document.querySelector('[data-testid="fasten-insert"]')`, 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="insert-wizard"]')`, 'the insert panel');
    await k.settle(900);
    await k.snap('152c-panel');
    console.error('PANEL', await text(`(${PANEL})?.innerText.replace(/\\s+/g, ' ')`));
    await k.caption('The Heat-set insert panel opens on this hole', 4);
    await rec.wait(2500);
    await k.caption('Tick Also add the bolt', 5);
    await k.clickEl(`document.querySelector('[data-testid="insert-wizard"] [data-path="bolt"] input')`, 'left', 600);
    await k.settle(900);
    await k.hop(1450, 330);
    await k.snap('152d-bolt');
    console.error('PANEL2', await text(`(${PANEL})?.innerText.replace(/\\s+/g, ' ')`));
    console.error('APPLY', await text(`document.querySelector('[data-testid="insert-apply"]').disabled`));
    rec.mark('poster');
    await k.caption('Bolt type and the part clamped under the head', 6);
    await rec.wait(4500);
    await k.clickEl(`document.querySelector('[data-testid="insert-apply"]')`, 'left', 300);
    await k.waitUi(`!document.querySelector('[data-testid="insert-wizard"]')`, 'the insert to be added', 150000);
    await k.step(() => page.mouse('mouseMoved', 1450, 330), 100, false);
    await k.settle(1500);
    await k.snap('152e-added');
    console.error('STATUS', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ') + ' | ' + [...document.querySelectorAll('.tree .row')].map((r) => r.innerText.replace(/\\s+/g, ' ')).join(' / ')`));
    await k.caption('Add: the insert and its bolt are in the hole', 7);
    await k.click(1250, 900, 'left', 400);   // empty space: clear the selection
    await k.zoom(860, 546, N('ZZ', -4));
    await k.hop(1450, 330);
    await k.snap('152e2-zoom');
    await rec.wait(3000);
    const [ox, oy] = P('ORB', '700,800');
    await k.caption('Turn the view: the bolt head sits above the plate', 8);
    await k.drag(ox, oy, ox + N('ODX', 260), oy - N('ODY', 120), 12);
    await k.hop(1450, 330);
    await k.snap('152f-orbit');
    await rec.wait(3500);
    if (process.env.CLIP_DRY) return { id: 'insert-and-bolt', dry: true };
    return rec.finish('insert-and-bolt', ctx.outDir, ctx.posterDir);
  },
};
