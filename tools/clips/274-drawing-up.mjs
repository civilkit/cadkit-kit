// Drawings of a Z-up part: Front shows the front, Top the top.
import { button, start } from './batch58.mjs';

const pts = (l) => l.map(([x, y], i) => ({ id: 'p' + i, x, y }));
const L = [[0, 0], [70, 0], [70, 12], [18, 12], [18, 45], [0, 45]];
const doc = { format: 'ck-part', version: 1, name: 'Bracket', seq: 3, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'xz' }, points: pts(L), entities: L.map((_, i) => ({ type: 'line', id: 'e' + (i + 1), p1: 'p' + i, p2: 'p' + ((i + 1) % L.length) })), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Bracket', op: 'add', sketch: 'F1', end: 'blind', depth: 30 }] };

export default {
  id: 'drawing-up', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('An upright bracket in a Z-up part', 1); await rec.wait(1600);
    await k.caption('Drawing, then Standard views', 2);
    await k.clickEl(button('Drawing'), 'left', 900); await k.settle(2000);
    await k.clickEl(button('Standard views'), 'left', 900); await k.settle(3500); await k.snap('274a'); rec.mark('poster');
    await k.caption('Front shows the front, Top the top', 3); await rec.wait(3800);
    await k.caption('');
  },
};
