// Helpers for the clips that open the owner's real SolidCraft file and the part saved from it (not a clip: record.mjs only loads NN-name.mjs).
// The files are served read-only on 127.0.0.1 by a throwaway static server (CLIP_FILES, default http://127.0.0.1:5335/) and opened with the
// loopback-only window.ckOpenFile hook, so no file picker or folder name is ever on screen.
const FILES = process.env.CLIP_FILES ?? 'http://127.0.0.1:5335/';

/** Load the app as a returning visitor (no What's new box, no start card) and fetch the file into the page, off camera. */
export async function prepare(ctx, file) {
  const { page, base, rec } = ctx;
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.seenVersion', '0.8.32'); } catch {}` });
  await ctx.openApp();
  await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.start-card{display:none !important}'; document.head.appendChild(st); return 1; })()`);   // the empty-part Start here card is not the subject
  await page.eval(`window.__f = null; fetch(${JSON.stringify(FILES + file)}).then((r) => r.blob()).then((b) => { window.__f = b; }); 0`);
  await rec.waitFor(`!!window.__f`, 'the file to be read', 120000);
}
/** Open the fetched file as if it had been dropped on the window. */
export const open = (ctx, file) => ctx.page.eval(`window.ckOpenFile(window.__f, ${JSON.stringify(file)}); 0`);
export const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
/** A still hold of `ms` real milliseconds: a frame is kept at least every 250 ms (a single long rec.wait gives two frames, which the encoder stretches to at most 1.5 s each). */
export async function hold(rec, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) await rec.wait(250); }
/** Show `shown` ms of the wait, cut `cut` ms (the page keeps running; the cut time is left out of the clip) until `done` is true. */
export async function trimmedWait(rec, ctx, done, { shown = 2500, cut = 14000, limit = 420000, each } = {}) {
  const t0 = Date.now();
  while (!(await ctx.page.eval(done).catch(() => false))) {
    if (Date.now() - t0 > limit) throw new Error('timed out');
    if (each) await each();
    await hold(rec, shown);
    if (await ctx.page.eval(done).catch(() => false)) break;
    await rec.skip(() => new Promise((r) => setTimeout(r, cut)));
  }
}
