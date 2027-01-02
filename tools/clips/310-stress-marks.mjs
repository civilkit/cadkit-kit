// The stress panel's marks: held and loaded faces drawn on the part and named by side, then the peak and the deformed shape.
import { start, button } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';

// an L bracket, 120 out and 80 up, 10 thick, 50 wide, standing upright (Z up)
const P = [[0, 0], [120, 0], [120, 10], [10, 10], [10, 80], [0, 80]];
const bracket = () => ({ format: 'ck-part', version: 1, upAxis: 'z', name: 'Shelf bracket', material: 'steel', rollback: null, counters: {}, seq: 3, features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'xz' }, points: P.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: P.map((_, i) => ({ id: `e${i}`, type: 'line', p1: `p${i}`, p2: `p${(i + 1) % P.length}` })), constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 50 }] });

export default {
  id: 'stress-marks', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, bracket());
    const s = stills(rec, ctx);
    // the captions sit right of the stress panel, so Run analysis is never covered
    const say = async (t) => { await s.caption(t); await s.ev(`document.getElementById('__cap').style.left='915px'`); };
    await sleep(1500); await s.k.click(1133, 241); await sleep(900); await s.k.click(1133, 241); await sleep(900); await s.press('Fit'); await ctx.page.key('z'); await sleep(2500);
    
    await s.press('Evaluate'); await sleep(800); await s.press('Stress'); await sleep(1500); await s.k.click(1248, 440); await sleep(2000); await s.k.zoom(640, 520, 16); await sleep(800);
    const m = (type, x, y, buttons) => ctx.page.send('Input.dispatchMouseEvent', { type, x, y, button: 'middle', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    await m('mousePressed', 700, 450, 4); for (let i = 1; i <= 10; i++) await m('mouseMoved', 700 - 28 * i, 450, 4); await m('mouseReleased', 420, 450, 0);
    await sleep(800);
    const pick = async (which, x, y) => {
      await s.ev(`document.querySelector('[data-pick="${which}"]').click()`); await sleep(600);
      await s.k.click(x, y); await sleep(900); await s.shot(1.2);
      await s.ev(`document.querySelector('[data-pick="${which}"]').click()`); await sleep(600);
    };
    await ctx.page.mouse('mouseMoved', 1100, 700); await sleep(1000);
    await say('Held faces and loads are now drawn on the part'); await s.shot(2);
    await pick('support', 836, 370);
    await pick('1', 979, 529);
    await s.ev(`(()=>{const i=document.querySelector('[data-load="1"] input'); i.value='500'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); i.blur();})()`); await sleep(600);
    await say('Faces are named by feature and side'); await s.shot(3);
    await s.ev(`[...document.querySelectorAll('.fea-panel button')].find((b)=>b.textContent.trim()==='Add load').click()`); await sleep(600);
    await pick('2', 979, 529);
    await s.ev(`document.querySelector('[data-pick="2"]').click()`); await sleep(600); await s.k.click(812, 288); await sleep(900); await s.ev(`document.querySelector('[data-pick="2"]').click()`); await sleep(600);
    await say('Loads on one face sit side by side, and a shared force shows each share'); await s.shot(3);
    await s.ev(`document.querySelector('[data-testid=fea-run]').click()`);
    await rec.waitFor(`!!document.querySelector('[data-testid=fea-results]')`, 'the result', 180000); await sleep(2000);
    await ctx.page.mouse('mouseMoved', 1100, 700); await sleep(1500);
    await say('The highest stress is marked where it is'); rec.mark('poster'); await s.shot(3.5);
    await s.ev(`(()=>{const c=document.querySelector('input[aria-label="Deformed shape"]') ?? [...document.querySelectorAll('[data-testid=fea-results] label')].find((l)=>/Deformed/.test(l.textContent)).querySelector('input'); c.click();})()`); await sleep(1500);
    await s.ev(`document.querySelector('[data-testid=fea-results] .fea-legend').scrollIntoView({block:'start'})`); await sleep(600);
    await say('Deformed shape: the movement, drawn larger'); await s.shot(4);
    await s.k.click(1191, 215); await sleep(2500);
    await say('Seen head on, a load pointing away from you shows as a circled cross'); await s.shot(3);
    rec.mark('end');
  },
};
