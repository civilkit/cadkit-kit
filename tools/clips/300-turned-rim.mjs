// An arc about a point across the axis, turned about it: the bulging rim reads as bulging in the curvature colours.
import { start } from './batch58.mjs';
import { fit } from './asmkit.mjs';
import { rim } from './fix869docs.mjs';

export default {
  id: 'turned-rim', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, rim(-8, 20, 12));
    await fit(ctx, k);
    await k.settle(1500); await rec.begin(); rec.x = 900; rec.y = 600; await rec.wait(400);   // first frame
    await k.caption('A rim turned from an arc whose centre is across the axis', 1); await k.snap('300a'); await rec.wait(1800);
    await k.caption('Colour it by mean curvature', 2);
    await k.clickEl(`[...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /^Search commands$/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0)`, 'left', 500);
    await k.typeOut('Mean curvature', 80); await k.step(() => page.key('Enter'), 600); await k.settle(2500); await k.snap('300b');
    await k.caption('It bulges outwards all round, and the colours say so', 3); rec.mark('poster'); await rec.wait(1500);
    for (let i = 0; i < 8; i++) await k.drag(1360, 800, 1420, 800, 3)   // (from beside the part: hovering it tints the face over the colours);
    await k.snap('300c'); await rec.wait(2000);
    await k.caption('');
  },
};
