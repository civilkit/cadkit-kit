// The Hole tool on a curved face (0.8.22): a cylinder (radius 10, height 40). Hole is clicked and the round side face picked: no sketch opens; the Hole panel has a Place section (around the axis, along the axis)
// and Add drills the hole straight into the surface, along its normal. The result is shown after a turn of the view. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const circle = { type: 'sketch', id: 'F1', name: 'Rod outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'p1', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r: 10 }], constraints: [] };
export const doc = () => ({ ...newDoc('Rod', [circle, { type: 'extrude', id: 'F2', name: 'Rod', op: 'add', sketch: 'F1', end: 'blind', depth: 40 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const PICK = [Number(process.env.PICK_X || 800), Number(process.env.PICK_Y || 560)];
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;

export default {
  id: 'hole-curved-face',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Rod' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await k.snap('119a-start');
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A rod: radius 10 mm, height 40 mm', 1);
    await hold(3500);
    await k.caption('Hole tool: click the round side face', 2);
    await k.clickEl(`document.querySelector('.slot[data-slot="hole"] .slot-btn') || ${TID('slot-hole')}`, 'left', 600);
    await k.settle(600);
    await k.click(PICK[0], PICK[1], 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Hole panel', 150000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    console.error('CARD', await page.eval(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    console.error('SKETCH_OPEN', await page.eval(`!!document.querySelector('[data-action="sketch-ok"]')`));
    await k.snap('119b-panel');
    await k.caption('No sketch: the Hole panel opens with a Place section', 3);
    rec.mark('poster');
    await hold(6000);
    await k.caption('The hole is already previewed in the side face: Add', 4);
    await hold(2500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await k.snap('119c-built');
    await k.caption('The hole is built in the side of the rod: Errors 0', 5);
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'hole-curved-face', dry: true };
    return rec.finish('hole-curved-face', ctx.outDir, ctx.posterDir);
  },
};
