// Fillet corner style greyed out when it changes nothing (0.8.38): a plain box with its top edges rounded; the Fillet editor opens and the Sharp corners choice is greyed with the kernel's reason.
import { openDoc, kit } from './clipkit.mjs';
const pt = (id, x, y) => ({ id, x, y });
const lines = (a) => a.map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 }));
const edge = (side, at) => ({ faces: ['F2.C1', 'F2.S.' + side], at });
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Box with rounded top', features: [
  { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'front' }, points: [pt('a', 0, 0), pt('b', 40, 0), pt('c', 40, 30), pt('d', 0, 30)], entities: lines([['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Box', op: 'new', sketch: 'F1', end: 'blind', depth: 20 },
  { type: 'fillet', id: 'F3', name: 'Round top', radius: 3, edges: [edge('e1', [20, 0, 20]), edge('e2', [40, 15, 20]), edge('e3', [20, 30, 20]), edge('e4', [0, 15, 20])] },
] });
export default {
  id: 'fillet-corner-style',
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
    if (process.env.CLIP_PROBE) return { id: 'fillet-corner-style', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('A box with its four top edges rounded', 1);
    await hold(3000);
    await k.caption('Open the Fillet: the kernel is asked what these edges take', 2);
    const row = await k.rect(`document.querySelector('.tree .row[data-id=F3]')`);
    await k.click(row.x, row.y, 'left', 500);
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id=F3]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 900);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the fillet editor');
    await k.waitUi(`!!document.querySelector('.fedit [data-path="cornerStyle"] select')`, 'the corner style choice', 60000);
    await k.waitUi(`document.querySelector('.fedit [data-path="cornerStyle"] select')?.disabled === true`, 'the kernel answer greying the choice', 60000);
    await k.settle(1500);
    console.error('CORNER', await page.eval(`JSON.stringify({ disabled: document.querySelector('.fedit [data-path="cornerStyle"] select')?.disabled, why: document.querySelector('.fedit [data-path="blendWhy"]')?.innerText })`));
    await k.snap('cs-greyed');
    rec.mark('poster');
    await k.caption('Sharp corners is greyed out: on a plain box it would change nothing', 3);
    await hold(5000);
    await k.caption('The note gives the kernel\'s reason', 4);
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'fillet-corner-style', dry: true };
    return rec.finish('fillet-corner-style', ctx.outDir, ctx.posterDir);
  },
};
