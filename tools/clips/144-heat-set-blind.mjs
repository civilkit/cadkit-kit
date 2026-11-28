// Heat-set insert for a blind hole (0.8.27): "Fasten this hole" on a blind hole offers "Use a heat-set insert instead"; it opens the Heat-set insert panel on that hole with the nearest size,
// and Add insert seats it. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

/** A 40 x 40 x 12 plate with one blind M5 hole, 8 mm deep. */
export const doc = () => {
  const plate = rectSketch('F1', 'Plate outline', 'front', 40, 40, { cx: -20, cy: -20 });
  const holes = { type: 'sketch', id: 'F3', name: 'Hole centre', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'h1', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'point', p: 'h1' }], constraints: [] };
  return newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 12 }, holes,
    { type: 'hole', id: 'F4', name: 'Blind hole', sketch: 'F3', kind: 'simple', standard: 'iso', size: 'M5', fit: 'normal', end: 'blind', depth: 8 }]);
};
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'heat-set-blind',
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
    await k.settle(800);
    await k.snap('144a-start');
    if (process.env.STOP === 'a') return { id: 'heat-set-blind', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate with a blind M5 hole, to be 3D printed', 1);
    await rec.wait(2200);
    const [hx, hy] = P('HOLE', '882,538');
    await k.caption('Right-click the hole wall: Add fastener to hole', 2);
    await k.rightClick(hx, hy, 1400);
    await k.snap('144b-menu');
    await k.clickEl(k.menuItem('/^Add fastener to hole$/'), 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="fasten-wizard"] select')`, 'the dialog');
    await rec.wait(1500);
    await k.snap('144c-dialog');
    await k.caption('A blind hole has no far side for a nut, and plastic wears under a screw', 3);
    rec.mark('poster');
    await rec.wait(4500);
    await k.caption('Use a heat-set insert instead', 4);
    await k.clickEl(`document.querySelector('[data-testid="fasten-insert"]')`, 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="insert-wizard"]')`, 'the insert panel');
    await k.settle(900);
    await k.snap('144d-panel');
    console.error('SUMMARY', await text(`document.querySelector('[data-testid="insert-wizard"]')?.innerText.replace(/\\s+/g, ' ')`));
    await k.caption('The Heat-set insert panel opens on this hole, with the nearest size', 5);
    await rec.wait(4500);
    await k.clickEl(`document.querySelector('[data-testid="insert-apply"]')`, 'left', 300);
    await k.waitUi(`!document.querySelector('[data-testid="insert-wizard"]')`, 'the insert to be added');
    await k.step(() => page.mouse('mouseMoved', 1450, 330), 100, false);
    await k.settle(1200);
    await k.snap('144e-added');
    await k.caption('Add insert: the insert seats in the hole', 6);
    await rec.wait(2500);
    await k.zoom(N('PX', 886), N('PY', 532), N('ZZ', -6));
    await k.hop(1450, 330);
    await k.snap('144g-zoom');
    await k.caption('The insert sits in the hole, flush with the face', 7);
    await rec.wait(3000);
    if (process.env.CLIP_DRY) return { id: 'heat-set-blind', dry: true };
    return rec.finish('heat-set-blind', ctx.outDir, ctx.posterDir);
  },
};
