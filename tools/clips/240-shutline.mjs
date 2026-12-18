// Shutline groove (0.8.49): on a curved body (a profile with a spline roof, extruded), a closed outline sketched above it is projected onto the
// picked curved face and a round groove (a pipe cut) is cut along the projected curve, as one undo step (Shutline Curve, Shutline Groove).
// Positions are for 1600 x 1000 (the face to pick: SL_FACE).
import { kit, PRESET, openDoc } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const pt = (id, x, y) => ({ id, x, y });
/** the side profile: flat bottom, straight ends, a spline over the top (bonnet, roof, boot) */
const profile = () => {
  // the sketch's second axis runs down the world Z axis on this plane (a z-up part), so heights are negative here
  const top = [[100, 28], [62, 36], [18, 50], [-34, 52], [-78, 38], [-100, 28]];
  const pts = [pt('O', 0, 0), pt('b1', -100, 0), pt('b2', 100, 0), ...top.map(([x, y], i) => pt('t' + i, x, -y))];
  pts[0].fixed = true;
  return { type: 'sketch', id: 'F1', name: 'Side profile', plane: { kind: 'std', id: 'top' }, points: pts,
    entities: [{ id: 'e1', type: 'line', p1: 'b1', p2: 'b2' }, { id: 'e2', type: 'line', p1: 'b2', p2: 't0' },
      { id: 'e3', type: 'spline', pts: top.map((_, i) => 't' + i), closed: false }, { id: 'e4', type: 'line', p1: 't5', p2: 'b1' }], constraints: [] };
};
/** a rounded outline (a hatch) seen from above: a closed spline through 12 points around (cx, cy) */
const outline = (cx, cy, a, b) => {
  const n = 12, pts = [];
  for (let i = 0; i < n; i++) { const t = (2 * Math.PI * i) / n; const c = Math.cos(t), s = Math.sin(t); pts.push(pt('q' + i, cx + a * Math.sign(c) * Math.abs(c) ** 0.45, cy + b * Math.sign(s) * Math.abs(s) ** 0.45)); }
  return { type: 'sketch', id: 'F4', name: 'Hatch outline', plane: { kind: 'feature', id: 'F3' }, points: pts, entities: [{ id: 'e1', type: 'spline', pts: pts.map((p) => p.id), closed: true }], constraints: [] };
};
export const shutDoc = (cy = Number(process.env.SL_CY ?? 45), lift = Number(process.env.SL_LIFT ?? 90)) => ({ ...newDoc('Body', [profile(), { type: 'extrude', id: 'F2', name: 'Body', op: 'add', sketch: 'F1', end: 'blind', depth: 90 },
  { type: 'plane', id: 'F3', name: 'Above', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: lift }, outline(-20, cy, 42, 28)]), upAxis: 'z' });

export default {
  id: 'shutline',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, shutDoc(), { workspace: PRESET, name: 'Body' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1050, 560, Number(process.env.SL_ZOOM || -2));
    await k.settle(600);
    await k.snap('240a-start');
    const [fx, fy] = P('SL_FACE', '1050,470');
    if (process.env.CLIP_PROBE) {
      await k.click(fx, fy, 'left', 300);
      await k.settle(600);
      await k.snap('240p-face');
      await k.key('f');
      await k.waitUi(`!!document.querySelector('[role=dialog] input, .cmdk input, input[placeholder*="Search"]')`, 'the command search');
      await k.step(() => page.send('Input.insertText', { text: 'shutline' }), 600);
      await k.snap('240p-search');
      await k.step(() => page.key('Enter'), 300);
      await k.waitUi(`document.querySelectorAll('.tree .row[data-id]').length >= 6 && ${ready}`, 'the groove', 180000).catch(() => {});
      await k.settle(2500);
      await k.snap('240p-groove');
      return { id: 'shutline', probe: true };
    }
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('A curved body, and a hatch outline sketched on a plane above it', 1);
    await hold(2200);
    await k.caption('Pick the curved face', 2);
    await k.click(fx, fy, 'left', 900);
    await k.caption('Shutline groove: the outline is projected onto the face and a round groove cut along it', 3);
    await k.key('f');
    await k.waitUi(`!!document.querySelector('[role=dialog] input, .cmdk input, input[placeholder*="Search"]')`, 'the command search');
    await k.step(() => page.send('Input.insertText', { text: 'shutline' }), 900);
    await k.step(() => page.key('Enter'), 300);
    await k.waitUi(`document.querySelectorAll('.tree .row[data-id]').length >= 6 && ${ready}`, 'the groove', 180000);
    await k.glide(1250, 820, 3);
    await k.settle(5000);
    await k.snap('240b-groove');
    rec.mark('poster');
    await hold(3000);
    await k.caption('One undo step: Shutline Curve and Shutline Groove (a pipe cut) in the tree', 4);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'shutline', dry: true };
    return rec.finish('shutline', ctx.outDir, ctx.posterDir);
  },
};
