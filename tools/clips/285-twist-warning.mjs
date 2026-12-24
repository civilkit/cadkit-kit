// A loft twist the corners cannot pair at now says so, and names the angles that do.
import { button, start } from './batch58.mjs';

const square = (id, plane) => ({ type: 'sketch', id, plane, points: [{ id: 'a', x: -15, y: -15 }, { id: 'b', x: 15, y: -15 }, { id: 'c', x: 15, y: 15 }, { id: 'd', x: -15, y: 15 }],
  entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] });
const doc = { format: 'ck-part', version: 1, name: 'Duct', seq: 5, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features: [
  square('F1', { kind: 'std', id: 'front' }), { type: 'plane', id: 'F2', base: { kind: 'std', id: 'front' }, offset: 40 }, square('F3', { kind: 'feature', id: 'F2' }),
  { type: 'loft', id: 'F4', name: 'Duct', op: 'add', sketches: ['F1', 'F3'], twist: 45 }] };

export default {
  id: 'twist-warning', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, doc);
    // the Diagnostics drawer is at the foot, where captions sit: lift them
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{bottom:auto !important;top:170px !important}'; document.head.appendChild(st); return 1; })()`);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A loft between two squares, asked to twist 45 degrees', 1); await rec.wait(1800);
    await k.caption('The corners cannot pair at 45: the warning says so, with the angles that do', 2);
    await k.key('\\'); await k.settle(1200);
    await k.clickEl(`[...document.querySelectorAll('[role=tab]')].find((b) => /Diagnostics/.test(b.textContent))`, 'left', 900); await k.settle(1000);
    await k.snap('285a'); rec.mark('poster'); await rec.wait(3500);
    await k.caption('');
  },
};
