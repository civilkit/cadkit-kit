// Convert edges keeps circles and arcs on a sheet (0.8.42): a synthetic 2 mm sheet part (a plate with a rounded corner, a round hole and a slot) is converted to sheet metal and unfolded flat; a sketch on the
// Front plane uses Convert edges on the flat face and the hole comes in as ONE circle (and the slot ends and the corner as arcs), which is selected and dimensioned. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

// the plate of the kernel test: 100 x 60, corner (100, 60) rounded r 10, a round hole r 5 at (20, 30), a slot x 50..70 at y 30, 10 wide
const P = (id, x, y) => ({ id, x, y });
const sketch = { type: 'sketch', id: 'S1', name: 'Plate outline', plane: { kind: 'std', id: 'front' },
  points: [P('p1', 0, 0), P('p2', 100, 0), P('p3', 100, 50), P('p4', 90, 60), P('p5', 0, 60), P('k', 90, 50), P('h', 20, 30),
    P('a', 50, 25), P('b', 70, 25), P('c', 70, 35), P('d', 50, 35), P('k1', 70, 30), P('k2', 50, 30)],
  entities: [
    { type: 'line', id: 'e1', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e2', p1: 'p2', p2: 'p3' }, { type: 'arc', id: 'e3', c: 'k', p1: 'p3', p2: 'p4' },
    { type: 'line', id: 'e4', p1: 'p4', p2: 'p5' }, { type: 'line', id: 'e5', p1: 'p5', p2: 'p1' },
    { type: 'circle', id: 'e6', c: 'h', r: 5 },
    { type: 'line', id: 'e7', p1: 'a', p2: 'b' }, { type: 'arc', id: 'e8', c: 'k1', p1: 'b', p2: 'c' }, { type: 'line', id: 'e9', p1: 'c', p2: 'd' }, { type: 'arc', id: 'e10', c: 'k2', p1: 'd', p2: 'a' },
  ], constraints: [] };
const rule = { type: 'sheetRules', id: 'R1', name: 'Sheet 2 mm', thickness: 2, kFactor: 0.44, bendRadius: 2, active: true };
export const doc = () => ({ ...newDoc('Sheet plate', [rule, sketch,
  { type: 'extrude', id: 'X1', name: 'Plate', op: 'add', sketch: 'S1', end: 'blind', depth: 2 },
  { type: 'sheetConvert', id: 'V1', name: 'Convert to sheet' }, { type: 'unfold', id: 'U1', name: 'Unfold' }]), upAxis: 'z' });

export default {
  id: 'sheet-arcs',
  viewport: [2200, 1100],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Sheet plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    await page.eval(`document.querySelector('button[aria-label="Zoom to fit"], button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(1500);
    console.error('TREE', await text(`[...document.querySelectorAll('.tree .row[data-id]')].map((r) => r.getAttribute('data-id') + ':' + r.querySelector('.row-name')?.textContent.trim()).join(' | ')`), await text(`document.querySelector('.status')?.textContent.replace(/\\s+/g, ' ')`));
    await k.snap('207a-part');
    // the clip starts on the flat sheet; the sketch is opened off camera
    const toSketch = async () => {
      await page.eval(`[...document.querySelectorAll('button, [role=tab]')].find((b) => b.textContent.trim() === 'Home')?.click(); 0`);
      await k.sleep(800);
      const pc = async (expr) => { const [x, y] = await rec.rect(expr); await page.mouse('mouseMoved', x, y); await k.sleep(200); await page.mouse('mousePressed', x, y); await page.mouse('mouseReleased', x, y); await k.sleep(600); };
      await pc(`document.querySelector('.slot[data-slot="new-sketch"] .slot-more') || document.querySelector('.slot[data-slot="new-sketch"] .slot-btn')`);
      await k.waitUi(`!!document.querySelector('.slot-flyout [data-testid="cmd-sketch-new-top"]')`, 'the plane list');
      await pc(`document.querySelector('[data-testid="cmd-sketch-new-top"]')`);
      await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch');
      await k.settle();
      await page.eval(`[...document.querySelectorAll('button')].find((b) => /fit/i.test(b.getAttribute('aria-label') || ''))?.click(); 0`);   // fit
      await k.settle(1500);
    };
    await rec.begin();
    rec.x = 900; rec.y = 700;
    await rec.wait(500);
    await k.caption('A flat sheet with a round hole, a slot and a rounded corner', 1);
    await hold(2000);
    await rec.skip(toSketch);
    // sketch mm -> screen px, read from the pointer position readout in the status bar
    const readout = async (x, y) => { await page.mouse('mouseMoved', x, y); await k.sleep(350); return (await page.eval(`(document.querySelector('.status')?.textContent.match(/(-?[0-9.]+) mm, (-?[0-9.]+) mm/) || []).slice(1, 3).join(',')`)).split(',').map(Number); };
    let kk = 1, ox = 0, oy = 0;
    const calibrate = () => rec.skip(async () => { const a = await readout(800, 400), b = await readout(1600, 800); kk = 800 / (b[0] - a[0]); ox = 800 - a[0] * kk; oy = 400 + a[1] * kk; });
    await calibrate();
    const Pm = (x, y) => [ox + x * kk, oy - y * kk];
    const clickMm = (x, y) => { const [px, py] = Pm(x, y); return k.glide(px, py, 3).then(() => k.step(async () => { for (const [t, bt] of [['mousePressed', 1], ['mouseReleased', 0]]) await page.send('Input.dispatchMouseEvent', { type: t, x: px, y: py, button: 'left', buttons: bt, clickCount: 1 }); await k.sleep(1200); }, 300)); };
    const moveMm = (x, y) => { const [px, py] = Pm(x, y); return k.step(async () => { await page.mouse('mouseMoved', px, py); rec.x = px; rec.y = py; await k.sleep(400); }, 400, false); };
    await k.snap('207b-sketch');
    await k.caption('New sketch on the flat sheet: Convert edges', 2);
    await k.clickEl(`document.querySelector('.slot[data-slot="project"] .slot-more')`, 'left', 500);
    await k.clickEl(`document.querySelector('.slot-flyout [data-testid="cmd-convert-edges"]')`, 'left', 600);
    await k.caption('Click the flat face', 3);
    await clickMm(35, 15);
    await k.settle();
    await rec.skip(async () => { await page.eval(`[...document.querySelectorAll('button')].find((b) => /fit/i.test(b.getAttribute('aria-label') || ''))?.click(); 0`); await k.sleep(1500); });
    await calibrate();
    await k.hop(900, 1000);
    await k.snap('207c-converted');
    console.error('HINT', await text(`document.querySelector('.status')?.textContent.replace(/\\s+/g, ' ')`));
    await k.caption('The hole came in as one circle, the slot ends as arcs', 4);
    await k.step(() => page.key('Escape'), 400);
    await rec.mark('poster');
    await hold(1500);
    // select the circle and dimension it
    await k.caption('Select the circle and dimension it', 5);
    await k.clickEl(`document.querySelector('.slot[data-slot="sketch-select"] .slot-btn') || document.querySelector('.slot[data-slot="sketch-select"]')`, 'left', 400);
    await clickMm(25, 30);
    await k.snap('207d-selected');
    await hold(800);
    await k.clickEl(`document.querySelector('.slot[data-slot="dimension"] .slot-btn') || document.querySelector('.slot[data-slot="dimension"]')`, 'left', 400);
    await clickMm(25, 30);
    await moveMm(12, 42);
    await k.snap('207e-dim');
    await k.step(() => page.key('Enter'), 600);
    await k.settle();
    await k.hop(900, 1000);
    await k.snap('207f-dimmed');
    await k.caption('One circle: a single dimension gives its size', 6);
    await hold(2500);
    if (process.env.CLIP_DRY) return { id: 'sheet-arcs', dry: true };
    return rec.finish('sheet-arcs', ctx.outDir, ctx.posterDir);
  },
};
