// Intersect as an operation (0.8.36): a block and a round profile joined, then the same extrude set to Intersect, which keeps only the volume they share.
import { openDoc, kit } from './clipkit.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pt = (id, x, y) => ({ id, x, y });
const lines = (a) => a.map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 }));
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Rounded block', features: [
  { type: 'sketch', id: 'F1', name: 'Block', plane: { kind: 'std', id: 'front' }, points: [pt('a', 0, 0), pt('b', 60, 0), pt('c', 60, 40), pt('d', 0, 40)], entities: lines([['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
  { type: 'sketch', id: 'F3', name: 'Round', plane: { kind: 'std', id: 'front' }, points: [pt('c', 30, 20)], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 28 }], constraints: [] },
  { type: 'extrude', id: 'F4', name: 'Round', op: 'add', sketch: 'F3', end: 'blind', depth: 20 },
] });
export default {
  id: 'intersect',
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
    const opBtn = (n) => `[...document.querySelectorAll('.fedit button')].find((b) => b.textContent.trim() === '${n}')`;
    if (process.env.CLIP_PROBE) return { id: 'intersect', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('A block, and a round profile extruded with Add: the two are joined', 1);
    await hold(3000);
    await k.caption('Open that extrude: the Operation control now has Intersect', 2);
    const row = await k.rect(`document.querySelector('.tree .row[data-id=F4]')`);
    await k.click(row.x, row.y, 'left', 500);
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id=F4]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 900);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the extrude editor');
    await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await hold(2500);
    await k.caption('Intersect keeps only the volume the new shape shares with the body', 3);
    await k.clickEl(opBtn('Intersect'), 'left', 1200);
    await k.waitUi(ready, 'the rebuild'); await k.settle(2000);
    await k.snap('i2-intersect');
    await hold(2500);
    await k.caption('The round profile points away from the block, so nothing is shared: the editor offers Flip direction', 4);
    await k.snap('i2b-flip-offered');
    await hold(3500);
    await k.clickEl(`[...document.querySelectorAll('.fedit button')].find((b) => /^flip direction$/i.test(b.textContent.trim()))`, 'left', 1200);
    await k.waitUi(ready, 'the rebuild'); await k.settle(2500);
    await k.snap('i3-flipped');
    rec.mark('poster');
    await hold(4500);
    await k.caption('Only the volume shared by the block and the circle is left: the corners are gone', 5);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'intersect', dry: true };
    return rec.finish('intersect', ctx.outDir, ctx.posterDir);
  },
};
