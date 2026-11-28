// The sketch pencil keeps your unconfirmed edits (0.8.29): a new Extrude is switched to Cut, and the pencil next to its profile sketch in the tree is clicked.
// The edit is accepted first (toast "Your changes to the feature were kept before the sketch opened"), then the sketch opens, and the pocket is still there. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const CARD = `[data-testid=editor-card]`;
/** A 40 x 40 x 20 plate and a 20 x 20 square drawn on its front face, not yet used. */
export const doc = () => {
  const plate = rectSketch('F1', 'Plate outline', 'front', 40, 40, { cx: -20, cy: -20 });
  const sq = { ...rectSketch('F3', 'Pocket outline', 'front', 20, 20, { cx: -10, cy: -10 }), plane: { kind: 'face', id: 'F2.C1' } };
  return newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 20 }, sq]);
};
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'sketch-pencil-keeps',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle(800);
    await k.snap('153a-start');
    if (process.env.STOP === 'a') return { id: 'sketch-pencil-keeps', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate and a square sketched on it', 1);
    await hold(2500);
    await k.caption('Press Extrude', 2);
    await k.clickEl(`document.querySelector('button[aria-label="Extrude"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Extrude editor', 150000);
    await k.settle();
    await k.hop(1450, 330); await noTip();
    console.error('CARD', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('153b-card');
    await hold(2000);
    await k.caption('Switch it to Cut', 3);
    await k.clickEl(`document.querySelector('${CARD} [data-path="op"] [data-value="cut"]')`, 'left', 700);
    await k.settle(1500);
    await k.hop(1450, 330); await noTip();
    console.error('CARD2', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('153c-cut');
    rec.mark('poster');
    await hold(3500);
    await k.caption('Not confirmed yet: click the pencil next to the sketch', 4);
    const ROW = `document.querySelector('.tree .row[data-id="F3"]')`;
    const r = await k.rect(ROW);
    await k.glide(r.x, r.y, 3);
    await hold(1200);
    await k.snap('153d-hover');
    await k.clickEl(`${ROW}.querySelector('.row-edit')`, 'left', 500);
    await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to open', 150000);
    await k.settle(1200);
    await k.snap('153e-sketch');
    console.error('TOAST', await text(`[...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ')`));
    console.error('TREE', await text(`[...document.querySelectorAll('.tree .row[data-id]')].map((x) => x.innerText.replace(/\\s+/g, ' ')).join(' / ')`));
    await k.caption('The sketch opens, and your Cut was kept first', 5);
    await hold(4500);
    await k.snap('153f-toast');
    await k.caption('Finish the sketch: the pocket is still there', 6);
    await k.clickEl(`document.querySelector('[data-action="sketch-ok"]')`, 'left', 700);
    await k.waitUi(`!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to close');
    await k.settle(1500);
    await k.hop(1450, 330); await noTip();
    console.error('STATUS', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('153g-pocket');
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'sketch-pencil-keeps', dry: true };
    return rec.finish('sketch-pencil-keeps', ctx.outDir, ctx.posterDir);
  },
};
