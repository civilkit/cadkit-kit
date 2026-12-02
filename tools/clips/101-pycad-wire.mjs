// A Python CAD program dropped in builds a curved rod (0.8.31): a wire along a spline rail, 6 mm across.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const PROGRAM = `import sand3d as s3d

# a rod that follows a smooth rail through four points
s3d.wire("rod", s3d.spline([(0, 0, 0), (20, 10, 5), (40, 0, 15), (60, -10, 10)]), 6)
`;

export default {
  id: 'pycad-wire',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Untitled', []), upAxis: 'z' }, { workspace: PRESET, name: 'Untitled' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await k.settle();
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A short Python program: a sweep along a spline rail', 1);
    await hold(4500);
    await k.caption('Drop it into CadKit', 2);
    await k.step(() => page.eval(`(async () => { window.__p = window.ckOpenFile(new Blob([${JSON.stringify(PROGRAM)}]), 'rod.py'); return 1; })()`), 400);
    await k.waitUi(`document.querySelectorAll('.tree .row').length > 6 && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the rod to build', 120000);
    await k.settle(2500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(1500);
    await k.snap('101a-built');
    rec.mark('poster');
    await k.caption('A sweep along a spline rail, a real solid you can edit', 3);
    await hold(7000);
    if (process.env.CLIP_DRY) return { id: 'pycad-wire', dry: true };
    return rec.finish('pycad-wire', ctx.outDir, ctx.posterDir);
  },
};
