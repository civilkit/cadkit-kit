// Continuity bar and live zebra (0.8.39): two surfaces meet (a cylinder wall and a dome); the bar reads the gap, angle and curvature of the join, and Zebra stripes show the same join.
import { openDoc, kit } from './clipkit.mjs';
const pt = (id, x, y) => ({ id, x, y });
// profile in the front plane: the foot (10,0)-(0,0), a wall up to (10,20), a quarter circle over the top to (0,30), and the axis back down; revolved into a capsule end (a solid)
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Wall and dome', features: [
  { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'front' }, points: [pt('o', 0, 0), pt('a', 10, 0), pt('b', 10, 20), pt('c', 0, 20), pt('d', 0, 30)],
    entities: [{ id: 'e0', type: 'line', p1: 'o', p2: 'a' }, { id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'arc', c: 'c', p1: 'b', p2: 'd' }, { id: 'e3', type: 'line', p1: 'd', p2: 'o' }], constraints: [] },
  { type: 'revolve', id: 'F2', name: 'Wall and dome', op: 'add', sketch: 'F1', axis: 'e3', angle: 360, end: 'blind' },
], seq: 3 });
export default {
  id: 'continuity-bar',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { handles: false, selectionBar: false } });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    // the quality bar sits at the bottom of the view, so the captions go to the top of it
    const cap = k.caption;
    k.caption = async (t, n) => { await cap(t, n); await rec.skip(() => page.eval(`(() => { const e = document.getElementById('__cap'); e.style.bottom = 'auto'; e.style.top = '262px'; })()`)); await rec.paint(); };
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const tabBtn = (n) => `[...document.querySelectorAll('[role=tab]')].find((e) => e.textContent.trim() === '${n}')`;
    const bar = `document.querySelector('[data-testid="continuity-bar"]')`;
    const clickMod = async (x, y, modifiers) => { await k.glide(x, y, 3); await k.step(async () => { for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers }); }, 700); };
    if (process.env.CLIP_PROBE) return { id: 'continuity-bar', probe: true };
    await rec.begin();
    rec.x = 1000; rec.y = 300;
    await k.caption('A cylinder wall and a dome: two faces that meet along one edge', 1);
    await hold(2500);
    await k.caption('Evaluate tab, Surface analysis list, Continuity: the quality bar opens', 2);
    await k.clickEl(tabBtn('Evaluate'), 'left', 600);
    await k.clickEl(`document.querySelector('.rb-items .slot-more')`, 'left', 900);
    await k.clickEl(`[...document.querySelectorAll('[role^=menuitem], .menu-item, button, li')].find((e) => /^Continuity/.test(e.textContent.trim()) && e.getBoundingClientRect().width > 0)`, 'left', 900);
    await k.waitUi(`!!${bar}`, 'the continuity bar');
    await hold(1800);
    await k.caption('Click the wall, Shift-click the dome: the bar reads the edge they share', 3);
    await clickMod(925, 661, 0);
    await clickMod(925, 430, 8);
    await k.settle(1500);
    await hold(2500);
    await k.snap('c3');
    await k.caption('G1: no gap and no angle, but the curvature differs. The edge is coloured red where it falls short', 4);
    await hold(1500);
    rec.mark('poster');
    await hold(2000);
    await k.caption('Needed G1: the same edge now passes, and turns green', 5);
    await k.choose(`document.querySelector('.cont-bar select')`, '/G1/', 1500);
    await k.snap('c5');
    await hold(2500);
    await k.caption('Zebra stripes (Display, Analysis tab) show the same join as stripes', 6);
    await k.clickEl(`document.querySelector('.cont-x')`, 'left', 500);
    await clickMod(700, 700, 0);
    await k.clickEl(`document.querySelector('.view-rail .display-btn')`, 'left', 800);
    await k.waitUi(`!!document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'the Display panel');
    await k.clickEl(`document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'left', 700);
    await k.choose(`document.querySelector('#dm-analysis')`, '/Zebra/', 1500);
    await k.snap('c6');
    await hold(3500);
    await k.caption('The stripes meet at the seam without a kink (G1), but their pattern changes there: the curvature jump', 7);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'continuity-bar', dry: true };
    return rec.finish('continuity-bar', ctx.outDir, ctx.posterDir);
  },
};
