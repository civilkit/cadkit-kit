// Extrude has a second direction (0.8.36): a block extruded 20 mm ahead of its sketch, then Direction 2 set to 20 and 35 so the same profile also runs behind the sketch plane.
import { openDoc, kit } from './clipkit.mjs';
const pt = (id, x, y) => ({ id, x, y });
const lines = (a) => a.map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 }));
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Bracket block', features: [
  { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'front' }, points: [pt('a', 0, 0), pt('b', 60, 0), pt('c', 60, 40), pt('d', 0, 40)], entities: lines([['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Block', op: 'new', sketch: 'F1', end: 'blind', depth: 20 },
] });
export default {
  id: 'extrude-direction2',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const fld = (n) => `document.querySelector('.fedit [data-path="${n}"] input')`;
    const typeInto = async (n, text) => {
      await k.clickEl(fld(n), 'left', 400);
      await k.step(() => page.eval(`(() => { const i = ${fld(n)}; i.focus(); i.select(); })()`), 300);
      await k.step(() => page.send('Input.insertText', { text }), 500);
      await k.key('Tab');
      await k.waitUi(ready, 'the rebuild'); await k.settle(1800);
    };
    if (process.env.CLIP_PROBE) return { id: 'extrude-direction2', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('A block extruded 20 mm from its sketch plane, one way only', 1);
    await hold(3000);
    await k.caption('Open the extrude: a blind end now has Direction 1 and Direction 2', 2);
    const row = await k.rect(`document.querySelector('.tree .row[data-id=F2]')`);
    await k.click(row.x, row.y, 'left', 500);
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id=F2]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 900);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the extrude editor');
    await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await hold(2500);
    await k.caption('Type 20 in Direction 2: the profile also runs 20 mm behind the sketch plane', 3);
    await typeInto('depth2', '20');
    await k.snap('d2-20');
    await hold(3000);
    await k.caption('Make it 35: the two distances are independent', 4);
    await typeInto('depth2', '35');
    await k.snap('d2-35');
    rec.mark('poster');
    await hold(4000);
    await k.caption('Direction 1 still sets the distance ahead of the sketch; set Direction 2 to 0 to go back to one way', 5);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'extrude-direction2', dry: true };
    return rec.finish('extrude-direction2', ctx.outDir, ctx.posterDir);
  },
};
