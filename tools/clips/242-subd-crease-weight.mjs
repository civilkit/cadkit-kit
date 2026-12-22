// Crease Weight (0.8.50): in Edit SubD a picked edge line gets a crease weight from 0 (smooth) to 1 (a full crease); in between the
// line stays sharp for a few subdivision levels and then rounds, the soft character line of a body panel. On a motorcycle petrol tank
// (tools/clips/tankdoc.mjs). Positions are for 1600 x 1000: CW_EDGE is a cage edge on the tank's shoulder.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { openTankInEditSubd } from './tankdoc.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'subd-crease-weight',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = kit(rec, ctx);
    const ready = `document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`;
    const slider = `document.querySelector('.subd-weight input')`;
    const at = async (w) => { const r = await page.eval(`(() => { const b = ${slider}.getBoundingClientRect(); return [b.left, b.width, b.top + b.height / 2]; })()`); return [r[0] + 8 + w * (r[1] - 16), r[2]]; };
    const setWeight = async (w) => { const [x, y] = await at(w); await k.click(x, y, 'left', 600); await k.waitUi(ready, `weight ${w}`); await k.settle(1500); await k.snap(`w${w}`); };
    const dbl = async (x, y) => { await k.glide(x, y, 3); await k.step(async () => { for (let i = 0; i < 2; i++) { await page.mouse('mousePressed', x, y, 'left'); await page.mouse('mouseReleased', x, y, 'left'); } }, 600); };
    await openTankInEditSubd(ctx, k);
    await k.snap('start');
    if (process.env.CLIP_PROBE === '2') return { id: 'subd-crease-weight', probe: true };
    if (process.env.CLIP_PROBE === '3') {   // find cage edges: double-click each point of CW_SCAN ("x,y;x,y"), report how many edges got picked
      const out = [];
      for (const [i, pt] of (process.env.CW_SCAN || '').split(';').entries()) {
        const [x, y] = pt.split(',').map(Number);
        await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Clear')?.click(); 0`);
        await dbl(x, y); await k.settle(500);
        out.push(`${pt} -> ${await page.eval(`(/(\\d+) selected/.exec(document.querySelector('.subd-panel')?.textContent || '') || [])[1] || 'none'`)}`);
        await k.snap(`scan${i}`);
      }
      console.log(out.join('\n'));
      return { id: 'subd-crease-weight', probe: true };
    }
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('A petrol tank body in Edit SubD: its cage shapes the surface', 1);
    await hold(rec, 2200);
    const [ex, ey] = P('CW_EDGE', '1100,580');
    await k.caption('Double-click an edge to pick its line, then crease it', 2);
    await dbl(ex, ey);
    await k.waitUi(`/[2-9][0-9]* selected|[1-9][0-9]+ selected/.test(document.querySelector('.subd-panel')?.textContent || '')`, 'the line'); await k.settle(800);
    await k.snap('loop');
    await k.clickEl(`document.querySelector('[data-act="crease"]')`, 'left', 500);
    await k.waitUi(ready, 'the crease'); await k.settle(2500);
    await k.snap('w1');
    await hold(rec, 2200);
    await k.caption('Lower the weight and the line softens: sharp, soft or anything between', 3);
    await setWeight(0.5);
    await hold(rec, 2000);
    rec.mark('poster');
    await setWeight(0.25);
    await hold(rec, 1800);
    await k.caption('Weight 0 is smooth again. Each change is one undo step', 4);
    await setWeight(0);
    await hold(rec, 2500);
    if (process.env.CLIP_DRY) return { id: 'subd-crease-weight', dry: true };
    return rec.finish('subd-crease-weight', ctx.outDir, ctx.posterDir);
  },
};
