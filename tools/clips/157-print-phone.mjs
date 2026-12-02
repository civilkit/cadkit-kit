// Print plate on a phone-sized screen (0.8.30): an emulated iPhone (390 x 844, real touch events, the yellow dot is the finger): the File menu now lists Print Plate,
// the dialog has touch-sized (44 px) controls, the preview and the list, and ends on the Share to slicer button (the share sheet itself cannot be shown here).
// Load-tolerant (see clipkit.mjs).
import { kit } from './clipkit.mjs';
import { doc } from './156-print-tablet.mjs';

const SEL = (id) => `document.querySelector('[data-testid="${id}"]')`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  id: 'print-phone',
  device: 'tablet',
  viewport: [390, 844],
  width: 780,
  async run(rec, ctx) {
    const { page } = ctx;
    // the part as the restored last session (openDoc waits for the feature tree, which a phone does not show)
    const D = doc();
    const items = { 'cad.autosave.v1': JSON.stringify({ name: D.name, doc: D, savedAt: Date.now() }), 'cad.theme': '"light"' };
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); const it = ${JSON.stringify(items)}; for (const k in it) localStorage.setItem(k, it[k]); } catch {}` });
    await page.goto(ctx.base);
    await rec.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore')`, 'the restore box');
    await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restore').click()`);
    await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '') && document.querySelectorAll('canvas').length > 0`, 'the part to load', 120000);
    await rec.waitFor(`!document.querySelector('.toast')`, 'the notice to go', 20000).catch(() => {});
    await sleep(1500);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const touch = (type, pts) => page.touch(type, pts);
    const tap = async (x, y, hold = 700) => { await k.step(async () => { await touch('touchStart', [{ x, y }]); await sleep(80); await touch('touchEnd'); await sleep(250); }, hold); };
    const tapEl = async (expr, hold = 700) => { const r = await k.rect(expr); await tap(r.x, r.y, hold); };
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const cap = async (text, n) => { await k.caption(text, n); await rec.skip(() => page.eval(`(() => { const e = document.getElementById('__cap'); e.style.left = '195px'; e.style.bottom = 'auto'; e.style.top = '8px'; e.style.maxWidth = '340px'; e.style.fontSize = '14px'; e.style.padding = '8px 14px 8px 10px'; e.style.borderRadius = '18px'; })()`)); await rec.paint(); };
    await k.settle();
    await k.snap('p0');
    console.error(await page.eval(`[...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width>0).map(b=>(b.getAttribute('aria-label')||b.textContent.trim()).slice(0,20)).slice(0,25).join(' | ')`));
    if (process.env.STOP === 'a') return { dry: true };
    await rec.begin();
    rec.x = 195; rec.y = 420;
    await cap('On a phone-sized screen (emulated): open the File menu', 1);
    await hold(2000);
    await tapEl(`document.querySelector('button[aria-label="File"]')`, 900);
    await k.snap('p1-menu');
    await hold(2200);
    await cap('Print Plate is in the menu', 2);
    await tapEl(`[...document.querySelectorAll('button, [role=menuitem], .export-row')].filter((b) => b.getBoundingClientRect().width > 0).find((b) => /Print Plate/.test(b.textContent))`, 700);
    await k.waitUi(`!!${SEL('print-plate-dialog')} && !!${SEL('print-plate-svg')}`, 'the dialog');
    await k.settle();
    await k.snap('p2-dialog');
    rec.mark('poster');
    await cap('Touch-sized controls, the plate preview and the part list', 3);
    await hold(4500);
    await cap('Scroll the list of parts with a finger', 4);
    const L = await k.rect(SEL('print-plate-bodies'));
    const drag = async (x0, y0, x1, y1, n = 8) => {
      await k.step(() => touch('touchStart', [{ x: x0, y: y0 }]), 250, false);
      for (let i = 1; i <= n; i++) await k.step(() => touch('touchMove', [{ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n }]), 90);
      await k.step(() => touch('touchEnd'), 500);
    };
    await drag(L.x, L.y + 40, L.x, L.y - 120);
    await k.snap('p3-list');
    await hold(2500);
    await cap('Share to slicer... opens the share sheet on iPhone/iPad (not shown here)', 5);
    await k.snap('p4-share');
    await hold(5000);
    if (process.env.CLIP_DRY) return { dry: true };
    return rec.finish('print-phone', ctx.outDir, ctx.posterDir);
  },
};
