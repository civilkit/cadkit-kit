// A door held by two hinges swings in the Motion tab, and so does one whose hinges were picked carcass first.
// The cabinet is made up in code (tools/clips/assets/two-door-cabinet.mjs).
import { button, start } from './batch58.mjs';
import { fit } from './asmkit.mjs';
import { cabinet } from './assets/two-door-cabinet.mjs';

const slide = (i, v) => `(() => { const e = document.querySelectorAll('.tree-wrap input[type=range]')[${i}]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '${v}'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;

export default {
  id: 'two-hinges', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, cabinet());
    await k.clickEl(button('Motion'), 'left', 600); await k.settle(1200);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => b.textContent.trim() === 'Sliders')`, 'left', 600); await k.settle(2000); await fit(ctx, k);
    await k.zoom(1000, 450, 24); await k.settle(1500);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{bottom:auto !important;top:170px !important}'; document.head.appendChild(st); return 1; })()`);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Each door hangs on two hinges', 1); await k.snap('297a'); await rec.wait(1800);
    await k.caption('One slider swings the door', 2);
    for (const v of [15, 30, 45, 60, 75, 90]) { await page.eval(slide(0, v)); await k.settle(350); await rec.wait(150); }
    await k.settle(600); await k.snap('297b'); await rec.wait(1500);
    await k.caption('Hinges picked carcass first move too', 3);
    for (const v of [-15, -30, -45, -60, -75, -90]) { await page.eval(slide(2, v)); await k.settle(350); await rec.wait(150); }
    await k.settle(600); await k.snap('297c'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('');
  },
};
