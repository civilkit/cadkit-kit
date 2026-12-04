// A SolidWorks file shows what it is doing while it opens (0.8.34): the overlay names the kernel's step with one clock, then the notice says where the history stopped and why.
// The NIST CTC 02 sample part (a public test file), served read-only on loopback and opened with the loopback-only window.ckOpenFile hook; the long kernel wait is cut and captioned.
import { kit } from './clipkit.mjs';
import { hold, trimmedWait } from './scfile.mjs';

const FILES = process.env.CLIP_SW_FILES ?? 'http://127.0.0.1:5362/';
const NAME = 'nist_ctc_02.SLDPRT';

export default {
  id: 'sldprt-progress-line',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.seenVersion', '0.8.33'); } catch {}` });
    await ctx.openApp();
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.start-card{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`window.__f = null; fetch(${JSON.stringify(FILES + 'ctc02')}).then((r) => r.blob()).then((b) => { window.__f = b; }); 0`);
    await rec.waitFor(`!!window.__f`, 'the file to be read', 120000);
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 700;
    await k.caption('Open a SolidWorks part with its feature history', 1);
    await hold(rec, 1500);
    await k.step(() => page.eval(`window.ckOpenFile(window.__f, ${JSON.stringify(NAME)}); 0`), 800);
    await rec.waitFor(`!!document.querySelector('.busy-overlay')`, 'the progress line', 60000);
    await k.caption('The line names the step the kernel is on, and the clock is real. Part of the wait is cut here', 2);
    await trimmedWait(rec, ctx, `!document.querySelector('.busy-overlay') || /checking the rebuilt part|Opening /i.test(document.querySelector('.busy-overlay')?.textContent || '')`, { shown: 1500, cut: 12000 });
    await k.caption('Then the history is checked against the file, and the part is rebuilt feature by feature', 3);
    await trimmedWait(rec, ctx, `!document.querySelector('.busy-overlay')`, { shown: 1500, cut: 12000 });
    await rec.waitFor(`[...document.querySelectorAll('.toast')].some((e) => /SolidWorks/.test(e.textContent))`, 'the notice', 30000);
    await k.caption('The notice says how much of the history was rebuilt, where it stopped and why', 4);
    rec.mark('poster');
    await hold(rec, 6000);
    if (process.env.CLIP_DRY) return { id: 'sldprt-progress-line', dry: true };
    return rec.finish('sldprt-progress-line', ctx.outDir, ctx.posterDir);
  },
};
