// Edge rings (0.8.50): in Edit SubD, Select ring grows a picked edge to the row of parallel edges across a band of faces, and Select loop
// to the line of edges it belongs to; the picked edges then move together. On a motorcycle petrol tank (tools/clips/tankdoc.mjs).
// Positions are for 1600 x 1000: ER_EDGE is a cage edge near the tail of the tank.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-edge-ring',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    const count = `(/(\\d+) selected/.exec(document.querySelector('.subd-panel')?.textContent || '') || [])[1] || 'none'`;
    await openTankInEditSubd(ctx, k);
    const step = `[...document.querySelectorAll('.subd-panel input')].find((i) => i.getAttribute('aria-label') === 'Step')`;
    await k.clickEl(step, 'left', 200);
    await k.step(async () => { await page.eval(`(() => { const i = ${step}; i.focus(); i.select(); return 1; })()`); await page.send('Input.insertText', { text: '12' }); }, 400);
    await k.snap('start');
    if (process.env.CLIP_PROBE === '3') {   // click each point of ER_SCAN ("x,y;x,y"), grow to the ring, report how many edges
      const out = [];
      for (const [i, pt] of (process.env.ER_SCAN || '').split(';').entries()) {
        const [x, y] = pt.split(',').map(Number);
        await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Clear')?.click(); 0`);
        await k.click(x, y, 'left', 300);
        await k.clickEl(`document.querySelector('[data-act="grow-ring"]')`, 'left', 300); await k.settle(400);
        out.push(`${pt} -> ${await page.eval(count)}`);
        await k.snap(`ring${i}`);
      }
      console.log(out.join('\n'));
      return { id: 'subd-edge-ring', probe: true };
    }
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    const [ex, ey] = P('ER_EDGE', '1150,452');
    await k.clickEl(`document.querySelector('[data-display="cage"]')`, 'left', 300);   // the cage alone, so the picked edges stand out
    await k.settle(600);
    await k.caption('Edit SubD: pick one edge of the tank', 1);
    await k.click(ex, ey, 'left', 1400);
    await k.snap('one');
    await k.caption('Select ring: the row of parallel edges round the tank', 2);
    await k.clickEl(`document.querySelector('[data-act="grow-ring"]')`, 'left', 700);
    await k.waitUi(`/[2-9][0-9]* selected|[1-9][0-9]+ selected/.test(document.querySelector('.subd-panel')?.textContent || '')`, 'the ring'); await k.settle(800);
    await k.snap('ring');
    await hold(rec, 2200);
    await k.caption('Move the whole ring at once: lift the band', 3);
    for (let i = 0; i < 2; i++) { await k.clickEl(`document.querySelector('[data-move="+Z"]')`, 'left', 500); await k.waitUi(ready, 'the move'); await k.settle(1200); }
    await k.clickEl(`document.querySelector('[data-display="both"]')`, 'left', 500); await k.settle(1000);
    await k.snap('moved');
    rec.mark('poster');
    await hold(rec, 3000);
    if (process.env.CLIP_DRY) return { id: 'subd-edge-ring', dry: true };
    return rec.finish('subd-edge-ring', ctx.outDir, ctx.posterDir);
  },
};
