// A suspension on your own assembly: say which parts move as the arms and upright by clicking them, then move the wheel.
import { readFileSync } from 'node:fs';
import { start } from './batch58.mjs';
import { sleep } from './lib.mjs';

const doc = () => { const d = JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/suspension-double-wishbone.ckpart', import.meta.url), 'utf8')); delete d.mechanism; d.name = 'My front corner'; return d; };
// screen points of the parts at the 1280x800 view this opens with
const PICKS = { upright: [[902, 454], [956, 496]], lowerArm: [[776, 440]], upperArm: [[793, 324]], tieRod: [[740, 450]], rack: [[502, 331]] };

export default {
  id: 'own-hardpoints', viewport: [1280, 800],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, doc());
    const ev = (x) => page.eval(x);
    const press = (label) => ev(`(()=>{const b=[...document.querySelectorAll('button,[role=tab]')].find((b)=>(b.getAttribute('aria-label')===${JSON.stringify(label)}||b.textContent.trim()===${JSON.stringify(label)}) && b.getBoundingClientRect().width>0); b?.click(); return !!b;})()`);
    await press('Motion'); await sleep(800); await press('Suspension and steering'); await sleep(4000);
    await ev(`(()=>{const e=document.querySelector('[data-testid=motion-timeline]'); if(e) e.style.display='none';})()`);
    await ev(`document.querySelector('button[aria-label="Fit"]')?.click()`); await sleep(1500);
    await rec.begin(); await rec.wait(400);
    await k.caption('Your own assembly: set up a suspension on it', 1);
    await k.clickEl(`document.querySelector('[data-testid=mech-create]')`, 'left', 500);
    await k.clickEl(`document.querySelector('[data-testid=mech-points-toggle]')`, 'left', 500);
    await k.snap('305-ready');
    await k.caption('Click Pick, then click the part in the view', 2);
    const roles = ['upright', 'lowerArm', 'upperArm', 'tieRod', 'rack'];
    for (const role of roles) {
            // one press of Pick takes one part
      for (const [x, y] of PICKS[role]) {
        await ev(`document.querySelector('[data-testid=mech-role-${role}]').scrollIntoView({block:'center'})`);
        await k.clickEl(`document.querySelector('[data-testid=mech-role-${role}] button')`, 'left', 250);
        await k.click(x, y, 'left', 400);
      }
      console.log('BOUND', role, await ev(`document.querySelector('[data-testid=mech-role-${role}] .mech-bound').textContent`));
    }
    await k.snap('305-picked'); rec.mark('poster');
    await k.caption('Then move the wheel', 3);
    await ev(`document.querySelector('input[type=range][aria-label="Wheel travel"]').scrollIntoView({block:'center'})`); await k.settle(800);
    for (const v of [10, 20, 30, 40, 30, 15, 0, -15, -30, -40, -20, 0]) { await ev(`(()=>{const i=document.querySelector('input[type=range][aria-label="Wheel travel"]'); i.value='${v}'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await rec.skip(() => k.settle(900)); await rec.wait(250); }
    await k.snap('305-end'); await rec.wait(1000);
  },
};
