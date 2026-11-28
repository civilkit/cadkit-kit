// Motion slider clamp (0.8.27): on the Motion tab of the hinge-door sample a typed hinge angle past the swing range is held at the end of the range (the box shows where it stopped, the door
// stops there) instead of turning the door through an angle the limits forbid. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { openDoc, kit, realButtons } from './clipkit.mjs';

const sample = () => JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/assembly-hinge-door.ckpart', import.meta.url), 'utf8'));
const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'motion-clamp',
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
    await k.snap('146a-motion');
    console.error('INPUTS', await text(`[...document.querySelectorAll('input')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => i.type + '|' + (i.getAttribute('aria-label') || '') + '|' + i.className + '|' + i.value).join(' ## ')`));
    console.error('MOTION', await text(`document.body.innerText.slice(0, 0) + [...document.querySelectorAll('input')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => (i.getAttribute('aria-label') || i.name || i.className) + '=' + i.value).join(' ; ')`));
    if (process.env.STOP === 'a') return { id: 'motion-clamp', dry: true };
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
    await k.caption('A hinged door. Motion tab, Drive: the hinge has a slider and a range', 1);
    await hold(3500);
    await k.caption('Set the range to 0 to 90 degrees', 2);
    await setField(3, 90);
    await setField(2, 0);
    await k.snap('146b-range');
    await k.caption('Type an angle far past the range: 200', 3);
    await setField(1, process.env.TYPED || 200, 300);
    await k.snap('146c-typed');
    console.error('AFTER', await text(`(${NUM(1)}).value`), await text(`document.body.innerText.match(/Hinge Door on pin \\([^)]*\\)/)?.[0]`));
    rec.mark('poster');
    await k.caption('The value is held at the end of the range: the door stops at 90', 4);
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'motion-clamp', dry: true };
    return rec.finish('motion-clamp', ctx.outDir, ctx.posterDir);
  },
};
