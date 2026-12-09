// Leave copies out of a pattern (0.8.36): a circular pattern of 8 holes, the Leave out copies buttons, two copies left out, the count lowered, one put back.
import { openDoc, kit } from './clipkit.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pt = (id, x, y) => ({ id, x, y });
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Flange plate', features: [
  { type: 'sketch', id: 'F1', name: 'Plate', plane: { kind: 'std', id: 'front' }, points: [pt('a', 0, 0), pt('b', 100, 0), pt('c', 100, 100), pt('d', 0, 100)], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
  { type: 'sketch', id: 'F3', name: 'Hole', plane: { kind: 'std', id: 'front' }, points: [pt('c', 50, 18)], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 5 }], constraints: [] },
  { type: 'extrude', id: 'F4', name: 'Hole', op: 'cut', sketch: 'F3', end: 'through', flip: true },
  { type: 'cpattern', id: 'F5', name: 'Hole pattern', seeds: ['F4'], axis: { kind: 'axis', point: [50, 50, 0], dir: [0, 0, 1] }, count: 8, angle: 360, equal: true, reverse: false },
] });
export default {
  id: 'pattern-skip',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const skipBtn = (n) => `[...document.querySelectorAll('.fedit-skip .fedit-card-btn')].find((b) => b.textContent.trim() === '${n}')`;
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    if (process.env.CLIP_PROBE) return { id: 'pattern-skip', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('A circular pattern of 8 holes', 1);
    await hold(2500);
    await k.caption('Open the pattern: Leave out copies has a button per copy', 2);
    const row = await k.rect(`document.querySelector('.tree .row[data-id=F5]')`);
    await k.click(row.x, row.y, 'left', 500);
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id=F5]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 900);
    await k.waitUi(`!!document.querySelector('.fedit-skip')`, 'the pattern editor');
    await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await hold(2500);
    await k.caption('Click a number to leave that copy out', 3);
    await k.clickEl(skipBtn(3), 'left', 1200); await k.waitUi(ready, 'the rebuild'); await k.settle(1200);
    await k.clickEl(skipBtn(6), 'left', 1200); await k.waitUi(ready, 'the rebuild'); await k.settle(1200);
    rec.mark('poster');
    await hold(2500);
    await k.caption('The other copies keep their numbers', 4);
    await hold(3000);
    await k.caption('Lower the count to 5: the numbers past the last copy go', 5);
    const count = `[...document.querySelectorAll('input')].find((i) => i.value === '8')`;
    await k.clickEl(count, 'left', 400);
    await k.step(() => page.eval(`(() => { const i = ${count}; i.focus(); i.select(); })()`), 300);
    await k.step(() => page.send('Input.insertText', { text: '5' }), 500);
    await k.key('Tab');
    await k.waitUi(ready, 'the rebuild'); await k.settle(1500);
    await hold(3000);
    await k.caption('Click 3 again to put that copy back', 6);
    await k.clickEl(skipBtn(3), 'left', 1200); await k.waitUi(ready, 'the rebuild'); await k.settle(1200);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'pattern-skip', dry: true };
    return rec.finish('pattern-skip', ctx.outDir, ctx.posterDir);
  },
};
