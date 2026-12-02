// Print plate on a tablet-sized screen (0.8.30): the touch-sized Print Plate dialog on an emulated iPad (820 x 1180, real touch events, the yellow dot is the finger):
// tap a part in the preview (its row lights up), drag it onto another part (red outline, Overlaps badge, warning), Arrange again clears it, Turn 90 on the long part.
// Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const box = (n, name, w, d, h, cx, cy) => [rectSketch(`F${n}`, `${name} outline`, 'top', w, d, { cx, cy }), { type: 'extrude', id: `F${n + 1}`, name, op: n === 1 ? 'add' : 'newBody', sketch: `F${n}`, end: 'blind', depth: h }];
export const doc = () => newDoc('Desk set', [
  ...box(1, 'Tray', 90, 60, 12, -120, -30),
  ...box(3, 'Stand', 40, 70, 45, -20, -35),
  ...box(5, 'Rail', 130, 18, 10, 60, -9),
  ...box(7, 'Lid', 60, 45, 6, 180, -22),
]);
const SEL = (id) => `document.querySelector('[data-testid="${id}"]')`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  id: 'print-tablet',
  device: 'tablet',
  viewport: [820, 1180],
  width: 1640,
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const touch = (type, pts) => page.touch(type, pts);
    const tap = async (x, y, hold = 700) => { await k.step(async () => { await touch('touchStart', [{ x, y }]); await sleep(80); await touch('touchEnd'); await sleep(250); }, hold); };
    const tapEl = async (expr, hold = 700) => { const r = await k.rect(expr); await tap(r.x, r.y, hold); };
    const drag = async (x0, y0, x1, y1, n = 10, hold = 90) => {
      await k.step(() => touch('touchStart', [{ x: x0, y: y0 }]), 250, false);
      for (let i = 1; i <= n; i++) await k.step(() => touch('touchMove', [{ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n }]), hold);
      await k.step(() => touch('touchEnd'), 500);
    };
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const cap = async (text, n) => { await k.caption(text, n); await rec.skip(() => page.eval(`(() => { const e = document.getElementById('__cap'); e.style.left = '410px'; e.style.bottom = 'auto'; e.style.top = '12px'; e.style.maxWidth = '780px'; e.style.fontSize = '17px'; })()`)); await rec.paint(); };
    const RECT = (i) => SEL(`plate-body-rect-body-${i}`);
    const ROW = (i) => SEL(`plate-body-row-body-${i}`);
    await k.settle();
    await rec.begin();
    rec.x = 410; rec.y = 600;
    await cap('On a tablet-sized screen (emulated): a part of four bodies', 1);
    await hold(1500);
    await cap('Tap Export, then Print Plate / Send to Slicer', 2);
    await tapEl(`document.querySelector('button[aria-label="Export"]')`, 900);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await hold(500);
    await tapEl(`[...document.querySelectorAll('.export-row')].find((b) => /Print Plate/.test(b.textContent))`, 600);
    await k.waitUi(`!!${SEL('print-plate-dialog')} && !!${SEL('print-plate-svg')}`, 'the dialog');
    await k.settle();
    await k.snap('t1-dialog');
    await cap('Touch-sized dialog: every body is packed on the bed', 3);
    await hold(1500);
    await cap('Tap a part in the preview: its row lights up', 4);
    const a = await k.rect(RECT(1));
    await tap(a.x, a.y, 1200);
    await k.snap('t2-selected');
    await hold(1200);
    await cap('Drag it onto another part with a finger', 5);
    const b = await k.rect(RECT(0));
    await drag(a.x, a.y, b.x, b.y, 12, 90);
    await k.snap('t3-overlap');
    rec.mark('poster');
    await hold(1500);
    await cap('Red outline, Overlaps badge and a warning', 6);
    await hold(2500);
    await cap('Tap Arrange again: the overlap clears', 7);
    await tapEl(SEL('print-plate-arrange'), 1200);
    await k.snap('t4-arranged');
    await hold(1800);
    await cap('Tap the Tray, then Turn 90 degrees', 8);
    const c = await k.rect(RECT(0));
    await tap(c.x, c.y, 1200);
    await tapEl(SEL('print-plate-turn'), 1200);
    await k.snap('t5-turned');
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'print-tablet', dry: true };
    return rec.finish('print-tablet', ctx.outDir, ctx.posterDir);
  },
};
