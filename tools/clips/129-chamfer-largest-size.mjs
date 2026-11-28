// A chamfer far too large (0.8.24): on a 20 x 10 x 8 mm block an edge is chamfered with 30 mm. The kernel refuses it; the alert icon opens the flyout, which says "Set the distance to N mm or less."
// and the panel offers "Use the largest size"; the button puts that distance in the field and the chamfer builds (Errors 0). Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const plate = rectSketch('F1', 'Block outline', 'front', 20, 10, { cx: -10, cy: -5 });
export const doc = () => ({ ...newDoc('Block', [plate, { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 8 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'chamfer-largest-size',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Block' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle();
    await k.snap('129a-start');
    if (process.env.STOP === 'a') return { id: 'chamfer-largest-size', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A block 20 x 10 mm, 8 mm high', 1);
    await hold(2500);
    await k.caption('Edge mode: pick a top edge, then open Chamfer (Shift+B)', 2);
    await k.key('e');
    await k.click(N('EDGE_X', 1034), N('EDGE_Y', 492), 'left', 500);
    await k.hop(1400, 900);
    await hold(1200);
    await k.key('B', { shift: true });
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Chamfer editor', 150000);
    await k.settle();
    await k.caption('A distance of 30 mm: far larger than the block', 3);
    const F = `document.querySelector('${CARD} label[data-path="distance"] input')`;
    const r = await k.rect(F);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '30' }), 400);
    await k.step(() => page.key('Tab'), 250);
    await k.settle(1500);
    await k.hop(1400, 900);
    await noTip();
    await k.snap('129b-refused');
    await k.waitUi(`!!document.querySelector('[data-testid=problem-badge]')`, 'the alert icon', 90000);
    await k.caption('The alert icon: click it', 4);
    await hold(1200);
    await k.clickEl(`document.querySelector('[data-testid=problem-badge]')`, 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid=problem-popover]')`, 'the problem flyout', 30000);
    await k.settle(800);
    await k.hop(1400, 900);
    console.error('FLYOUT', await page.eval(`document.querySelector('[data-testid=problem-popover]')?.innerText.replace(/\\s+/g, ' | ')`));
    await k.caption('The flyout says what size works; the panel has a button for it', 5);
    await k.snap('129c-flyout');
    rec.mark('poster');
    await hold(6000);
    const BTN = `[...document.querySelectorAll('${CARD} button')].find((b) => /largest/i.test(b.textContent))`;
    await k.clickEl(BTN, 'left', 500);
    await k.settle(2000);
    await k.hop(1400, 900);
    await noTip();
    console.error('DIST', await text(`${F}?.value`));
    await k.snap('129d-fixed');
    await k.caption('Use the largest size: the distance is now the largest that builds', 6);
    await hold(4500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    const err = await text(`(document.querySelector('.status')?.innerText.match(/Errors\\s*(\\d+)/) || [])[1]`);
    await k.snap('129e-built');
    await k.caption(`Built: Errors ${err}`, 7);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'chamfer-largest-size', dry: true };
    return rec.finish('chamfer-largest-size', ctx.outDir, ctx.posterDir);
  },
};
