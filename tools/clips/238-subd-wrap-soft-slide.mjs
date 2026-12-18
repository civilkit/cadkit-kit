// Edit SubD with a reference mesh (0.8.49): a rough SubD box sits over a mesh (a pebble made in code, tools/clips/meshgen.mjs); Shrinkwrap to mesh
// in Edit SubD pulls its cage onto the mesh as one undo step; Soft radius makes a dragged point bring its neighbours along; Slide on reference mesh
// keeps dragged points on the mesh. Positions are for 1600 x 1000 (the drag points: SS_SOFT0/1, SS_SLIDE0/1).
import { kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';
import { meshRecord, pebbleMesh, quadBoxCage } from './meshgen.mjs';
import { openMeshDoc } from './237-shrinkwrap.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
export const pebbleDoc = () => {
  const cage = quadBoxCage([-72, -44, 0], [72, 44, 46], 4, 3, 2);
  return { ...newDoc('Pebble', [{ id: 'F1', name: 'Pebble', type: 'subd', op: 'newBody', level: 1, cage, creases: [], corners: [] }]), upAxis: 'z',
    meshes: [meshRecord('m1', 'Pebble scan', pebbleMesh(), { opacity: 0.45 })] };
};
const softInput = `[...document.querySelectorAll('[data-testid="subd-panel"] input')].find((i) => i.getAttribute('aria-label') === 'Soft radius')`;

export default {
  id: 'subd-wrap-soft-slide',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await openMeshDoc(ctx, pebbleDoc(), PRESET);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1050, 560, Number(process.env.SS_ZOOM || -6));
    await k.settle(600);
    // Edit SubD opens with the feature selected
    await k.clickEl(`document.querySelector('.tree .row[data-id="F1"]')`, 'left', 300, -100);   // on the name, clear of the row's buttons
    await k.waitUi(`!!document.querySelector('[data-act="shrinkwrap"]')`, 'Edit SubD with the shrinkwrap section');
    await k.settle(600);
    await k.snap('238a-start');
    if (process.env.CLIP_PROBE) {
      await k.clickEl(`document.querySelector('[data-act="shrinkwrap"]')`, 'left', 300);
      await k.waitUi(ready, 'the wrap'); await k.settle(2000);
      await k.snap('238p-wrapped');
      return { id: 'subd-wrap-soft-slide', probe: true };
    }
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('A rough SubD box over a reference mesh', 1);
    await hold(2200);
    await k.caption('Edit SubD > Shrinkwrap to mesh: the cage is pulled onto the mesh', 2);
    await k.clickEl(`document.querySelector('[data-act="shrinkwrap"]')`, 'left', 700);
    await k.waitUi(ready, 'the wrap'); await k.settle(2000);
    await k.snap('238b-wrapped');
    await hold(2600);
    await k.caption('Soft radius 50 mm: a dragged point brings its neighbours along', 3);
    await k.clickEl(softInput, 'left', 300);
    await k.step(async () => { await page.eval(`(() => { const i = ${softInput}; i.focus(); i.select(); return 1; })()`); await page.send('Input.insertText', { text: '50' }); }, 600);
    const [a0, a1] = [P('SS_SOFT0', '1131,470'), P('SS_SOFT1', '1131,360')];
    await k.drag(a0[0], a0[1], a1[0], a1[1]);
    await k.waitUi(ready, 'the soft move'); await k.settle(1500);
    await k.snap('238c-soft');
    rec.mark('poster');
    await hold(2600);
    await k.caption('Slide on reference mesh: dragged points stay on its surface', 4);
    await k.clickEl(`document.querySelector('[data-act="slide-mesh"]')`, 'left', 600);
    const [b0, b1] = [P('SS_SLIDE0', '1274,568'), P('SS_SLIDE1', '1235,520')];
    await k.drag(b0[0], b0[1], b1[0], b1[1]);
    await k.waitUi(ready, 'the slide'); await k.settle(1500);
    await k.snap('238d-slide');
    await hold(2800);
    if (process.env.CLIP_DRY) return { id: 'subd-wrap-soft-slide', dry: true };
    return rec.finish('subd-wrap-soft-slide', ctx.outDir, ctx.posterDir);
  },
};
