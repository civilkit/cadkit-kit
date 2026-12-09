// View controls (0.8.39): the slim view rail with its view menu; two views are saved and the camera glides between them.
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
  id: 'view-rail',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const row = (txt) => `[...document.querySelectorAll('.view-menu [data-row]')].find((b) => b.textContent.includes(${JSON.stringify(txt)}))`;
    if (process.env.CLIP_PROBE) { await k.snap('probe'); return { id: 'view-rail', probe: true }; }
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    const menuOpen = `!!document.querySelector('.view-menu')`;
    const openMenu = async () => { if (!(await page.eval(menuOpen))) { await k.clickEl(`document.querySelector('.rail-view')`); await k.waitUi(menuOpen, 'the view menu'); } };
    const saveAs = async (name) => {
      await openMenu();
      await k.clickEl(row('Save'));
      await k.waitUi(`!!document.querySelector('.vm-edit')`, 'the name box');
      await k.typeOut(name, 90);
      await k.step(async () => { await page.eval(`document.querySelector('.vm-edit')?.blur(); 0`); }, 600);
    };
    await k.caption('The view controls are a slim rail beside the view cube', 1);
    await hold(2200);
    await k.caption('The view menu has the standard views, projection and your saved views', 2);
    await openMenu();
    await hold(2000);
    await k.caption('Save this view and give it a name', 3);
    await saveAs('Front');
    await hold(1200);
    await k.step(async () => { await page.eval(`document.querySelector('.rail-view')?.click(); 0`); }, 300);
    await k.caption('Turn the model to another side and save that one too', 4);
    await k.drag(900, 650, 560, 520, 8);
    await hold(800);
    await saveAs('Side');
    await hold(1200);
    await k.step(async () => { await page.eval(`document.querySelector('.rail-view')?.click(); 0`); }, 300);
    await k.caption('Pick a saved view and the camera glides back to it', 5);
    await openMenu();
    await k.clickEl(row('Front'));
    rec.mark('poster');
    await hold(3200);
    if (process.env.CLIP_DRY) { await k.snap('after'); return { id: 'view-rail', dry: true }; }
    return rec.finish('view-rail', ctx.outDir, ctx.posterDir);
  },
};
