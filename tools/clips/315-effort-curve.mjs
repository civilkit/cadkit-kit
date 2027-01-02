// The effort curve: drive a lever press through its stroke with a weight on it, and see the force at the handle.
import { readFileSync } from 'node:fs';
import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';

export default {
  id: 'effort-curve', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/assembly-seated-press.ckpart', import.meta.url), 'utf8')));
    const s = stills(rec, ctx);
    await sleep(2500); await s.k.click(1133, 241); await sleep(900); await ctx.page.key('z'); await sleep(2000); await s.k.zoom(760, 755, 13); await sleep(800);
    await s.k.click(23, 167); await sleep(1500);
    await s.ev(`[...document.querySelectorAll('.asm-tab')].find((e)=>/Motion/.test(e.textContent))?.click()`);
    await rec.waitFor(`!!document.querySelector('[data-testid=press-peak]')`, 'the curve', 60000); await sleep(3000);
    const away = () => ctx.page.mouse('mouseMoved', 1000, 700);
    const field = (sel, v) => s.ev(`(()=>{const i=document.querySelector('${sel}'); i.value='${v}'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    const slide = (v) => s.ev(`(()=>{const i=document.querySelector('.press-panel input[type=range]'); i.value='${v}'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    // a point on the lever half way from the handle's arrow to the pivot, wherever the view has put them
    const halfway = async () => JSON.parse(await s.ev(`JSON.stringify((()=>{const at=(t)=>{const g=[...document.querySelectorAll('[data-mark]')].find((e)=>e.textContent.includes(t)); const r=g.querySelector('circle, path, line').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2];}; const p=at('Pivot'), h=at('Handle'); return [Math.round((p[0]+h[0])/2), Math.round(p[1]+3)];})())`));
    const say = async (l) => console.log(l, await s.ev(`[document.querySelector('[data-testid=press-peak]')?.textContent, [...document.querySelectorAll('[data-mark] text')].map(e=>e.textContent).join(';')].join(' | ')`));
    await away(); await s.caption('A weight on a lever: how hard must the handle be pushed?'); await s.shot(3.5); await say('OPEN');
    await s.caption('Move through the stroke: the parts move and the force follows'); rec.mark('poster');
    for (let i = 0; i <= 36; i++) { await slide((-5 * Math.sin((i / 36) * 2 * Math.PI)).toFixed(1)); await sleep(350); await s.shot(0.12); }
    await slide(0); await sleep(300); await s.ev(`document.querySelector('[data-act=press-reset]').click()`); await away(); await sleep(900);
    await s.caption('Change the weight: every force on the curve is worked out again'); await s.shot(1.5);
    await field('[data-path="pressKg"] input', '120'); await sleep(2500); await s.shot(3); await say('120KG');
    await s.caption('Pick where you push: nearer the pivot takes more force'); await s.shot(1);
    await s.ev(`[...document.querySelectorAll('.press-panel button')].find((b)=>/Pick point: handle/.test(b.getAttribute('aria-label')))?.click()`); await sleep(1500); await s.shot(1.5);
    const at = await halfway(); await s.k.click(at[0], at[1]); await sleep(3000); await away(); await s.shot(4); await say('PICKED');
    rec.mark('end');
  },
};
