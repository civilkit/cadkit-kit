// Helix spring: on the bracket sample, a helix on a tilted plane gets a wire along it from the Helix editor, so Done makes a solid spring in one step.
import { readFileSync } from 'node:fs';
import { openDoc, kit } from './clipkit.mjs';
const sample = () => JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/stepper-bracket.ckpart', import.meta.url), 'utf8'));
export const doc = () => {
  const d = sample();
  d.features.push({ type: 'plane', id: 'F20', name: 'Tilted plane', mode: 'angle', base: { kind: 'std', id: 'top' }, axis: { kind: 'axis', axis: 'x' }, angle: 35, offset: 30 });
  d.features.push({ type: 'sketch', id: 'F21', name: 'Coil circle', plane: { kind: 'feature', id: 'F20' }, points: [{ id: 'p1', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r: 8 }], constraints: [] });
  d.seq = 30;
  return d;
};
export default {
  id: 'helix-spring',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: {} });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const btn = (label) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${label}' && b.getBoundingClientRect().width > 0)`;
    if (process.env.CLIP_PROBE) return { id: 'helix-spring', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('The bracket, and a circle sketched on a tilted plane beside it', 1);
    await hold(2500);
    await k.clickEl(btn('Features'), 'left', 500);
    await k.caption('Helix (Features tab): the circle gives the radius', 2);
    await k.clickEl(btn('Helix'), 'left', 900);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the Helix editor');
    await hold(1500);
    await k.caption('Tick Add a wire along the helix: the wire is a circle, about 40 percent of the pitch', 3);
    await k.clickEl(`document.querySelector('[data-hw="on"]')`, 'left', 900);
    await hold(3000);
    await k.caption('Confirm: the spring is one step, so one Undo takes it back', 4);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 600);
    await k.settle();
    rec.mark('poster');
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'helix-spring', dry: true };
    return rec.finish('helix-spring', ctx.outDir, ctx.posterDir);
  },
};
