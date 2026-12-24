// A tray can stand on another body: the wizard builds it on top of a plate as its own body.
import { start } from './batch58.mjs';

const rect = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: -60, y: -120 }, { id: 'b', x: 230, y: -120 }, { id: 'c', x: 230, y: 120 }, { id: 'd', x: -60, y: 120 }],
  entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] };
const doc = { format: 'ck-part', version: 1, name: 'Shelf', seq: 3, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [rect, { type: 'extrude', id: 'F2', name: 'Shelf', op: 'add', sketch: 'F1', end: 'blind', depth: 6, flip: true }] };

export default {
  id: 'tray-on-body', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, doc);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A part with a shelf already in it', 1); await rec.wait(1500);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => /Search commands/.test(b.textContent))`, 'left', 400);
    await k.typeOut('tray', 40); await k.settle(800);
    await k.step(async () => { await page.eval(`document.querySelector('.pal .it')?.click(); 0`); await k.sleep(900); }, 400); await k.settle(4000);
    await k.key('z'); await k.settle(2500);
    await k.caption('The Tray wizard previews on top of it', 2); await k.snap('283a'); await rec.wait(2000);
    await k.clickEl(`document.querySelector('[data-testid=tray-apply]')`, 'left', 600); await k.settle(5000);
    await k.key('z'); await k.settle(2500);
    await k.caption('The tray is its own body; the shelf is unchanged', 3); await k.snap('283b'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('');
  },
};
