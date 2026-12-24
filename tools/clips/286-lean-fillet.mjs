// A two-distance fillet running into a leaning end face now runs cleanly out through it.
import { button, start } from './batch58.mjs';

// a side profile whose end leans: longer at the bottom than at the top, pulled 30 mm
const doc = { format: 'ck-part', version: 1, name: 'Wedge', seq: 4, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 140, y: 0 }, { id: 'c', x: 40, y: 20 }, { id: 'd', x: 0, y: 20 }],
    entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Wedge', op: 'add', sketch: 'F1', end: 'blind', depth: 30 },
  { type: 'fillet', id: 'F3', name: 'Round', filletType: 'distances', distance: 12, distance2: 6, edges: [{ faces: ['F2.C1', 'F2.S.e3'] }] }] };

export default {
  id: 'lean-fillet', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    // the view from behind, turned a little, shows the round meeting the leaning face
    await k.key('4'); await k.settle(900); await k.key('z'); await k.settle(1200);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A two-distance fillet ending on a steeply leaning face', 1);
    await k.drag(900, 420, 820, 520, 10); await k.settle(900); await k.key('z'); await k.settle(1200); await k.snap('286a'); await rec.wait(1800);
    await k.caption('The round runs out cleanly through that face', 2);
    await k.drag(900, 420, 960, 400, 8); await k.settle(900); await k.key('z'); await k.settle(1200); await k.snap('286b'); rec.mark('poster'); await rec.wait(3000);
    await k.caption('');
  },
};
