// Click a sketch region to extrude it (0.8.48): a sketch of two squares beside a block; clicking inside one lights it with
// Extrude / Extruded cut under the pointer, Extrude opens the card on that square only, OK keeps it; the other square stays free.
// Positions are for 1600 x 1000 (override with RE_SQ, RE_OK).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const two = () => {
  const a = rectSketch('F3', 'Squares', 'front', 24, 24, { cx: -30, cy: 34, dims: false });
  const q = [[6, 34], [30, 34], [30, 58], [6, 58]].map(([x, y], i) => ({ id: 'q' + (i + 1), x, y }));
  const qe = [0, 1, 2, 3].map((i) => ({ id: 'qe' + (i + 1), type: 'line', p1: q[i].id, p2: q[(i + 1) % 4].id }));
  return { ...a, points: [...a.points, ...q], entities: [...a.entities, ...qe], constraints: [] };
};
export const doc = () => ({ ...newDoc('Regions', [
  rectSketch('F1', 'Base', 'front', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Base', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
  two(),
]), upAxis: 'z' });
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'region-extrude',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Regions' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1000, 750, Number(process.env.RE_ZOOM || 8));   // out, so the squares beside the block are in view
    await k.settle(600);
    await k.snap('230a-start');
    if (process.env.CLIP_PROBE) return { id: 'region-extrude', probe: true };
    const [sx, sy] = P('RE_SQ', '1154,826');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('A sketch of two squares, not used yet', 1);
    await rec.wait(1800);
    await k.caption('Click inside one', 2);
    await k.glide(sx, sy, 4);
    await rec.wait(700);
    await k.click(sx, sy, 'left', 300);
    await k.waitUi(`!!document.querySelector('.sel-strip [data-cmd="add-extrude"]')`, 'the region strip');
    rec.mark('poster');
    await k.snap('230b-strip');
    await rec.wait(2200);
    await k.caption('Extrude: just that square', 3);
    await k.clickEl(`document.querySelector('.sel-strip [data-cmd="add-extrude"]')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the Extrude card');
    await k.settle(800);
    await k.snap('230c-card');
    await rec.wait(2600);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 400);
    await k.settle(800);
    await k.caption('The other square is still free for later', 4);
    await k.snap('230d-done');
    await rec.wait(2800);
    await k.caption('');
    await rec.wait(500);
    if (process.env.CLIP_DRY) return { id: 'region-extrude', dry: true };
    return rec.finish('region-extrude', ctx.outDir, ctx.posterDir);
  },
};
