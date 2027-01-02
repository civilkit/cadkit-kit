// A four-bar linkage swinging under its own weight: Motion > Physics > Accurate solves it from the mates and masses, and the timeline plays it.
import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';

// pivots A and D on the stand; the crank starts up and to the left, so its weight sets the linkage going
const A = [0, 0], D = [120, 0], AB = 50, BC = 110, CD = 80, start150 = (150 * Math.PI) / 180;
const B = [AB * Math.cos(start150), AB * Math.sin(start150)];
const C = (() => { const dx = D[0] - B[0], dy = D[1] - B[1], d = Math.hypot(dx, dy), a = (BC * BC - CD * CD + d * d) / (2 * d), h = Math.sqrt(BC * BC - a * a); return [B[0] + (a * dx - h * dy) / d, B[1] + (a * dy + h * dx) / d]; })();

const circle = (id, n, [x, y], r, op, depth, end = 'blind') => [
  { type: 'sketch', id: `S${id}`, plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x, y }], entities: [{ type: 'circle', id: 'e1', c: 'c', r }], constraints: [] },
  { type: 'extrude', id: n, op, sketch: `S${id}`, end, depth }];
const poly = (id, n, pts, depth) => [
  { type: 'sketch', id: `S${id}`, plane: { kind: 'std', id: 'front' }, points: pts.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: pts.map((_, i) => ({ type: 'line', id: `e${i}`, p1: `p${i}`, p2: `p${(i + 1) % pts.length}` })), constraints: [] },
  { type: 'extrude', id: n, op: 'add', sketch: `S${id}`, end: 'blind', depth }];
/** a flat bar from the origin to `to` with round ends */
const bar = (to) => { const l = Math.hypot(...to), n = [(-to[1] / l) * 7, (to[0] / l) * 7]; return [
  ...poly('b', 'BAR', [[n[0], n[1]], [-n[0], -n[1]], [to[0] - n[0], to[1] - n[1]], [to[0] + n[0], to[1] + n[1]]], 5),
  ...circle('e0', 'END0', [0, 0], 7, 'add', 5), ...circle('e1', 'END1', to, 7, 'add', 5)]; };
const part = (name, features) => ({ format: 'ck-part', version: 1, name, material: 'steel', features });
const rel = (p, q) => [p[0] - q[0], p[1] - q[1]];
const insert = (id, name, doc, [x, y], z, fixed) => ({ type: 'insertPart', id, name, part: doc, dx: x, dy: y, dz: z, ...(fixed ? { fixed: true } : {}) });
const stand = part('Stand', [...poly('p', 'PLATE', [[-18, -14], [138, -14], [138, 14], [-18, 14]], 8), ...circle('a', 'PINA', A, 3, 'add', 13), ...circle('d', 'PIND', D, 3, 'add', 13)]);
const crank = part('Crank', [...bar(B), ...circle('h', 'HOLE', [0, 0], 3.2, 'cut', 5, 'throughBoth'), ...circle('pin', 'PIN', B, 3, 'add', 10)]);
const rocker = part('Rocker', [...bar(rel(C, D)), ...circle('h', 'HOLE', [0, 0], 3.2, 'cut', 5, 'throughBoth'), ...circle('pin', 'PIN', rel(C, D), 3, 'add', 10)]);
const coupler = part('Coupler', [...bar(rel(C, B)), ...circle('h0', 'HOLE0', [0, 0], 3.2, 'cut', 5, 'throughBoth'), ...circle('h1', 'HOLE1', rel(C, B), 3.2, 'cut', 5, 'throughBoth')]);
const hinge = (id, name, a, b, a2, b2) => ({ type: 'mate', id, name, kind: 'hinge', a, b, a2, b2 });

export const doc = { format: 'ck-part', version: 1, upAxis: 'y', name: 'Four-bar linkage', material: 'steel', features: [
  insert('F1', 'Stand', stand, [0, 0], 0, true), insert('F2', 'Crank', crank, A, 8), insert('F3', 'Rocker', rocker, D, 8), insert('F4', 'Coupler', coupler, B, 13),
  hinge('F5', 'Crank on stand', 'HOLE.S.e1@F2.1', 'PINA.S.e1@F1.1', 'BAR.C0@F2.1', 'PLATE.C1@F1.1'),
  hinge('F6', 'Rocker on stand', 'HOLE.S.e1@F3.1', 'PIND.S.e1@F1.1', 'BAR.C0@F3.1', 'PLATE.C1@F1.1'),
  hinge('F7', 'Coupler on crank', 'HOLE0.S.e1@F4.1', 'PIN.S.e1@F2.1', 'BAR.C0@F4.1', 'BAR.C1@F2.1'),
  hinge('F8', 'Coupler on rocker', 'HOLE1.S.e1@F4.1', 'PIN.S.e1@F3.1', 'BAR.C0@F4.1', 'BAR.C1@F3.1'),
], appearance: {
  '@body:PLATE.C0@F1.1': { color: '#4a515c', finish: 'matte' }, '@body:PINA.C0@F1.1': { color: '#4a515c', finish: 'matte' }, '@body:PIND.C0@F1.1': { color: '#4a515c', finish: 'matte' }, '@body:PLATE.C1@F1.1': { color: '#4a515c', finish: 'matte' }, '@body:BAR.C0@F2.1': { color: '#c9a24a', finish: 'brushed' },
  '@body:BAR.C0@F3.1': { color: '#c2563f', finish: 'brushed' }, '@body:BAR.C0@F4.1': { color: '#3d6fb4', finish: 'brushed' } } };

export default {
  id: 'gravity-motion', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, doc);
    const s = stills(rec, ctx);
    const snap = async (n) => { const d = process.env.CLIP_SNAPS; if (d) await s.k.snap(n); };
    // the front of the view cube: the linkage swings flat to the eye; then out as far as it goes, leaving room below for the swing
    await sleep(2000); await s.k.click(1170, 253); await sleep(1800); await ctx.page.key('z'); await sleep(2000); await s.k.zoom(760, 215, 12); await sleep(1500);
    const quiet = () => s.ev(`(()=>{const p=document.getElementById('__ptr'); if(p) p.style.visibility='hidden'; document.activeElement?.blur?.();})()`);
    const pointer = () => s.ev(`(()=>{const p=document.getElementById('__ptr'); if(p) p.style.visibility='';})()`);
    const away = async () => { await ctx.page.mouse('mouseMoved', 660, 660); await quiet(); };
    const inView = () => s.ev(`(()=>{document.querySelector('[data-section="motion.physics"]')?.scrollIntoView({block:'start'});})()`);
    const say = async (text, n, above) => { await s.caption(text, n); if (above) await s.ev(`(()=>{const c=document.getElementById('__cap'); if(c) c.style.bottom='${above}px';})()`); };
    const tl = (show) => s.ev(`(()=>{const e=document.querySelector('[data-testid=motion-timeline]'); if(e) e.style.display='${show ? '' : 'none'}';})()`);
    const click = async (expr) => { await pointer(); await s.k.clickEl(expr, 'left', 300); await sleep(900); await away(); };
    const btn = (t) => `[...document.querySelectorAll('button,[role=tab]')].find((b)=>(b.getAttribute('aria-label')==='${t}'||b.textContent.trim()==='${t}') && b.getBoundingClientRect().width>0)`;
    await away(); await say('A four-bar linkage: four parts held by hinge mates', 1); await s.shot(3);
    await click(btn('Motion'));
    await click(btn('Physics')); await inView(); await sleep(600);
    await say('Motion, Physics: choose Accurate, solved from the mates and part masses', 2, 150); await s.shot(1.8);
    await click(`document.querySelector('[data-value=accurate]')`); await inView(); await sleep(600); await s.shot(2);
    await say('Press Run: gravity does the rest', 3, 150); await s.shot(1);
    await click(`[...document.querySelectorAll('[data-testid=physics-section] button, [data-section="motion.physics"] button')].find((b)=>b.textContent.trim()==='Run')`);
    await rec.waitFor(`!!document.querySelector('.mtl-scrub') && !document.querySelector('.mtl-scrub').disabled`, 'the study', 90000);
    await sleep(1500); await inView(); await away(); await say('The run is saved as a study on the timeline', 4, 250); await sleep(600); await s.shot(3);
    const scrub = (f) => s.ev(`(()=>{const i=document.querySelector('.mtl-scrub'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i, String(+i.min + (i.max - i.min) * ${f})); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await tl(false); await say('Released at rest, it swings under its own weight. No contact or friction', 5, 565); await s.shot(1);
    const play = async () => { for (let i = 0; i <= 45; i++) { await scrub(i / 45); await s.shot(1 / 15); if (i === 4) rec.mark('poster'); if (i % 10 === 0) console.log('frame', i, new Date().toTimeString().slice(0, 8)); } };
    await play(); await s.shot(1);
    await scrub(0); await tl(true); await say('Play, scrub or export the study', 6, 250); await sleep(500); await s.shot(3);
    console.log('END', await s.ev(`(document.body.innerText.match(/Errors\\s*\\d+/)||[''])[0]`));
    rec.mark('end');
  },
};
