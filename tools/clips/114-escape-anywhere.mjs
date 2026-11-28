// Escape from anywhere (0.8.21): a new Fillet is opened on a plate, a click on empty page space takes the focus out of the editor card, and Escape still closes the editor and removes the new feature.
// The captions state the feature-tree row counts read from the page at each step. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const plate = rectSketch('F1', 'Plate outline', 'front', 30, 30, { cx: -15, cy: -15 });
export const doc = () => ({ ...newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 8 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const ROWS = `document.querySelectorAll('.tree .row[data-id]').length`;

export default {
  id: 'escape-anywhere',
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
    await k.caption(`A plate: the feature tree has ${n0} feature rows`, 1);
    await hold(3000);
    await k.key('e');
    await k.click(778, 598, 'left', 500);
    await k.hop(1400, 900);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    const n1 = await rows();
    await k.caption(`A new Fillet is open: the tree has ${n1} feature rows`, 2);
    await k.snap('114a-open');
    rec.mark('poster');
    await hold(4500);
    await k.caption('Click empty page space: the card loses focus', 3);
    await k.click(1450, 250, 'left', 400);
    await k.settle(800);
    await noTip();
    await k.snap('114b-clicked');
    await hold(3500);
    await k.caption('Press Escape', 4);
    await k.hop(1450, 250);
    await k.step(() => page.key('Escape'), 400);
    await k.settle(1200);
    await k.hop(1450, 250);
    await noTip();
    const n2 = await rows();
    const open = await rec.skip(() => page.eval(`!!document.querySelector('${CARD}')`));
    await k.caption(`The editor is closed (${open ? 'STILL OPEN' : 'gone'}); the tree has ${n2} feature rows`, 5);
    console.error('rows', n0, n1, n2, 'editor open after Esc:', open);
    await k.snap('114c-after');
    await hold(5500);
    if (process.env.CLIP_DRY) return { id: 'escape-anywhere', dry: true };
    return rec.finish('escape-anywhere', ctx.outDir, ctx.posterDir);
  },
};
