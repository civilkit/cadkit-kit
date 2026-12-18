// The extrude arrow swaps Add and Cut (0.8.48): a boss on a block's top face; dragging its depth arrow down through the face turns it
// into a cut ("Cut … mm"), and the Operation in the card follows; dragging back up makes it a boss again.
// Positions are for 1600 x 1000 (override with AC_ARROW, AC_DOWN).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { boxWithCircle } from '../doc_shots_defs.mjs';

export const doc = () => {
  const d = boxWithCircle();
  return { ...d, name: 'Boss', upAxis: 'z', features: [...d.features, { type: 'extrude', id: 'F4', name: 'Boss', op: 'add', sketch: 'F3', end: 'blind', depth: 10 }], seq: 5 };
};
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'arrow-add-cut',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Boss' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await page.eval(`document.querySelector('.tree .row[data-id="F4"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`);
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the Extrude card');
    await k.settle(800);
    await k.snap('231a-start');
    if (process.env.CLIP_PROBE) return { id: 'arrow-add-cut', probe: true };
    const [ax, ay] = P('AC_ARROW', '1091,362'), [dx, dy] = P('AC_DOWN', '1091,600'), [bx, by] = P('AC_BACK', '1091,652');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('A boss on the top face, 10 mm up', 1);
    await rec.wait(1800);
    await k.caption('Drag its arrow down through the face', 2);
    await k.glide(ax, ay, 4);
    await rec.wait(500);
    await k.drag(ax, ay, dx, dy, 14);
    await k.settle(800);
    rec.mark('poster');
    await k.snap('231b-cut');
    await k.caption('Now it cuts, and the card says Cut', 3);
    await rec.wait(2800);
    await k.caption('Back up: a boss again', 4);
    await k.glide(bx, by, 3);
    await k.drag(bx, by, ax, ay, 14);
    await k.settle(800);
    await k.snap('231c-back');
    await rec.wait(2400);
    await k.caption('');
    await rec.wait(500);
    if (process.env.CLIP_DRY) return { id: 'arrow-add-cut', dry: true };
    return rec.finish('arrow-add-cut', ctx.outDir, ctx.posterDir);
  },
};
