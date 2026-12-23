// Z fits the part itself, so a long part fills the view.
import { button, start } from './batch58.mjs';

const doc = { format: 'ck-part', version: 1, name: 'Rail', seq: 3, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 400, y: 0 }, { id: 'c', x: 400, y: 24 }, { id: 'd', x: 0, y: 24 }], entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Rail', op: 'add', sketch: 'F1', end: 'blind', depth: 16 }] };

export default {
  id: 'fit-tight', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    await k.zoom(900, 560, 8); await k.settle(1000);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A long part, zoomed well out', 1); await rec.wait(1600);
    await k.caption('Press Z', 2); await rec.wait(700);
    await k.key('z'); await k.settle(1200); await k.snap('276a'); rec.mark('poster');
    await k.caption('The part fills the view', 3); await rec.wait(3000);
    await k.caption('');
  },
};
