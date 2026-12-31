// Bicycle frame wizard: trail and wheel flop under the fork sizes, following the fork offset and the head angle.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Bicycle frame', []), upAxis: 'z' });
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
const WIZ = `[data-testid=bikeframe-wizard]`;
const INPUT = (name) => `document.querySelector('${WIZ} label[data-path="${name}"] input')`;

export default {
  id: 'bike-trail',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Bicycle frame' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const focus = async (name) => { const r = await k.rect(INPUT(name)); await k.click(r.x, r.y, 'left', 500); await k.settle(900); };
    const typeIn = async (name, text) => {
      await focus(name);
      await k.step(() => page.eval(`(() => { const i = ${INPUT(name)}; i.focus(); i.select(); })()`), 200);
      await k.step(() => page.send('Input.insertText', { text }), 350);
      await k.settle(1200);
    };
    if (process.env.CLIP_PROBE) return { id: 'bike-trail', probe: true };
    rec.x = 1300; rec.y = 800;
    await k.click(1400, 22, 'left', 600);
    await page.send('Input.insertText', { text: 'Bicycle frame' });
    await rec.wait(900);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await k.waitUi(`!!document.querySelector('${WIZ}')`, 'the wizard');
    await k.waitUi(ready, 'the preview'); await k.settle(3000);
    await page.eval(`document.activeElement?.blur?.(); 0`); await page.key('2'); await k.settle(1500);
    await page.key('z'); await k.settle(1800);
    for (let i = 0; i < 6; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 1000, y: 600, deltaX: 0, deltaY: 120 }); await rec.wait(80); }
    await k.settle(2000);
    await rec.begin();
    await k.caption('Trail and wheel flop now show under the fork sizes', 1);
    await focus('forkOffset');
    await k.snap('t1');
    rec.mark('poster');
    await hold(4500);
    await k.caption('Less fork offset: more trail', 2);
    await typeIn('forkOffset', '30');
    await k.snap('t2');
    await hold(4000);
    await k.caption('They follow the head angle too', 3);
    await typeIn('headAngle', '69');
    await page.eval(`document.activeElement?.blur?.(); 0`); await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await k.snap('t3');
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'bike-trail', dry: true };
    return rec.finish('bike-trail', ctx.outDir, ctx.posterDir);
  },
};
