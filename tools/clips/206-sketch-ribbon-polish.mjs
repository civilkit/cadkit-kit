// A tidier sketch ribbon (0.8.42), recorded in a 1280 px wide window with icon-only tool buttons: the sketch ribbon shows Draw, Dimension, Constrain, Modify and then Make, in that order, with
// Modify fully visible; a click on a dimension pill with a drawing tool goes through to the sketch under it; and an action toast (a constraint that clashes offers Replace) stays for 15 seconds.
// Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

export default {
  id: 'sketch-ribbon-polish',
  viewport: [1280, 800],
  dpr: 2,
  width: 1920,
  async run(rec, ctx) {
    const { k, clickMm, esc, page, P } = await sketchTop(rec, ctx, 'Plate', { extra: { 'cad.workspace': JSON.stringify({ toolLabels: 'icons' }) }, probe: [[700, 400], [1100, 600]] });
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{bottom:auto !important;top:140px !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const move = (x, y) => { const [px, py] = P(x, y); return k.step(async () => { await page.mouse('mouseMoved', px, py); rec.x = px; rec.y = py; await k.sleep(400); }, 400, false); };
    // off camera: a line with its length dimensioned, so there is a pill on the sketch
    await k.clickEl(SLOT('line'), 'left', 300);
    await clickMm(-20, -5); await clickMm(10, -5); await esc();
    await k.clickEl(`document.querySelector('.slot[data-slot="dimension"] .slot-btn') || document.querySelector('.slot[data-slot="dimension"]')`, 'left', 300);
    await clickMm(-5, -5);
    await move(-5, 8);
    await page.key('Enter');
    await k.settle();
    await k.clickEl(`document.querySelector('.slot[data-slot="sketch-select"] .slot-btn')`, 'left', 300);
    await k.hop(900, 700);
    await k.snap('206a-ribbon');
    console.error('PILLS', await text(`[...document.querySelectorAll('.annot.dimension')].map((e) => e.textContent).join(' | ')`));
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(800);
    await k.caption('At 1280 px the sketch ribbon fits: Draw, Dimension, Constrain, Modify, Make', 1);
    rec.mark('poster');
    await hold(3200);
    // a drawing tool, a click on a dimension pill
    await k.caption('Pick Line, then click on a dimension pill', 2);
    await k.clickEl(SLOT('line'), 'left', 500);
    const r = await k.rect(`document.querySelector('.annot.dimension')`);
    await k.click(r.x, r.y, 'left', 400);
    await k.hop(r.x + 140, r.y + 90);
    await k.snap('206b-through');
    await k.caption('The click goes through: the line starts under the pill', 3);
    await hold(2500);
    await esc(); await esc();
    // an action toast
    await k.caption('A clashing constraint offers Replace in a toast', 4);
    await k.clickEl(`document.querySelector('.slot[data-slot="horizontal"] .slot-more')`, 'left', 500);
    await k.waitUi(`!!document.querySelector('.slot-flyout [data-testid="cmd-vertical"]')`, 'the flyout');
    await k.clickEl(`document.querySelector('.slot-flyout [data-testid="cmd-vertical"]')`, 'left', 500);
    await clickMm(-15, -5);
    await k.waitUi(`!!document.querySelector('.toast')`, 'the toast', 20000).catch(() => {});
    await k.hop(900, 700);
    await k.snap('206d-toast');
    console.error('TOAST', await text(`document.querySelector('.toast')?.innerText.replace(/\\s+/g, ' ')`));
    await k.caption('The toast stays: still there after 10 seconds', 5);
    for (let i = 0; i < 5; i++) await hold(2000);
    console.error('TOAST12', await text(`document.querySelector('.toast')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('206e-toast-later');
    if (process.env.CLIP_DRY) return { id: 'sketch-ribbon-polish', dry: true };
    return rec.finish('sketch-ribbon-polish', ctx.outDir, ctx.posterDir);
  },
};
