// Fillet with nothing selected: the panel opens first, then the edges are clicked.
import { button, start } from './batch58.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const rect = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 60, y: 0 }, { id: 'c', x: 60, y: 36 }, { id: 'd', x: 0, y: 36 }],
  entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] };
const doc = { format: 'ck-part', version: 1, name: 'Block', seq: 3, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [rect, { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 14 }] };

export default {
  id: 'fillet-pick', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    await k.key('z'); await k.settle(1500); await k.zoom(900, 560, 2); await k.settle(800);
    await rec.begin(); rec.x = 1100; rec.y = 700;
    await k.caption('Press Fillet with nothing selected', 1); await rec.wait(1200);
    await k.clickEl(button('Fillet'), 'left', 900); await k.settle(1200); await k.snap('266a');
    await k.caption('The panel opens and waits for you', 2); await rec.wait(1800);
    await k.caption('Click the edges in the view', 3);
    await k.click(...P('E1', '959,715'), 'left', 700); await k.settle(1500); await k.snap('266b'); await rec.wait(900);
    await k.click(...P('E2', '1171,389'), 'left', 700); await k.settle(1500); await k.snap('266c'); rec.mark('poster'); await rec.wait(1500);
    await k.step(async () => { await ctx.page.eval(`(() => { const e = [...document.querySelectorAll('input')].find((i) => (i.closest('label, div')?.textContent ?? '').trim().startsWith('Radius') && i.type !== 'checkbox'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '4'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); await k.sleep(900); }, 300);
    await k.settle(1500); await rec.wait(900);
    await k.caption('Tick to finish. Chamfer, Shell and Press Pull work the same way', 4);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 900); await k.glide(1000, 760, 3); await k.settle(1800); await k.waitUi(`!document.querySelector('.toast')`, 'the notice to go', 30000); await rec.wait(400); await k.snap('266d'); await rec.wait(2000);
    await k.caption('');
  },
};
