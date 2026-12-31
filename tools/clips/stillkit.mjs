// Clips of things that take a while to redraw at each step (a mechanism solving, a stress check): one settled screenshot per step on a
// made-up time axis, instead of the live screencast, which drops most of the motion and can outlast the run.
import { sleep } from './lib.mjs';
import { kit } from './clipkit.mjs';

export function stills(rec, ctx) {
  const { page } = ctx;
  const k = kit(rec, ctx);
  let t = 0, last = null;
  const ev = (x) => page.eval(x);
  const paint = () => ev(`new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))`);
  const grab = async () => (await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data;
  const settled = async () => { await paint(); let a = await grab(); for (let i = 0; i < 40; i++) { await sleep(150); await paint(); const b = await grab(); if (b === a) return b; a = b; } return a; };
  /** Take the picture as it stands and hold it for `seconds`. */
  const shot = async (seconds = 1 / 12) => { last = await settled(); for (let left = seconds; left > 1e-6; left -= 0.5) { rec.frames.push({ t, data: last }); t += Math.min(left, 0.5); } };   // the encoder caps one frame at 1.5 s
  rec.frames = []; rec.marks = { begin: 0 };
  rec.paint = async () => {};
  rec.mark = (name) => { if (name === 'end' && last) rec.frames.push({ t, data: last }); rec.marks[name] = t; };
  const press = (label) => ev(`(()=>{const b=[...document.querySelectorAll('button,[role=tab]')].find((b)=>(b.getAttribute('aria-label')===${JSON.stringify(label)}||b.textContent.trim()===${JSON.stringify(label)}) && b.getBoundingClientRect().width>0); b?.click(); return !!b;})()`);
  const slide = async (label, amp, steps) => { for (let i = 0; i <= steps; i++) { await ev(`(()=>{const i=document.querySelector('input[type=range][aria-label="${label}"]'); i.value='${(amp * Math.sin((i / steps) * 2 * Math.PI)).toFixed(1)}'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await shot(); } };
  const hideTimeline = () => ev(`(()=>{const e=document.querySelector('[data-testid=motion-timeline]'); if(e) e.style.display='none';})()`);
  return { k, ev, shot, press, slide, hideTimeline, caption: k.caption };
}
