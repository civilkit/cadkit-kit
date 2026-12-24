// Shared by the wire mesh clips (270 and up): open the tank fitted, and show the file a button saved.
import { tankDoc } from './tankdoc.mjs';
import { button, start } from './batch58.mjs';

/** A tooltip left over from the pointer crossing the ribbon sits in the picture: not wanted here. */
export const hideTips = (ctx) => ctx.page.eval(`(() => { const s = document.createElement('style'); s.textContent = '.tip{display:none !important}'; document.head.appendChild(s); return 1; })()`);

export async function openTank(rec, ctx, wireMesh) {
  const k = await start(rec, ctx, { ...tankDoc(), wireMesh });
  await k.waitUi(`/Faces\\s+[1-9]/.test(document.querySelector('.status')?.textContent || '')`, 'the tank');
  await k.settle(2500); await k.key('z'); await k.settle(1500);
  // keep what a button saves, instead of downloading it
  await ctx.page.eval(`(() => { const make = URL.createObjectURL; URL.createObjectURL = (b) => { window.__saved = b; return make.call(URL, b); }; HTMLAnchorElement.prototype.click = function () {}; return 1; })()`);
  await hideTips(ctx);
  return k;
}
export const openPanel = async (k) => { await k.clickEl(button('Evaluate'), 'left', 500); await k.clickEl(button('Wire mesh'), 'left', 700); await k.settle(2500); await k.hop(1000, 720); };
/** A control of the Wire mesh panel by its name: a field's input or select, a button (data-act), a result, a note or warning, a mode
 *  ("mode-frame"). A control in a section that starts closed (Former, Drawing, Templates) is not drawn: the first look opens the closed sections. */
export const wm = (id) => `(() => {
  const m = ${JSON.stringify(id)}.replace(/^mode-/, ''), sel = [\`[data-path="${id}"] input\`, \`[data-path="${id}"] select\`, \`[data-act="${id}"]\`, \`[data-fact="${id}"]\`, \`[data-note="${id}"]\`, \`[data-warn="${id}"]\`, \`[data-wm="${id}"]\`].join(', ');
  const find = () => (${JSON.stringify(id)}.startsWith('mode-') ? document.querySelector('[data-testid="wire-mesh"] [data-path="mode"] [data-value="' + m + '"]') : document.querySelector('[data-testid="wire-mesh"] :is(' + sel + ')'));
  const e = find();
  if (!e) document.querySelectorAll('[data-testid="wire-mesh"] .fedit-sec.closed > .fedit-sec-head').forEach((h) => h.click());
  return e;
})()`;
export const select = (k, ctx, id, value) => k.step(async () => { await ctx.page.eval(`(() => { const e = ${wm(id)}; e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); await k.sleep(900); }, 500);
export const savedBase64 = (ctx) => ctx.page.eval(`new Promise((done) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1]); r.readAsDataURL(window.__saved); })`);
/** A sheet of paper over the view with the saved file on it. */
export async function showFile(k, ctx, svg, label) {
  await k.rec.skip(() => ctx.page.eval(`(() => {
    const d = document.createElement('div'); d.id = '__file'; d.style.cssText = 'position:fixed;right:40px;top:110px;bottom:120px;width:640px;z-index:2147483000;background:#fff;border-radius:10px;box-shadow:0 12px 50px rgba(0,0,0,.35);padding:14px;display:flex;flex-direction:column;gap:8px;font:600 15px system-ui';
    d.innerHTML = '<div>' + ${JSON.stringify(label)} + '</div><div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center"></div>';
    const img = new Image(); img.style.cssText = 'max-width:100%;max-height:100%'; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)}); d.lastChild.appendChild(img); document.body.appendChild(d); return img.decode().then(() => 1);
  })()`));
  await k.rec.paint();
}
