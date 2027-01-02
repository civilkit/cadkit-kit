import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';

// A D-shaped shaft: one deep flat, drafted. The round face beside it follows.
const flat = [[8, -26], [28, -26], [28, 26], [8, 26]];
const doc = { format: 'ck-part', version: 1, name: 'D shaft', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'c', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'w', c: 'c', r: 20 }], constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 45 },
  { type: 'sketch', id: 'S1', plane: { kind: 'std', id: 'top' }, points: flat.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: flat.map((_, i) => ({ type: 'line', id: `e${i}`, p1: `p${i}`, p2: `p${(i + 1) % 4}` })), constraints: [] },
  { type: 'extrude', id: 'C1', op: 'cut', sketch: 'S1', end: 'throughBoth' }] };

export default {
  id: 'draft-flat', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, doc);
    const s = stills(rec, ctx);
    const snap = async (n) => { const d = process.env.CLIP_SNAPS; if (d) await s.k.snap(n); };
    await sleep(2500); await ctx.page.key('z'); await sleep(2000); await s.k.zoom(760, 480, 6); await sleep(1500);
    // the two sketches off: only the shaft in the picture
    console.log('HIDDEN', await s.ev(`JSON.stringify([...document.querySelectorAll('.tree .row')].filter((r)=>/^(F1|S1)$/.test(r.querySelector('.row-name')?.textContent.trim())).map((r)=>{r.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); const b=[...r.querySelectorAll('button')].find((b)=>/hide|show|visib/i.test(b.getAttribute('aria-label')||b.title||'')); b?.click(); return b?(b.getAttribute('aria-label')||b.title):[...r.querySelectorAll('button')].map((b)=>b.getAttribute('aria-label')||b.title);}))`));
    await sleep(2000);
    const pointer = (v) => s.ev(`(()=>{const p=document.getElementById('__ptr'); if(p) p.style.visibility='${v}';})()`);
    const away = async () => { await ctx.page.mouse('mouseMoved', 1000, 700); await pointer('hidden'); };
    const click = async (x, y) => { await pointer(''); await s.k.click(x, y); };
    const view = async (x, y) => { await click(x, y); await sleep(2000); await away(); };
    const front = () => view(1170, 253), home = () => s.press('Home view');
    const set = async (v) => { await s.ev(`(()=>{const i=[...document.querySelectorAll('input')].find((i)=>i.closest('label,div')?.textContent.includes('Angle') && i.type!=='checkbox' && i.type!=='range'); i.focus(); i.value='${v}'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); i.blur();})()`); await sleep(1800); await away(); };
    await away(); await snap('d0-open');
    await s.caption('A round shaft with one flat'); await s.shot(2.5);
    await click(830, 476); await sleep(1200); await away();   // no picture of the bare selection: its drag handles only clutter
    await s.press('Features'); await sleep(1000); await s.press('Draft'); await sleep(2500); await away(); await s.caption('Draft: pick the flat and give it an angle'); await s.shot(1.8);
    for (const v of [6, 10, 14, 18]) { await set(v); await s.shot(0.35); }
    await set(20); await s.caption('The flat tilts, and the round face beside it follows'); await snap('d3-set'); rec.mark('poster'); await s.shot(2.5);
    await click(514, 188); await sleep(2000); await ctx.page.key('Escape'); await sleep(800); await away(); await s.shot(1);
    await front(); await s.caption('From the side: the flat now leans 20 degrees'); await snap('d5-front'); await s.shot(3);
    // the view cube's side arrows step the view round; one picture a step
    const turn = async (x, n) => { for (let i = 0; i < n; i++) { await s.ev(`document.elementFromPoint(${x}, 241)?.closest('button,[role=button],g,svg')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))`); await sleep(900); await s.shot(0.5); } };
    await s.caption('Orbit: still one clean solid');
    await click(1130, 241); await sleep(1200); await away(); await s.shot(0.7); await click(1130, 241); await sleep(1200); await away(); await snap('d6-turned'); await s.shot(1.8);
    await click(1251, 241); await sleep(1200); await away(); await s.shot(0.7); await click(1251, 241); await sleep(1200); await away(); await s.shot(1.5);
    console.log('END', await s.ev(`(document.body.innerText.match(/Errors\\s*\\d+/)||[''])[0] + ' ' + (document.body.innerText.match(/Faces\\s*\\d+/)||[''])[0]`));
    rec.mark('end');
  },
};
