// A joint that follows another (0.8.33): on the gear-train sample the driven shaft's slider only shows its value (the leader's times the ratio, with a line saying who it follows),
// while the driver's slider moves the whole train. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { openDoc, kit, realButtons } from './clipkit.mjs';

const sample = () => JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/assembly-gear-train.ckpart', import.meta.url), 'utf8'));
const BTN = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;
const ROWS = `[...document.querySelectorAll('.asm-f[data-driver]')].filter((e) => e.getBoundingClientRect().width > 0)`;

export default {
  id: 'motion-followers',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const doc = sample();
    await openDoc(ctx, doc, { workspace: null, name: doc.name ?? 'Gear train' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    await k.settle();
    await page.eval(`(${BTN('Motion')} || [...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.trim() === 'Motion'))?.click(); 0`);
    await k.settle(800);
    await page.eval(`(${BTN('Sliders')})?.click(); 0`);
    await k.settle(1200);
    await k.snap('170a-motion');
    console.error('ROWS', await text(`${ROWS}.map((e) => (e.dataset.follower ? 'F:' : 'L:') + e.innerText.replace(/\\s+/g, ' ').slice(0, 140)).join(' ## ')`));
    if (process.env.STOP === 'a') return { id: 'motion-followers', dry: true };
    const LEAD = `${ROWS}.find((e) => !e.dataset.follower)`;
    const NUMBER = `(${LEAD}).querySelector('input[type=number]')`;
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A gear train: the driver gear and the driven gear (20:40)', 1);
    await hold(3000);
    await k.caption('The driven shaft follows: its slider only shows where it is', 2);
    await k.settle();
    await hold(3500);
    await k.caption('Type an angle for the driver: 90', 3);
    await k.clickEl(NUMBER, 'left', 400);
    await rec.skip(() => page.eval(`(${NUMBER}).select(); 0`));
    await k.typeOut('90', 250);
    await k.key('Enter');
    await k.settle(900);
    await k.snap('170b-driven');
    rec.mark('poster');
    await k.caption('The follower turns by the ratio, and a line says whom it follows', 4);
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'motion-followers', dry: true };
    return rec.finish('motion-followers', ctx.outDir, ctx.posterDir);
  },
};
