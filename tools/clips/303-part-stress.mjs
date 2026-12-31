// Stress of one part under the linkage's forces: the sample's lower arm, then closer in.
import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';
import { stills } from './stillkit.mjs';
import { readFileSync } from 'node:fs';

export default {
  id: 'part-stress', viewport: [1280, 800],
  async run(rec, ctx) {
    await start(rec, ctx, JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/suspension-double-wishbone.ckpart', import.meta.url), 'utf8')));
    const s = stills(rec, ctx);
    await s.press('Motion'); await sleep(1000); await s.press('Suspension and steering'); await sleep(5000); await s.hideTimeline(); await s.press('Fit'); await ctx.page.key('z'); await sleep(1500);
    await s.ev(`(()=>{const e=document.querySelector('.mech-stress select'); e.value='F4'; e.dispatchEvent(new Event('change',{bubbles:true}));})()`); await sleep(800);
    await s.ev(`document.querySelector('[data-testid=mech-stress-run]').scrollIntoView({block:'center'})`);
    await s.caption('Pick one part: its forces come from the linkage'); await s.shot(2.5);
    await s.press('Check stress'); await rec.waitFor(`!!document.querySelector('[data-testid=mech-stress-result]')`, 'the stress result', 180000); await sleep(2000);
    await s.ev(`document.querySelector('[data-testid=mech-stress-result]').scrollIntoView({block:'center'})`);
    await s.caption('Coloured by stress, with the peak and the safety factor'); await s.shot(2);
    for (let i = 0; i < 14; i++) { await ctx.page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 405, deltaX: 0, deltaY: -150 }); await sleep(120); await s.shot(); }
    rec.mark('poster'); await s.shot(4);
  },
};
