// Project curve on a cylinder starts as Wrap (0.8.20): a cylinder (radius 20, height 40) and a rectangle sketched on the Front plane; the cylinder's side face is picked and Project curve opened:
// the Method box already says "Wrap (keep lengths around a cylinder)", the preview wraps the rectangle round the side, the tick builds it. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const circle = { type: 'sketch', id: 'F1', name: 'Cylinder outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'p1', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r: 20 }], constraints: [] };
const rect = rectSketch('F3', 'Rectangle', 'front', 24, 14, { cx: -12, cy: 13 });
export const doc = () => ({ ...newDoc('Cylinder', [circle, { type: 'extrude', id: 'F2', name: 'Cylinder', op: 'add', sketch: 'F1', end: 'blind', depth: 40 }, rect]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const PICK = [Number(process.env.PICK_X || 900), Number(process.env.PICK_Y || 640)];

export default {
  id: 'wrap-cylinder-curve',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Cylinder' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await k.snap('110a-start');
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A cylinder and a rectangle sketched on the Front plane', 1);
    await hold(4000);
    await k.caption('Pick the cylinder side, then Project curve', 2);
    await k.key('q');
    await k.click(PICK[0], PICK[1], 'left', 600);
    await k.hop(1400, 900);
    await k.snap('110b-picked');
    await hold(2000);
    await k.clickEl(`document.querySelector('.search-btn')`, 'left', 500);
    await k.waitUi(`!!document.querySelector('.pal input')`, 'the command search');
    await k.step(() => page.eval(`document.querySelector('.pal input').focus(); 0`), 200, false);
    await k.typeOut('Project curve', 130);
    await k.snap('110b2-search');
    await hold(1800);
    await k.step(() => page.key('Enter'), 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Project curve editor', 150000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    const m = await page.eval(`(() => { const s = document.querySelector('${CARD} label[data-path="method"] select'); return s ? s.options[s.selectedIndex].textContent : 'none'; })()`);
    console.error('METHOD', m);
    await k.caption('The Method is already Wrap (keep lengths around a cylinder)', 3);
    await k.snap('110c-editor');
    rec.mark('poster');
    await hold(6500);
    await k.caption('The preview wraps the rectangle round the cylinder', 4);
    await hold(4500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await k.caption('OK builds it: Errors 0', 5);
    await k.snap('110d-built');
    await hold(6000);
    if (process.env.CLIP_DRY) return { id: 'wrap-cylinder-curve', dry: true };
    return rec.finish('wrap-cylinder-curve', ctx.outDir, ctx.posterDir);
  },
};
