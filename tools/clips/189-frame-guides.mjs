// Bicycle frame wizard guides: click into a field and the lengths and angles it sets show on the frame in the 3D view (seat angle, stack and reach, then a seat stay tube).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Bicycle frame', []), upAxis: 'z' });
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
const WIZ = `[data-testid=bikeframe-wizard]`;
const INPUT = (name) => `document.querySelector('${WIZ} label[data-path="${name}"] input')`;

export default {
  id: 'frame-guides',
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
    if (process.env.CLIP_PROBE) return { id: 'frame-guides', probe: true };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.click(1400, 22, 'left', 600);
    await page.send('Input.insertText', { text: 'Bicycle frame' });
    await rec.wait(900);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await k.waitUi(`!!document.querySelector('${WIZ}')`, 'the wizard');
    await k.waitUi(ready, 'the preview'); await k.settle(3000);
    await page.eval(`document.activeElement?.blur?.(); 0`); await page.key('2'); await k.settle(1500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1800);
    await k.caption('Click into a field: the lengths and angles it sets show on the frame', 1);
    await focus('seatAngle');
    await k.snap('g1-seat-angle');
    rec.mark('poster');
    await hold(5000);
    await k.caption('Type a new angle and the arc follows as you type; leave the field and the frame rebuilds', 2);
    await typeIn('seatAngle', '69');
    await k.snap('g1b-typed');
    await hold(3500);
    await k.step(() => page.key('Tab'), 250); await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await hold(2500);
    await k.caption('Stack and reach are shown together', 3);
    await focus('stack');
    await k.snap('g2-stack');
    await hold(4500);
    await k.caption('Chain stay and the bottom bracket drop', 4);
    await focus('bbDrop');
    await k.snap('g3-bbdrop');
    await hold(4000);
    await k.caption('On the Tubes step, a tube field shows that tube: its length and its angles', 5);
    await k.clickEl(`document.querySelector('[data-testid=bikeframe-next]')`, 'left', 700);
    await k.settle(1000);
    await focus('seatStayD');
    await k.snap('g4-seat-stay');
    await hold(5500);
    if (process.env.CLIP_DRY) return { id: 'frame-guides', dry: true };
    return rec.finish('frame-guides', ctx.outDir, ctx.posterDir);
  },
};
