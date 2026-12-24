// One Type control for a fillet: Constant, Variable, Two distances, Full round.
import { button, start } from './batch58.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const rect = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 60, y: 0 }, { id: 'c', x: 60, y: 36 }, { id: 'd', x: 0, y: 36 }],
  entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] };
const doc = { format: 'ck-part', version: 1, name: 'Block', seq: 4, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [rect, { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 14 }] };
const put = (path, v) => `(() => { const e = document.querySelector('[data-path="${path}"] input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '${v}'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;
const type = (v) => `document.querySelector('[data-path="filletType"] [data-value="${v}"]')`;

export default {
  id: 'fillet-types', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    await k.key('z'); await k.settle(1500); await k.zoom(900, 560, 2); await k.settle(800);
    await k.clickEl(button('Fillet'), 'left', 900); await k.settle(1500); await k.click(...P('E1', '959,715'), 'left', 700); await k.settle(2000);
    await ctx.page.eval(put('radius', 5)); await k.settle(2000);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A fillet has one Type control', 1); await k.snap('279a'); rec.mark('poster'); await rec.wait(2000);
    await k.caption('Variable', 2); await k.clickEl(type('variable'), 'left', 800); await k.settle(2000); await rec.wait(1600);
    await k.caption('Two distances, with a button to swap the faces', 3); await k.clickEl(type('distances'), 'left', 800); await k.settle(1500);
    await k.step(async () => { await ctx.page.eval(put('distance', 9)); await k.sleep(1200); }, 400); await k.settle(2000); await k.snap('279b'); await rec.wait(2500);
    await k.caption('');
  },
};
