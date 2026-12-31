// Shared by the Photo preview clips (306 and up): stills of the traced picture (it takes seconds at each step) on a made-up time axis.
// Needs WebGPU in the recording browser (on a Mac: UX_CHROME_ARGS="--enable-unsafe-webgpu --use-angle=metal").
import { readFileSync } from 'node:fs';
import { openDoc, realButtons } from './clipkit.mjs';
import { stills } from './stillkit.mjs';
import { sleep } from './lib.mjs';

export const sample = (name) => JSON.parse(readFileSync(new URL(`../../apps/cad/public/samples/${name}.ckpart`, import.meta.url), 'utf8'));
export const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;

/** Open a part, fit it and (unless told not to) switch Photo preview on; hands back the still and step helpers. */
export async function renderStart(rec, ctx, doc, { preview = true } = {}) {
  const { page } = ctx;
  realButtons(page);
  await openDoc(ctx, doc, { workspace: { leftTabs: true, ribbon: 'on' } });
  const s = stills(rec, ctx), { k, ev } = s;
  await ev(`(()=>{document.querySelector('.start-close')?.click(); const st=document.createElement('style'); st.textContent='.toast,.tip{display:none !important} .photo-ind{animation:none !important}'; document.head.appendChild(st);})()`);
  await k.settle(600);
  await ev(`[...document.querySelectorAll('[role=tab]')].find((b)=>/^View$/.test(b.textContent.trim()))?.click()`); await sleep(500);
  await ev(`document.querySelector('button[aria-label="Fit"]')?.click()`); await sleep(1500);
  /** wait for the finished picture */
  const traced = async () => { await sleep(2000); for (let i = 0; i < 120; i++) { if (await ev(`${TID('photo-indicator')}?.dataset.state`) === 'ready') break; await sleep(500); } await sleep(500); };
  const photo = async () => { await ev(`[...document.querySelectorAll('.ribbon button')].find((b)=>/Photo preview/.test(b.textContent))?.click()`); await traced(); };
  const fire = (expr, type, value) => ev(`(()=>{const e=${expr}; const set=Object.getOwnPropertyDescriptor(e.constructor.prototype,'value').set; set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event('${type}',{bubbles:true}));})()`);
  const click = (x, y) => page.mouse('mousePressed', x, y).then(() => page.mouse('mouseReleased', x, y));
  if (preview) await photo();
  return { ...s, traced, photo, fire, click };
}
