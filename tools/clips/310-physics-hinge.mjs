// Physics on a mated hinge: the motor swings the door to its Limits stop, the run is baked into a Motion study and scrubbed.
import { readFileSync } from 'node:fs';
import { openDoc, kit } from './clipkit.mjs';
const doc = () => JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/assembly-hinge-door.ckpart', import.meta.url), 'utf8'));
const BTN = (t) => `[...document.querySelectorAll('[role=tab], .ribbon-tab, button')].find((b) => b.textContent.trim() === '${t}' && b.getBoundingClientRect().width > 0)`;
const T = (id) => `document.querySelector('[data-testid=${id}]')`;
const PHYS = (label) => `[...document.querySelectorAll('[data-testid=physics-section] button')].find((b) => b.textContent.trim() === '${label}')`;
export default {
  id: 'physics-hinge', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    const d = doc();
    await openDoc(ctx, d, { workspace: null, name: 'Hinge door' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    rec.x = 1300; rec.y = 600;
    await k.clickEl(BTN('Motion'), 'left', 600);
    await k.settle(1200);
    await k.clickEl(BTN('Physics'), 'left', 600);
    await k.settle(1500);
    await page.eval(`(() => { document.querySelector('[data-section="motion.physics"]')?.scrollIntoView({ block: 'start' }); })()`);
    // the Top face of the view cube: the swing is flat to the eye, then room around it for the open door
    await page.eval(`document.activeElement?.blur?.(); 0`);
    await page.mouse('mousePressed', 1509, 215); await page.mouse('mouseReleased', 1509, 215);
    await k.settle(1500);
    await k.zoom(760, 780, 38);
    await k.settle(2000);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
    const motor = (rpm) => k.step(() => page.eval(`(() => { const i = ${T('physics-motor-rpm')}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${rpm}'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`), 250);
    await k.snap('0-setup');
    if (process.env.CLIP_LOOK) return { id: 'physics-hinge', dry: true };
    await rec.begin();
    await k.caption('A door on a hinge, with a Limits mate: 0 to 110 degrees', 1);
    await hold(2500);
    await k.caption('Motion tab, Physics: give the drive motor a speed', 2);
    const r = await k.rect(T('physics-motor-rpm'));
    await k.glide(r.x, r.y, 4);
    for (const v of [4, 8, 12, 16, 20]) await motor(v);
    await hold(1200);
    await k.caption('Press Play: the door swings open and stops at its limit', 3);
    await k.clickEl(PHYS('Play'), 'left', 300);
    rec.mark('poster');
    await hold(1500);
    await k.snap('2-stopped');
    // once the timeline is up the captions sit above it, so the scrubber being dragged is never covered
    const cap = async (text, n) => { await k.caption(text, n); await k.step(() => page.eval(`(() => { document.getElementById('__cap').style.bottom = '250px'; })()`), 250); };
    await cap('Bake to study keeps the run in the timeline', 4);
    await k.clickEl(PHYS('Bake to study'), 'left', 500);
    await k.waitUi(`!!document.querySelector('.mtl-scrub') && !document.querySelector('.mtl-scrub').disabled`, 'the baked study');
    await hold(2500);
    await k.snap('3-baked');
    await cap('Drag the timeline to any moment of the swing', 5);
    const s = await k.rect(`document.querySelector('.mtl-scrub')`);
    const box = await page.eval(`(() => { const b = document.querySelector('.mtl-scrub').getBoundingClientRect(); return [b.left, b.width]; })()`);
    const x = (f) => box[0] + 8 + (box[1] - 16) * f;
    await k.drag(x(0), s.y, x(0.2), s.y, 4);
    await hold(500); await k.snap('4-part-way');
    await k.drag(x(0.2), s.y, x(0.95), s.y, 6);
    await hold(900); await k.snap('5-end');
    await k.drag(x(0.95), s.y, x(0.02), s.y, 6);
    await hold(700);
    await cap('Play runs it again, and Export clip saves it as a video', 6);
    await k.clickEl(`document.querySelector('.mtl-play')`, 'left', 300);
    await hold(2500);
    await k.snap('6-playing');
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'physics-hinge', dry: true };
    return rec.finish('physics-hinge', ctx.outDir, ctx.posterDir);
  },
};
