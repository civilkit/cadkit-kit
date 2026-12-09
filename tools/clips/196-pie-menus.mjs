// Pie menus (0.8.39): on by default. Hold A (Curves), D (Surfaces) or W (Edit) over the model, flick towards a slice, release.
import { readFileSync } from 'node:fs';
import { openDoc, kit } from './clipkit.mjs';
const sample = () => JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/stepper-bracket.ckpart', import.meta.url), 'utf8'));
const KEYS = { a: ['a', 'KeyA', 65], d: ['d', 'KeyD', 68], w: ['w', 'KeyW', 87] };
export default {
  id: 'pie-menus',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, sample(), { workspace: {} });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const down = (n) => k.step(async () => { await page.eval(`document.activeElement?.blur?.(); 0`); await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: KEYS[n][0], code: KEYS[n][1], windowsVirtualKeyCode: KEYS[n][2] }); await rec.waitFor(`!!document.querySelector('.pie')`, 'the pie'); }, 400);
    const up = (n) => k.step(() => page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: KEYS[n][0], code: KEYS[n][1], windowsVirtualKeyCode: KEYS[n][2] }), 300);
    const flick = async (dx, dy) => { for (let i = 1; i <= 5; i++) await k.hop(CX + dx * i / 5, CY + dy * i / 5); };
    const CX = 1150, CY = 620;
    const hub = () => page.eval(`document.querySelector('.pie-hub')?.innerText.replace(/\\s+/g, ' ') ?? null`);
    if (process.env.CLIP_PROBE) return { id: 'pie-menus', probe: true };
    await rec.begin();
    await k.hop(CX, CY);
    await k.caption('Pie menus are on by default. Hold A over the model: the Curves pie opens at the pointer', 1);
    await hold(1500);
    await down('a');
    await hold(2500);
    await k.snap('a-open');
    await k.caption('Flick towards a slice: it lights up and the hub names it (here Helix)', 2);
    await flick(60, -60);
    await hold(2200);
    await k.snap('a-flick');
    console.error('hub A:', await hub());
    rec.mark('poster');
    await k.caption('Release the key: the command runs and the Helix editor opens', 3);
    await up('a');
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the Helix editor').catch(() => {});
    await hold(2500);
    await k.snap('a-done');
    await page.eval(`document.activeElement?.blur?.(); 0`);
    await k.step(() => page.key('Escape'), 400);
    await k.settle(500);
    await k.hop(CX, CY);
    await k.caption('D opens the Surfaces pie', 4);
    await down('d');
    await flick(60, -60);
    await hold(2200);
    await k.snap('d-flick');
    console.error('hub D:', await hub());
    await k.caption('Flick back to the middle and release: nothing runs', 5);
    await flick(0, 0);
    await hold(1200);
    await up('d');
    await hold(800);
    await k.caption('W opens the Edit pie (Fillet, Trim, Knit, Thicken ...)', 6);
    await k.hop(CX, CY);
    await down('w');
    await hold(2500);
    await k.snap('w-open');
    await k.caption('Esc closes it. The switch is in Settings, Navigation', 7);
    await k.step(() => page.key('Escape'), 300);
    await up('w');
    await hold(2500);
    if (process.env.CLIP_DRY) return { id: 'pie-menus', dry: true };
    return rec.finish('pie-menus', ctx.outDir, ctx.posterDir);
  },
};
