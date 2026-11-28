// A Min above Max is refused in words (0.8.29); narrowing a Motion range pattern of 149 (0.8.29): on the Motion tab of the hinge-door sample the door is driven to 80, then Max is narrowed to 40: the slider value goes to 40 with the range
// (it used to keep 80, outside the new range). Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { openDoc, kit, realButtons } from './clipkit.mjs';

const sample = () => JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/assembly-hinge-door.ckpart', import.meta.url), 'utf8'));
const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'motion-min-above-max',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const doc = sample();
    await openDoc(ctx, doc, { workspace: null, name: doc.name ?? 'Hinge door' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    await k.settle();
    await page.eval(`(${BTN('Motion')} || [...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.trim() === 'Motion'))?.click(); 0`);
    await k.settle(800);
    await page.eval(`(${BTN('Sliders')})?.click(); 0`);
    await k.settle(800);
    await k.snap('155a-motion');
    console.error('INPUTS', await text(`[...document.querySelectorAll('input')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => i.type + '|' + (i.getAttribute('aria-label') || '') + '|' + i.className + '|' + i.value).join(' ## ')`));
    console.error('MOTION', await text(`document.body.innerText.slice(0, 0) + [...document.querySelectorAll('input')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => (i.getAttribute('aria-label') || i.name || i.className) + '=' + i.value).join(' ; ')`));
    if (process.env.STOP === 'a') return { id: 'motion-min-above-max', dry: true };
    const NUM = (i) => `[...document.querySelectorAll('input[type=number]')].filter((e) => e.getBoundingClientRect().width > 0)[${i}]`;   // 0 Clearance, 1 Value, 2 Min, 3 Max
    const setField = async (i, v, hold2 = 700) => {
      await k.clickEl(NUM(i), 'left', 400);
      await rec.skip(() => page.eval(`(${NUM(i)}).select(); 0`));
      await k.typeOut(String(v), 250);
      await k.key('Enter');
      await k.settle(700);
      await rec.wait(hold2);
    };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('The hinge door, Motion tab: the hinge has a range, Min and Max', 1);
    await hold(3500);
    await k.caption('Set Max to 100', 2);
    await setField(3, 100);
    await k.snap('155b-max');
    console.error('RANGE0', await text(`(${NUM(2)}).value + ' .. ' + (${NUM(3)}).value`));
    rec.mark('poster');
    await hold(3000);
    await k.caption('Now type a Min of 500, above Max', 3);
    await setField(2, 500, 300);
    await k.snap('155c-refused');
    console.error('RANGE1', await text(`(${NUM(2)}).value + ' .. ' + (${NUM(3)}).value`), await text(`document.querySelector('[data-testid="range-note"]')?.textContent`));
    await k.caption('Refused in words, and the box shows the range as it was', 4);
    await hold(6500);
    if (process.env.CLIP_DRY) return { id: 'motion-min-above-max', dry: true };
    return rec.finish('motion-min-above-max', ctx.outDir, ctx.posterDir);
  },
};
