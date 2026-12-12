// Slot and Line keep what you type (0.8.42): (a) a slot is drawn at an angle, its end radius dimensioned, and a Horizontal constraint turns it flat with the same end radii; (b) the Line tool:
// the first line, then a chained line typed as 15 + Enter (15 mm long, the angle follows the pointer until a click), then a chained line typed with Tab as length and angle, the angle
// measured from the previous line. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

export default {
  id: 'sketch-slot-and-line',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, clickMm, esc, page, P } = await sketchTop(rec, ctx, 'Slot');
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;
    const move = (x, y) => { const [px, py] = P(x, y); return k.step(async () => { await page.mouse('mouseMoved', px, py); rec.x = px; rec.y = py; await k.sleep(400); }, 400, false); };
    const keys = async (s) => { for (const ch of s) await k.step(() => page.send('Input.insertText', { text: ch }), 250); };
    await k.snap('205a-start');
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(500);
    // (a) a slot, drawn at an angle
    await k.caption('Slot: two centres, then the width', 1);
    await k.clickEl(`${SLOT('rectangle')}.parentElement.querySelector('.slot-more') || ${SLOT('rectangle')}`, 'left', 500);
    await k.clickEl(`document.querySelector('.slot-flyout [data-testid="cmd-slot"]')`, 'left', 500);
    await clickMm(-35, -10); await clickMm(-5, 8); await clickMm(-22.57, 3.29);
    await esc();
    await k.hop(130, 700);
    await k.snap('205b-slot');
    await hold(2000);
    // its width dimension fixes the end radii
    await k.caption('The width (10.37 mm) fixes the end radii', 2);
    await hold(1200);
    // a Horizontal constraint on a side
    await k.caption('Add Horizontal to a side of the slot', 3);
    await k.clickEl(BTN('Horizontal'), 'left', 700);
    await clickMm(-22.57, 3.29);
    await esc();
    await k.settle();
    await k.hop(130, 700);
    await k.snap('205f-horiz');
    rec.mark('poster');
    await k.caption('The slot turns flat, the ends keep their size', 4);
    await hold(1800);
    // (b) the Line tool
    await k.caption('Line: a first line, then a chained one', 5);
    await k.clickEl(SLOT('line'), 'left', 500);
    await clickMm(8, -14); await clickMm(30, -14);
    await move(38, -6);
    await k.snap('205g-line1');
    await k.caption('Type 15, press Enter: 15 mm long', 6);
    await k.step(() => page.key('1'), 300);
    await k.step(() => page.key('5'), 300);
    await k.snap('205h-typed');
    await hold(800);
    await k.step(() => page.key('Enter'), 500);
    await move(36, -3);
    await k.snap('205i-locked');
    await k.caption('The angle follows the pointer: click to choose it', 7);
    await hold(900);
    await move(38, 0);
    await clickMm(38, 0);
    await k.snap('205j-line2');
    await hold(1000);
    await move(25, 10);
    await k.caption('Next line: Tab, type a length, Tab, type an angle', 8);
    await k.step(() => page.key('Tab'), 500);
    await k.step(() => page.key('2'), 300);
    await k.step(() => page.key('0'), 300);
    await k.step(() => page.key('Tab'), 500);
    await k.step(() => page.key('6'), 300);
    await k.step(() => page.key('0'), 300);
    await k.snap('205k-typed2');
    await hold(900);
    await k.step(() => page.key('Enter'), 700);
    await k.settle();
    await k.snap('205l-line3');
    await esc();
    await k.hop(130, 700);
    await k.caption('The angle is measured from the previous line', 9);
    await hold(2200);
    if (process.env.CLIP_DRY) return { id: 'sketch-slot-and-line', dry: true };
    return rec.finish('sketch-slot-and-line', ctx.outDir, ctx.posterDir);
  },
};
