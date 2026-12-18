// Mesh deviation (0.8.49): Surface analysis has a Mesh deviation map: each point of the body coloured by its distance to the visible reference mesh
// (green within 2 mm, yellow to 8 mm, red beyond). The body is the toy car wrap of clip 237, made off camera. Positions are for 1600 x 1000.
import { kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';
import { meshRecord, podMesh } from './meshgen.mjs';
import { openMeshDoc } from './237-shrinkwrap.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const doc = () => ({ ...newDoc('Car body', []), upAxis: 'z', meshes: [meshRecord('m1', 'Car body scan', podMesh(), { opacity: 0.3 })] });

export default {
  id: 'mesh-deviation',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await openMeshDoc(ctx, doc(), PRESET);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1050, 560, Number(process.env.MD_ZOOM || -5));
    // the wrap, off camera: Medium half-shell, 2 mm thick, as in clip 237
    await k.clickEl(`document.querySelector('[data-ref^="mesh:"]')`, 'left', 200, -60);
    await k.waitUi(`!!${TID('mesh-shrinkwrap')}`, 'the mesh panel');
    await k.clickEl(TID('mesh-shrinkwrap'), 'left', 200);
    await k.waitUi(`!!${TID('sw-create')}`, 'the shrinkwrap options');
    await k.clickEl(TID('sw-create'), 'left', 200);
    await k.waitUi(`!!document.querySelector('.tree .row[data-id]') && ${ready}`, 'the SubD body', 180000);
    await k.settle(1500);
    // Edit SubD closed, so the legend (bottom left of the view) is not under its card
    await k.clickEl(`[...document.querySelectorAll('[data-testid="subd-panel"] button')].find((b) => b.textContent.trim() === 'Done')`, 'left', 200);
    await k.settle(800);
    await k.snap('239a-start');
    if (process.env.CLIP_PROBE) {
      await k.clickEl(`document.querySelector('.view-rail .display-btn')`, 'left', 300);
      await k.waitUi(`!!document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'the Display panel');
      await k.clickEl(`document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'left', 300);
      await k.choose(`document.querySelector('#dm-analysis')`, '/Mesh deviation/', 300);
      await k.settle(2500);
      await k.snap('239p-map');
      return { id: 'mesh-deviation', probe: true };
    }
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('A SubD body wrapped onto a scanned mesh: how close is it?', 1);
    await hold(2000);
    await k.caption('Display, Analysis: Show Mesh deviation', 2);
    await k.clickEl(`document.querySelector('.view-rail .display-btn')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'the Display panel');
    await k.clickEl(`document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'left', 700);
    await k.choose(`document.querySelector('#dm-analysis')`, '/Mesh deviation/', 900);
    await k.settle(2500);
    await k.snap('239b-map');
    await k.caption('Each point coloured by its distance to the mesh: green within 2 mm, yellow to 8 mm, red beyond', 3);
    rec.mark('poster');
    await hold(3800);
    await k.caption('The skin is within 2 mm of the scan almost everywhere: a measured check, not a promise', 4);
    await hold(3200);
    if (process.env.CLIP_DRY) return { id: 'mesh-deviation', dry: true };
    return rec.finish('mesh-deviation', ctx.outDir, ctx.posterDir);
  },
};
