// Panel spacing (0.8.22): a Fillet editor card is opened on a plate edge; the card sits a fixed 12 px from the panel beside it and has the same corner radius, and no handle floats on the panel's edge.
// The top-bar toggle (the first button) folds the side panel and the card, and a second click brings it back. The captions state numbers read from the page. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const plate = rectSketch('F1', 'Plate outline', 'front', 30, 30, { cx: -15, cy: -15 });
export const doc = () => ({ ...newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 8 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const TOG = `[data-testid=nav-toggle]`;
const GEOM = `(() => { const c = document.querySelector('${CARD}'); if (!c) return null; const cr = c.getBoundingClientRect(); const out = { card: [cr.left, cr.top, cr.right], radius: getComputedStyle(c).borderTopLeftRadius, handle: !!document.querySelector('[data-testid=nav-handle]'), others: [] };
  for (const e of document.querySelectorAll('#app *')) { const r = e.getBoundingClientRect(); if (r.height > 400 && r.left < 2 && r.width > 40 && r.right <= cr.left + 1 && r.right > cr.left - 120) out.others.push([e.className.toString().slice(0, 40), Math.round(r.left), Math.round(r.right), getComputedStyle(e).borderTopRightRadius]); } return JSON.stringify(out); })()`;

export default {
  id: 'panel-spacing',
  viewport: [1440, 900],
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
    await k.settle();
    await k.snap('120z-start');
    if (process.env.STOP === 'a') return { id: 'panel-spacing', dry: true };
    await rec.begin();
    rec.x = 1260; rec.y = 810;
    await k.caption('A plate, with the side panel open', 1);
    await hold(3000);
    await k.key('e');
    await k.click(Number(process.env.PX || 713), Number(process.env.PY || 537), 'left', 500);
    await k.hop(1260, 810);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle();
    await k.hop(1260, 810);
    await noTip();
    const g = JSON.parse(await page.eval(GEOM));
    console.error('GEOM', JSON.stringify(g));
    const gap = g.card[0] - Math.max(...g.others.map((o) => o[2]));
    await k.snap('120a-open');
    await k.caption(`The editor card is ${gap} px from the side panel; its corner radius is ${parseInt(g.radius)} px; no handle on the panel edge`, 2);
    rec.mark('poster');
    await hold(5000);
    await k.caption('The top-bar toggle (first button): click it', 3);
    await k.clickEl(`document.querySelector('${TOG}')`, 'left', 700);
    await k.settle(1200);
    await k.hop(1260, 810);
    await noTip();
    console.error('GEOM2', await page.eval(GEOM));
    await k.snap('120b-folded');
    await hold(4000);
    await k.caption('Click it again: the side panel is open again', 4);
    await k.clickEl(`document.querySelector('${TOG}')`, 'left', 700);
    await k.settle(1200);
    await k.hop(1260, 810);
    await noTip();
    console.error('GEOM3', await page.eval(GEOM));
    await k.snap('120c-back');
    await hold(4000);
    if (process.env.CLIP_DRY) return { id: 'panel-spacing', dry: true };
    return rec.finish('panel-spacing', ctx.outDir, ctx.posterDir);
  },
};
