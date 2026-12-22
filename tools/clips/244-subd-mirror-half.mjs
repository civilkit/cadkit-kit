// Mirror half (0.8.50): a closed SubD body is cut in half at a plane and the half mirrored back, so shaping one side shapes both. On a
// motorcycle petrol tank (tools/clips/tankdoc.mjs). Positions are for 1600 x 1000: MH_DRAG0/1 move a point of the kept half.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-mirror-half',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    await openTankInEditSubd(ctx, k);
    await k.clickEl(`document.querySelector('[data-mode="point"]')`, 'left', 400);
    await k.snap('start');
    if (process.env.CLIP_PROBE === '2') { await k.clickEl(`document.querySelector('[data-act="halfmirror"]')`, 'left', 400); await k.waitUi(ready, 'the cut'); await k.settle(2500); await k.snap('cut'); const [cx, cy] = P('MH_TOP', '1511,217'); await k.click(cx, cy, 'left', 900); await k.settle(1500); await k.snap('menu'); return { id: 'subd-mirror-half', probe: true }; }
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('A closed body: a motorcycle petrol tank', 1);
    await hold(rec, 2200);
    await k.caption('Mirror half: cut the cage in half at the plane and mirror the half back', 2);
    await k.clickEl(`document.querySelector('[data-act="halfmirror"]')`, 'left', 700);
    await k.waitUi(ready, 'the cut'); await k.settle(2500);
    await k.snap('cut');
    await hold(rec, 2200);
    // look from above, so both halves are in view
    const [cx, cy] = P('MH_TOP', '1511,217');   // the TOP face of the view cube
    await k.click(cx, cy, 'left', 900);
    await k.settle(1500); await k.snap('top');
    const [a, b] = [P('MH_DRAG0', '1189,434'), P('MH_DRAG1', '1189,345')];
    await k.caption('Shape one half: drag a point', 3);
    await k.drag(a[0], a[1], b[0], b[1], 10);
    await k.waitUi(ready, 'the drag'); await k.settle(2500);
    await k.snap('dragged');
    rec.mark('poster');
    await k.caption('The other side follows, always symmetric', 4);
    await hold(rec, 3500);
    if (process.env.CLIP_DRY) return { id: 'subd-mirror-half', dry: true };
    return rec.finish('subd-mirror-half', ctx.outDir, ctx.posterDir);
  },
};
