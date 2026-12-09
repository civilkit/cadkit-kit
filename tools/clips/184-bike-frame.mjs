// Bicycle frame: the wizard from command search, the angles and sizes typed, the readout (wheelbase, reach, top tube, front axle level), the tubes, Add; then the side view
// (Front view, key 2) and an iso for the finish. Not recorded until the owner gives a quiet window.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Bicycle frame', []), upAxis: 'z' });
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
const WIZ = `[data-testid=bikeframe-wizard]`;
const INPUT = (name) => `document.querySelector('${WIZ} label[data-path="${name}"] input')`;

export default {
  id: 'bike-frame',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Bicycle frame' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const type = async (name, text) => {
      const r = await k.rect(INPUT(name));
      await k.click(r.x, r.y, 'left', 300);
      await k.step(() => page.eval(`(() => { const i = ${INPUT(name)}; i.focus(); i.select(); })()`), 200);
      await k.step(() => page.send('Input.insertText', { text }), 350);
      await k.step(() => page.key('Tab'), 250);
      await k.waitUi(ready, 'the preview'); await k.settle(1500);
    };
    const key = async (c) => { await page.eval(`document.activeElement?.blur?.(); 0`); await page.key(c); await k.settle(1500); await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1800); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('Bicycle frame: a new wizard, from command search', 1);
    await k.click(1400, 22, 'left', 600);
    await page.send('Input.insertText', { text: 'Bicycle frame' });
    await rec.wait(900);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await k.waitUi(`!!document.querySelector('${WIZ}')`, 'the wizard');
    await k.waitUi(ready, 'the preview'); await k.settle(3000);
    await hold(3500);
    await k.caption('Type the angles and sizes a frame builder thinks in', 2);
    await type('seatAngle', '74');
    await type('headAngle', '73');
    await hold(2500);
    rec.mark('poster');
    await k.snap('bf1-readout');
    await k.caption('The part builds as you type; the grey Wheelbase field is worked out from the reach', 3);
    await hold(5000);
    await k.caption('Or type the wheelbase and the reach follows', 4);
    await page.eval(`(() => { const e = document.querySelector('${WIZ} label[data-path="drive"] select'); if (!e) return false; e.value = 'wheelbase'; e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await hold(4500);
    await k.snap('bf2-wheelbase');
    await k.caption('Tubes: a size for each, the joints are coped; below them, the readout', 5);
    await k.clickEl(`document.querySelector('[data-testid=bikeframe-next]')`, 'left', 700);
    await hold(2500);
    await k.step(() => page.eval(`document.querySelector('[data-testid=bikeframe-readout]')?.scrollIntoView({ block: 'center' }); 0`), 600);
    await k.snap('bf2b-readout');
    await hold(4500);
    await k.caption('Add puts the skeleton and the frame in the part: every tube a solid, and a cut list', 6);
    await k.clickEl(`document.querySelector('[data-testid=bikeframe-apply]')`, 'left', 700);
    await k.waitUi(ready, 'the frame', 150000); await k.settle(3000);
    await k.snap('bf3-added');
    await key('2');
    await k.caption('Side view: the head tube runs on past both joints', 7);
    await hold(5000);
    await k.snap('bf4-side');
    await key('7');
    await k.caption('And the frame in 3D', 8);
    await hold(5000);
    await k.snap('bf5-iso');
    if (process.env.CLIP_DRY) return { id: 'bike-frame', dry: true };
    return rec.finish('bike-frame', ctx.outDir, ctx.posterDir);
  },
};
