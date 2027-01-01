// A FreeCAD spreadsheet comes in as variables: change one and the part follows.
import { newDoc } from '../doc_shots_defs.mjs';
import { begin, openFreecad } from './rel872.mjs';
export default { id: 'freecad-variables', viewport: [1600, 1000], async run(rec, ctx) {
  const { k, hold, page } = await begin(rec, ctx, newDoc('Untitled', []), 'Untitled');
  await openFreecad(k, page, '80_spreadsheet_params', 'plate.FCStd');
  await k.zoom(900, 520, 10); await k.settle(2000);
  await rec.begin(); rec.x = 900; rec.y = 500;
  await k.caption('A FreeCAD part driven by its spreadsheet', 1); await hold(2500);
  await k.clickEl(`[...document.querySelectorAll('button, [role=tab]')].find((b) => /variables/i.test(b.getAttribute('aria-label') || b.title || ''))`, 'left', 700); await k.settle(2000);
  await k.snap('1-vars');
  console.log('VARS', await page.eval(`[...document.querySelectorAll('input')].filter((i) => i.getBoundingClientRect().width > 0 && i.getBoundingClientRect().x < 420).map((i) => (i.getAttribute('aria-label') || i.name || i.type) + '=' + i.value).join(' | ')`));
  await k.caption('Its named values come in as variables', 2); await hold(3000); rec.mark('poster');
  if (process.env.CLIP_LOOK) return { id: 'freecad-variables', dry: true };
  const set = async (n, v) => {
    const W = `[...document.querySelectorAll('input[aria-label="Expression"]')][${n}]`;
    const r = await k.rect(W); await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${W}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: v }), 500);
    await k.key('Tab'); await k.settle(4000);
  };
  await k.caption('Change one and the part follows: width 20 to 34', 3); await set(0, '34'); await hold(2500); await k.snap('2-width');
  await k.caption('Hole diameter 6 to 14', 4); await set(5, '14'); await hold(3000); await k.snap('3-hole');
  if (process.env.CLIP_DRY) return { id: 'freecad-variables', dry: true };
  return rec.finish('freecad-variables', ctx.outDir, ctx.posterDir);
} };
