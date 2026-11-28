// One-click radius / diameter on a dimension chip (0.8.25): an open sketch with a circle dimensioned diameter 20 and an arc dimensioned radius 15. Hovering a chip shows a small round button; a click
// switches that dimension (the circle and the arc do not change), a typed value sets a new size, and one Undo takes the typed value back. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const sketch = { type: 'sketch', id: 'F1', name: 'Round parts', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c1', x: -32, y: 0, fixed: true }, { id: 'c2', x: 28, y: -10, fixed: true }, { id: 'a1', x: 43, y: -10 }, { id: 'a2', x: 28, y: 5 }],
  entities: [{ type: 'circle', id: 'e1', c: 'c1', r: 10 }, { type: 'arc', id: 'e2', c: 'c2', p1: 'a1', p2: 'a2' }],
  constraints: [{ id: 'k1', type: 'diameter', refs: ['e1'], value: 20 }, { id: 'k2', type: 'radius', refs: ['e2'], value: 15 }] };
export const doc = () => ({ ...newDoc('Round parts', [sketch]), upAxis: 'z' });
const N = (n, d) => Number(process.env[n] ?? d);
const CHIP = (re) => `[...document.querySelectorAll('.annot.dimension')].find((e) => ${re}.test(e.textContent))`;

export default {
  id: 'dimension-radius-diameter',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Round parts' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const chips = () => text(`[...document.querySelectorAll('.annot.dimension')].map((e) => e.textContent).join(' | ')`);
    // open the sketch: double-click it in the tree (off camera), then fit the view to it
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id="F1"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]') && document.querySelectorAll('.annot.dimension').length >= 2`, 'the sketch with its dimensions', 150000);
    await k.settle();
    await k.key('n');                                  // Look normal: the sketch is seen square on
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(2500);
    await k.zoom(N('ZX', 800), N('ZY', 520), N('ZN', -2));
    await k.settle(800);
    await k.snap('136a-sketch');
    if (process.env.STOP === 'a') return { id: 'dimension-radius-diameter', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A sketch: a circle with a diameter dimension, an arc with a radius dimension', 1);
    await hold(2600);
    await k.caption('Hover the dimension: a small round button appears', 2);
    // the pointer rests on the diameter chip: the round R button shows on it
    const chipPos = async (re) => k.rect(CHIP(re));
    const hoverChip = async (re) => {
      let r;
      for (let i = 0; i < 2; i++) {
        r = await chipPos(re);
        await k.glide(r.x + r.w / 2 - 27, r.y - r.h / 2 + 2, i ? 1 : 4);   // the left part of the chip: the text, not the button that appears at its right
        await k.step(() => page.eval(`0`), 500, false);
        if (await text(`(${CHIP(re)})?.querySelector('.annot-flip')?.getBoundingClientRect().width > 0 && getComputedStyle((${CHIP(re)}).querySelector('.annot-flip')).opacity === '1'`) === 'true') return r;
      }
      throw new Error('the round button did not show for ' + re);
    };
    const flipBtn = (re) => `(${CHIP(re)})?.querySelector('.annot-flip')`;
    let r = await hoverChip(/Ø20/);
    await k.snap('136b-hover');
    await hold(2000);
    await k.caption('Click the round R: the chip becomes a radius, the circle stays as it is', 3);
    await k.clickEl(flipBtn(/Ø20/), 'left', 900);
    await k.settle(800);
    await k.hop(1450, 330);
    await k.snap('136c-radius');
    rec.mark('poster');
    await hold(3000);
    await k.caption('Click Ø to go back; the same switch works on an arc', 4);
    r = await hoverChip(/R10/);
    await k.clickEl(flipBtn(/R10/), 'left', 900);
    await k.settle(800);
    await hold(1500);
    r = await hoverChip(/R15/);
    await k.snap('136d-arc');
    await k.clickEl(flipBtn(/R15/), 'left', 900);
    await k.settle(800);
    await k.snap('136e-arc-diameter');
    await hold(2000);
    r = await hoverChip(/Ø30/);
    await k.clickEl(flipBtn(/Ø30/), 'left', 900);
    await k.settle(800);
    await hold(1000);
    await k.caption('Double-click the chip and type a new value: the arc follows', 5);
    r = await hoverChip(/R15/);
    await k.step(() => page.eval(`(${CHIP(/R15/)}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 600, false);
    await k.waitUi(`!!document.querySelector('.dimedit input')`, 'the value box', 60000);
    await k.step(() => page.eval(`(() => { const i = document.querySelector('.dimedit input'); i.focus(); i.select(); })()`), 300);
    await k.typeOut('12', 400);
    await k.step(() => page.key('Enter'), 400);
    await k.settle(1000);
    await k.hop(1450, 330);
    await k.snap('136f-typed');
    await hold(2600);
    await k.caption('One Undo takes the typed value back', 6);
    await k.key('z', { ctrl: true });
    await k.settle(1000);
    await k.snap('136g-undone');
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'dimension-radius-diameter', dry: true };
    return rec.finish('dimension-radius-diameter', ctx.outDir, ctx.posterDir);
  },
};
