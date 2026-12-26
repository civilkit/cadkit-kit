// Three rounds that meet at one corner, each its own feature: switched on one after another, the corner comes out as one ball.
import { start } from './batch58.mjs';

const box = (features) => ({ format: 'ck-part', version: 1, name: 'Box', seq: features.length + 1, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features });
const rect = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 30, y: 0 }, { id: 'c', x: 30, y: 24 }, { id: 'd', x: 0, y: 24 }],
  entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ type: 'line', id, p1, p2 })), constraints: [] };
const round = (id, name, faces, at) => ({ type: 'fillet', id, name, radius: 6, edges: [{ faces, at }], suppressed: true });
export const doc = (on = false) => box([rect, { type: 'extrude', id: 'F2', name: 'Box', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
  round('F3', 'First round', ['F2.C1', 'F2.S.e1'], [15, 0, 20]),
  round('F4', 'Second round', ['F2.C1', 'F2.S.e2'], [30, 12, 20]),
  round('F5', 'Third round', ['F2.S.e1', 'F2.S.e2'], [30, 0, 10])].map((f) => (on && f.type === 'fillet' ? { ...f, suppressed: false } : f)));

export default {
  id: 'fillet-corner', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, doc());
    const settle = async () => { await k.settle(1800); for (let i = 0; i < 6; i++) await rec.wait(150); };
    await rec.begin(); rec.x = 1400; rec.y = 300;
    await k.caption('Three rounds on one corner, each a separate feature', 1); await rec.wait(2000);
    for (const [i, id] of ['F3', 'F4', 'F5'].entries()) {
      await k.caption(['Switch on the first', 'Then the second', 'Then the third'][i], i + 2);
      const ROW = `document.querySelector('.tree .row[data-id="${id}"]')`;
      const r = await k.rect(ROW); await k.glide(r.x, r.y, 3);
      await k.clickEl(`[...${ROW}.querySelectorAll('button')].find((b) => /suppress/i.test((b.getAttribute('aria-label') || '') + (b.title || '')))`, 'left', 600);
      await settle();
    }
    await k.caption('The corner is the same as rounding all three at once', 5);
    rec.mark('poster'); await rec.wait(3500);
    console.error('STATUS', await page.eval(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('295-end');
    await k.caption('');
    return rec.finish('fillet-corner', ctx.outDir, ctx.posterDir);
  },
};
