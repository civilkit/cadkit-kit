// Shared by the 0.8.72 clips: open a part, fit it, hide toasts.
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { readFileSync } from 'node:fs';
export async function begin(rec, ctx, doc, name, { home = true } = {}) {
  const { page } = ctx;
  await ctx.openApp();
  await openDoc(ctx, doc, { workspace: PRESET, name });
  await page.eval(`document.querySelector('.start-close')?.click(); 0`);
  const k = kit(rec, ctx); realButtons(page);
  if (home) { await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`); await k.settle(900); }
  await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1500);
  await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast,.tip{display:none !important}'; document.head.appendChild(st); })()`);
  const hold = async (ms) => { for (let t = 0; t < ms; t += 250) await rec.wait(250); };
  const edit = async (id) => { await page.eval(`document.querySelector('.tree .row[data-id="${id}"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`); await k.waitUi(`!!document.querySelector('[data-testid=editor-card]')`, 'the editor', 150000); await k.settle(2500); };
  const card = () => page.eval(`[...document.querySelectorAll('[data-testid=editor-card] [data-path]')].map((e) => e.dataset.path + '=' + (e.querySelector('input,select')?.type === 'checkbox' ? e.querySelector('input').checked : e.querySelector('input,select')?.value)).join(' ') + ' | ' + document.querySelector('[data-testid=editor-card]')?.innerText.replace(/\\s+/g, ' ').slice(0, 400)`);
  return { k, hold, edit, card, page };
}

/** Open a FreeCAD file from the corpus into the running app, as a drop would, and look at it from above. */
export async function openFreecad(k, page, file, as) {
  const b64 = readFileSync(new URL(`../../packages/fcstd/corpus/generated/${file}.FCStd`, import.meta.url)).toString('base64');
  await page.eval(`window.ckOpenFile(new File([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], '${as}'))`);
  await k.waitUi(`!!document.querySelector('.tree .row[data-id="F2"]')`, 'the imported history', 150000);
  await k.settle(4000);
  await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`); await k.settle(2500);
}
