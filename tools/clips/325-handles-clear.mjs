import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';

// Pick a face: the drag handles stay clear of the selection bar, so they can be grabbed straight away.
const pts = [[-30, -20], [30, -20], [30, 20], [-30, 20]];
const doc = { format: 'ck-part', version: 1, name: 'Block', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: pts.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: pts.map((_, i) => ({ type: 'line', id: `e${i}`, p1: `p${i}`, p2: `p${(i + 1) % 4}` })), constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 20 }] };

export default {
  id: 'handles-clear', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, doc);
    const s = stills(rec, ctx), m = (type, x, y) => ctx.page.mouse(type, x, y);
    const away = () => m('mouseMoved', 1000, 720);
    await sleep(2500); await ctx.page.key('z'); await sleep(2000); await s.k.zoom(760, 720, 7); await sleep(1500);
    await away(); await s.caption('Pick a face: drag handles appear on the part'); await s.shot(2);
    await s.k.click(640, 340); await sleep(2000); await away(); await sleep(600);
    await s.caption('The selection bar now keeps off the handles'); rec.mark('poster'); await s.shot(3.5);
    await s.caption('So grab one and pull');
    await m('mouseMoved', 751, 300); await sleep(500); await s.shot(1);
    await m('mousePressed', 751, 300);
    for (let i = 1; i <= 10; i++) { await m('mouseMoved', 751, 300 - i * 2); await sleep(250); await s.shot(0.12); }
    await s.shot(1); await m('mouseReleased', 751, 280); await sleep(2500); await away(); await sleep(600);
    await s.caption('The size is written back to the feature'); await s.shot(3.5);
    console.log('END', await s.ev(`(document.body.innerText.match(/Errors\\s*\\d+/)||[''])[0]`));
    rec.mark('end');
  },
};
