// Curvature colours stay clean while the pointer runs over the faces: hover and selection tints used to break them into blotches.
import { start } from './batch58.mjs';
import { fit } from './asmkit.mjs';
import { rim } from './fix869docs.mjs';

const PATH = [[790, 530], [870, 500], [1010, 520], [990, 620], [840, 640]];

export default {
  id: 'hover-curvature', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, rim(8, 20, 12));
    await fit(ctx, k);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 560, deltaX: 0, deltaY: 420 });
    await k.settle(1500); await rec.begin(); rec.x = 1360; rec.y = 800; await rec.wait(400);
    await k.caption('Surface analysis: colour a part by mean curvature', 1);
    await k.clickEl(`[...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /^Search commands$/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0)`, 'left', 500);
    await k.typeOut('Mean curvature', 70); await k.step(() => page.key('Enter'), 600); await k.settle(2500);
    await k.caption('Hover and pick faces: the colours stay clean', 2);
    for (const [x, y] of PATH) { await k.glide(x, y, 5); await rec.wait(600); if (process.env.CLIP_SNAPS) await k.snap(`304-${x}`); }
    rec.mark('poster');
    await k.click(870, 500, 'left', 900); await rec.wait(1200);
    await k.caption('');
  },
};
