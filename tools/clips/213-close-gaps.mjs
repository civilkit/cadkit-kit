// Sketch Close gaps (0.8.44): loose ends that nearly meet are joined, and a chain that still has two loose ends is closed with one line. Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';
import { SLOT } from './sketchkit.mjs';

const pts = [['a', -30, -15], ['b', 30, -15], ['c', 30.3, -14.7], ['d', 30, 15], ['e', -30, 15], ['f', -30, -10]];
export const doc = () => ({ ...newDoc('Outline', [{ type: 'sketch', id: 'F1', name: 'Outline', plane: { kind: 'std', id: 'top' }, points: pts.map(([id, x, y]) => ({ id, x, y })),
  entities: [['e1', 'a', 'b'], ['e2', 'c', 'd'], ['e3', 'd', 'e'], ['e4', 'e', 'f']].map(([i, p, q]) => ({ id: i, type: 'line', p1: p, p2: q })), constraints: [] }]), upAxis: 'z' });

export default {
  id: 'close-gaps',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Outline' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await k.clickEl(k.row(/outline/i), 'left', 300).catch(() => {});
    await rec.skip(() => page.eval(`(() => { const r = ${k.row(/outline/i)}; r && r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return 0; })()`));
    await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch', 60000);
    await k.settle();
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(1200);
    await k.snap('213a-open');
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('An outline with a near miss at the right corner and one loose end at the left', 1);
    await hold(5000);
    await k.caption('Modify > Close gaps, then click', 2);
    await k.clickEl(SLOT('close-gaps'), 'left', 700);
    await k.hop(800, 520);
    await hold(800);
    await k.click(800, 520, 'left', 600);
    await k.settle(2000);
    await k.snap('213b-closed');
    rec.mark('poster');
    await k.caption('The near miss is one joined point and a line closes the chain', 3);
    await hold(6000);
    if (process.env.CLIP_DRY) return { id: 'close-gaps', dry: true };
    return rec.finish('close-gaps', ctx.outDir, ctx.posterDir);
  },
};
