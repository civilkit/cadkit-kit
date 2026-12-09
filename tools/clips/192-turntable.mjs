// Turntable (0.8.39): a stepped part; the Turntable command turns the camera once round it.
import { openDoc, kit } from './clipkit.mjs';
const pt = (id, x, y) => ({ id, x, y });
const sq = (id, name, plane, s) => ({ type: 'sketch', id, name, plane, points: [pt('a', -s, -s), pt('b', s, -s), pt('c', s, s), pt('d', -s, s)], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] });
// a stepped tower: three squares lofted ... kept to plain extrudes so it needs no twist kernel
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Stepped part', features: [
  sq('F1', 'Base square', { kind: 'std', id: 'front' }, 25),
  { type: 'extrude', id: 'F2', name: 'Base', op: 'new', sketch: 'F1', end: 'blind', depth: 12 },
  { type: 'plane', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: 12, name: 'Plane 12', autoName: true, id: 'F3' },
  sq('F4', 'Middle square', { kind: 'feature', id: 'F3' }, 15),
  { type: 'extrude', id: 'F5', name: 'Middle', op: 'add', sketch: 'F4', end: 'blind', depth: 20 },
] });
export default {
  id: 'turntable',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    if (process.env.CLIP_PROBE) return { id: 'turntable', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('A part in the usual iso view', 1);
    await hold(2500);
    await k.caption('Turntable (View tab, or the command search): the camera turns once round the part', 2);
    await k.turntable(48);
    rec.mark('poster');
    await k.caption('One steady turn about the up axis. A drag or the wheel on the view stops it at any time', 3);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'turntable', dry: true };
    return rec.finish('turntable', ctx.outDir, ctx.posterDir);
  },
};
