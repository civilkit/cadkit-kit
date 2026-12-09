// Twisted loft between two faces (0.8.39): two square blocks 30 mm apart; the Loft joins the top of one to the bottom of the other, then Twist is set to Degrees (90) and edited to 45.
import { openDoc, kit } from './clipkit.mjs';
const pt = (id, x, y) => ({ id, x, y });
const lines = (a) => a.map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 }));
const sq = (id, name, plane, s) => ({ type: 'sketch', id, name, plane, points: [pt('a', -s, -s), pt('b', s, -s), pt('c', s, s), pt('d', -s, s)], entities: lines([['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]), constraints: [] });
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Two blocks', features: [
  sq('F1', 'Lower square', { kind: 'std', id: 'front' }, 15),
  { type: 'extrude', id: 'F2', name: 'Lower block', op: 'new', sketch: 'F1', end: 'blind', depth: 10 },
  { type: 'plane', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: 40, name: 'Plane 40', autoName: true, id: 'F3' },
  sq('F4', 'Upper square', { kind: 'feature', id: 'F3' }, 15),
  { type: 'extrude', id: 'F5', name: 'Upper block', op: 'new', sketch: 'F4', end: 'blind', depth: 10 },
  { type: 'loft', id: 'F6', name: 'Bridge', op: 'add', sketches: [{ kind: 'face', id: 'F2.C1' }, { kind: 'face', id: 'F5.C0' }] },
] });
export default {
  id: 'twisted-loft',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const MODE = `document.querySelector('.fedit [data-path="twistMode"] select')`;
    if (process.env.CLIP_PROBE) return { id: 'twisted-loft', probe: true };
    await k.key(process.env.CLIP_VIEWKEY || '1'); await k.settle(1200);   // a side view: the turn reads as the outline changing along the bridge
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('Two blocks, and a loft joining the top of one to the bottom of the other', 1);
    await hold(3500);
    await k.caption('Open the Loft: Twist is None, so the bridge is a straight prism', 2);
    const stage = async (n) => { if (process.env.CLIP_ALERTS) console.error('STAGE', n, await page.eval(`document.querySelector('.st-alerts')?.innerText.replace(/\\s+/g, ' ')`)); };
    await stage('before click');
    await stage('after click');
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id=F6]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 900);
    await stage('after dblclick');
    await k.waitUi(`!!document.querySelector('.fedit')`, 'the loft editor');
    await stage('editor open');
    await k.waitUi(`!!${MODE}`, 'the Twist choice');
    await k.waitUi(ready, 'the preview'); await k.settle(1500);
    await hold(2500);
    await k.caption('Choose Degrees: the bridge turns 90° from one face to the other', 3);
    await k.step(() => page.eval(`(() => { const s = ${MODE}; s.value = 'deg'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`), 600);
    await k.waitUi(ready, 'the twisted preview'); await k.settle(2000);
    await k.snap('twist-90');
    if (process.env.CLIP_ALERTS) {
      await page.eval(`document.querySelector('.st-alerts')?.click(); 0`);
      await rec.wait(1200);
      console.error('ALERTS', await page.eval(`JSON.stringify([...document.querySelectorAll('[class*=alert],[class*=history],[class*=notice],[role=alert]')].map((e) => e.className + ': ' + e.innerText.slice(0, 300)))`));
    }
    rec.mark('poster');
    await hold(4000);
    await k.caption('Type another turn: 45°', 4);
    const inp = `document.querySelector('.fedit [data-path="twist"] input')`;
    await k.clickEl(inp, 'left', 400);
    await k.step(() => page.eval(`(() => { const i = ${inp}; i.focus(); i.select(); })()`), 300);
    await k.step(() => page.send('Input.insertText', { text: '45' }), 500);
    await k.key('Tab');
    await k.waitUi(ready, 'the rebuild'); await k.settle(1800);
    await k.snap('twist-45');
    await hold(3500);
    await k.caption('Auto picks the smallest turn that matches the corners', 5);
    await k.step(() => page.eval(`(() => { const s = ${MODE}; s.value = 'auto'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`), 600);
    await k.waitUi(ready, 'the auto preview'); await k.settle(1800);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'twisted-loft', dry: true };
    return rec.finish('twisted-loft', ctx.outDir, ctx.posterDir);
  },
};
