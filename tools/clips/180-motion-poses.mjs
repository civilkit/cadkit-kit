// Named poses in Motion: save the slider values under a name and go back to them later.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDoc } from './docload.mjs';

const sample = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/cad/public/samples/assembly-hinge-door.ckpart'), 'utf8'));
const setSlider = (v) => `(() => { const i = document.querySelector('.motion-panel input[type=range]:not([disabled])'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '${v}'); i.dispatchEvent(new Event('input', { bubbles: true })); return i.value; })()`;
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;

export default {
  id: 'motion-poses',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    await loadDoc(ctx, sample.doc ?? sample, 'Hinge door');
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('The Motion tab drives the door with a slider', 1);
    await k.click(704, 62, 'left', 500);
    await k.click(36, 105, 'left', 900);
    await k.waitUi(`!!document.querySelector('.motion-panel input[type=range]')`, 'the sliders');
    await hold(rec, 1500);
    await k.caption('Move the slider: the door opens', 2);
    await k.step(() => ctx.page.eval(setSlider(60)), 600);
    await k.settle(1500);
    await hold(rec, 1500);
    await k.caption('Save pose keeps the slider values under a name', 3);
    await k.clickEl(`document.querySelector('[data-testid="save-pose"]')`, 'left', 700);
    await hold(rec, 1800);
    await k.caption('Move the slider back: the door closes', 4);
    await k.step(() => ctx.page.eval(setSlider(0)), 600);
    await k.settle(1500);
    await hold(rec, 1500);
    await k.caption('Go to brings the door back to the saved pose', 5);
    await k.clickEl(`document.querySelector('[data-testid^="go-pose-"]')`, 'left', 700);
    await k.waitUi(ready, 'the pose'); await k.settle(2000);
    rec.mark('poster');
    await hold(rec, 3500);
    await k.caption('A pose changes no mate: it is the same as moving the slider by hand', 6);
    await hold(rec, 4000);
    if (process.env.CLIP_DRY) return { id: 'motion-poses', dry: true };
    return rec.finish('motion-poses', ctx.outDir, ctx.posterDir);
  },
};
