// Exact curvature on a surface (0.8.44): a box with rounded vertical corners and no bottom is a surface body; the Mean curvature map colours it from the kernel's exact values, 1/(2 x radius) on the rounds and neutral on the flat faces.
// Needs a kernel with curvatureMap. Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const sk = { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p2', x: 40, y: 0 }, { id: 'p3', x: 40, y: 30 }, { id: 'p4', x: 0, y: 30 }],
  entities: [['e1', 'O', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'O']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
export const doc = () => ({ ...newDoc('Shell', [sk, { type: 'extrude', id: 'F2', name: 'Box', op: 'new', sketch: 'F1', end: 'blind', depth: 20 },
  { type: 'fillet', id: 'F3', name: 'Round', radius: 6, edges: [{ faces: ['F2.C1', 'F2.S.e1'], at: [20, 0, 20] }, { faces: ['F2.C1', 'F2.S.e2'], at: [40, 15, 20] }, { faces: ['F2.C1', 'F2.S.e3'], at: [20, 30, 20] }, { faces: ['F2.C1', 'F2.S.e4'], at: [0, 15, 20] }] },
  { type: 'deleteFace', id: 'F4', name: 'Open the bottom', mode: 'delete', faces: ['F2.C0'], edges: [] }]), upAxis: 'z' });

export default {
  id: 'exact-curvature',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Shell' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A box with rounded corners and no bottom: a surface, not a solid', 1);
    await hold(3500);
    await k.caption('Search for Mean curvature', 2);
    await k.clickEl(`[...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /^Search commands$/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0)`, 'left', 500);
    await k.typeOut('Mean curvature', 90);
    await k.step(() => page.key('Enter'), 600);
    await k.settle(3000);
    await k.snap('212a-mean');
    rec.mark('poster');
    await k.caption('Colours from the kernel\'s exact values: the 6 mm rounds read 1/12 = 0.083 per mm, flat faces stay white', 3);
    await hold(8000);
    if (process.env.CLIP_DRY) return { id: 'exact-curvature', dry: true };
    return rec.finish('exact-curvature', ctx.outDir, ctx.posterDir);
  },
};
