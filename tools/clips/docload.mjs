// Helper for the clips that start from a part document (not a clip: record.mjs only loads NN-name.mjs). The document is stored as the restored last
// session before the page loads, then restored with the Restore button, so the ribbon layout of a returning visitor is kept.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function loadDoc(ctx, doc, name = doc.name) {
  const { page, base, rec } = ctx;
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.seenVersion', '0.8.33'); localStorage.setItem('cad.autosave.v1', JSON.stringify({ name: ${JSON.stringify(name)}, doc: ${JSON.stringify(doc)}, savedAt: Date.now() })); } catch {}` });
  await page.goto(base);
  await rec.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore')`, 'the restore box');
  await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restore').click()`);
  await rec.waitFor(`document.querySelectorAll('.tree .row[data-id]').length >= 1 && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the part', 120000);
  await rec.waitFor(`!document.querySelector('.toast')`, 'the restore notice to go', 20000).catch(() => {});
  await sleep(1500);
}
/** A mouse click with a modifier (4 = Cmd/Meta, 2 = Ctrl) at a point, off the clock. */
export const modClick = (k, x, y, mod) => k.step(async () => {
  await k.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers: mod });
  await k.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers: mod });
  await k.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers: mod });
}, 300);
