// Cancelling a new feature (0.8.20): a Fillet is started on a plate edge (the new Fillet row appears in the tree); the red X removes it again. The tree row count is shown in the captions
// before, during and after; Ctrl+Z afterwards does not bring it back. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const plate = rectSketch('F1', 'Plate outline', 'front', 30, 30, { cx: -15, cy: -15 });
export const doc = () => ({ ...newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 8 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const ROWS = `document.querySelectorAll('.tree .row[data-id]').length`;
const HAS = `[...document.querySelectorAll('.tree .row')].some((e) => /Fillet/.test(e.querySelector('.row-name')?.textContent ?? ''))`;

export default {
  id: 'cancel-new-feature',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const rows = () => rec.skip(() => page.eval(ROWS));
    await k.settle();
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    const n0 = await rows();
    await k.caption(`A plate, and ${n0} rows in the feature tree`, 1);
    await hold(3500);
    await k.key('e');
    await k.click(778, 598, 'left', 500);
    await k.hop(1400, 900);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    const n1 = await rows();
    await k.caption(`A new Fillet is started: ${n1} rows, Fillet among them`, 2);
    await k.snap('112a-started');
    rec.mark('poster');
    await hold(4500);
    await k.caption('The red X cancels it', 3);
    await k.clickEl(`document.querySelector('${CARD} .fedit-cancel')`, 'left', 500);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 60000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    const n2 = await rows();
    const has = await rec.skip(() => page.eval(HAS));
    console.error('ROWS', n0, n1, n2, 'fillet row after cancel:', has);
    await k.caption(`Cancelled: ${n2} rows, no Fillet in the tree`, 4);
    await k.snap('112b-cancelled');
    await hold(4500);
    await k.caption('Undo (Ctrl+Z) does not bring it back', 5);
    await k.step(async () => { await page.eval(`document.activeElement?.blur?.(); 0`); await page.key('z', { ctrl: true }); }, 400);
    await k.settle();
    await k.hop(1400, 900);
    const n3 = await rows();
    const has3 = await rec.skip(() => page.eval(HAS));
    console.error('AFTER UNDO', n3, 'fillet row:', has3);
    await k.snap('112c-undo');
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'cancel-new-feature', dry: true };
    return rec.finish('cancel-new-feature', ctx.outDir, ctx.posterDir);
  },
};
