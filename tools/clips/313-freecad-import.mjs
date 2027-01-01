// A FreeCAD file opens with its history, and a step of it can be edited.
import { newDoc } from '../doc_shots_defs.mjs';
import { begin, openFreecad } from './rel872.mjs';
export default { id: 'freecad-import', viewport: [1600, 1000], async run(rec, ctx) {
  const { k, hold, card, page } = await begin(rec, ctx, newDoc('Untitled', []), 'Untitled');
  await rec.begin(); rec.x = 900; rec.y = 500;
  await k.caption('Open a FreeCAD file (.FCStd)', 1); await hold(1500);
  await openFreecad(k, page, '37_dressup_chain', 'bracket.FCStd');
  await k.caption('Its history comes in: pad, pocket, fillet, chamfer', 2); await hold(3000); await k.snap('1-open'); rec.mark('poster');
  await page.eval(`document.querySelector('.tree .row[data-id="F6"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
  await k.waitUi(`!!document.querySelector('[data-testid=editor-card]')`, 'the editor', 150000); await k.settle(2000);
  console.log('CARD', await card());
  await k.caption('Edit a step as you would your own', 3); await hold(1500);
  const W = `document.querySelector('[data-testid=editor-card] [data-path="radius"] input')`;
  const r = await k.rect(W); await k.click(r.x, r.y, 'left', 300);
  await k.step(() => page.eval(`(() => { const i = ${W}; i.focus(); i.select(); })()`), 250);
  await k.step(() => page.send('Input.insertText', { text: process.env.R ?? '5' }), 400);
  await k.key('Tab'); await k.settle(3000); await hold(2000); await k.snap('2-radius');
  await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 700); await k.settle(2500); await hold(2500); await k.snap('3-done');
  if (process.env.CLIP_DRY) return { id: 'freecad-import', dry: true };
  return rec.finish('freecad-import', ctx.outDir, ctx.posterDir);
} };
