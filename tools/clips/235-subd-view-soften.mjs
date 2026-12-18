// Edit SubD view and Soften tight bends (0.8.48): on a SubD panel made from four sections (as in clip 177), the View switch shows Both, Cage or Skin;
// then a thickness and Soften tight bends & thicken relax tight folds so the sheet offsets. Positions are for 1600 x 1000, as in 177.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { loadDoc, modClick } from './docload.mjs';

// half sections: each sketch is on a plane offset from the Right plane; u (sketch x) is the height, v (sketch y) runs from the centre line (0) outwards
const xs = [0, 30, 60, 90];
const features = [];
xs.forEach((x, i) => {
  features.push({ type: 'plane', id: `F${i * 2 + 1}`, mode: 'offset', base: { kind: 'std', id: 'right' }, offset: x });
  features.push({ type: 'sketch', id: `F${i * 2 + 2}`, name: `Section ${i + 1}`, plane: { kind: 'feature', id: `F${i * 2 + 1}` }, points: [0, 1, 2, 3, 4].map((j) => ({ id: `p${j + 1}`, x: 12 + 5 * Math.sin((j / 4) * Math.PI) - x * 0.04, y: j * 8 })), entities: [0, 1, 2, 3].map((j) => ({ id: `e${j + 1}`, type: 'line', p1: `p${j + 1}`, p2: `p${j + 2}` })), constraints: [] });
});
const DOC = { format: 'ck-part', version: 1, name: 'Bonnet', features };
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;

export default {
  id: 'subd-view-soften',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await loadDoc(ctx, DOC);
    const k = kit(rec, ctx);
    const disp = (d) => `document.querySelector('[data-testid="subd-panel"] [data-display="${d}"]')`;
    // make the panel off camera: select the sections and run SubD panel, (as in clip 177)
    await k.click(120, 481);
    for (const y of [549, 617, 685]) await modClick(k, 120, y, 4);
    await k.click(538, 133, 'left', 300);
    await k.click(582, 251, 'left', 300);
    await k.waitUi(`document.querySelectorAll('.tree .row[data-id]').length >= 9 && ${ready}`, 'the panel'); await k.settle(2000);
    await k.snap('235a-panel');
    if (process.env.CLIP_PROBE) return { id: 'subd-view-soften', probe: true };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('Edit SubD has a View switch: Both, Cage or Skin', 1);
    await hold(rec, 2200);
    await k.clickEl(disp('cage'), 'left', 500);
    await k.settle(800);
    await k.snap('235b-cage');
    await k.caption('Cage: only the control points and edges you shape', 2);
    await hold(rec, 2600);
    await k.clickEl(disp('skin'), 'left', 500);
    await k.settle(800);
    await k.snap('235c-skin');
    await k.caption('Skin: only the smooth surface, to judge its shape', 3);
    await hold(rec, 2600);
    await k.clickEl(disp('both'), 'left', 500);
    await k.settle(800);
    await k.caption('Both: the cage drawn over the skin', 4);
    await hold(rec, 2200);
    await k.caption('Soften tight bends: relaxes sharp folds so the sheet can take a thickness', 5);
    const th = `[...document.querySelectorAll('[data-testid="subd-panel"] input[type=text], [data-testid="editor-card"] input[type=text]')].find((x) => /Thickness/.test(x.getAttribute('aria-label') || ''))`;
    await k.clickEl(th, 'left', 300);
    await k.step(async () => { await page.eval(`(() => { const i = ${th}; i.focus(); i.select(); return 1; })()`); await page.send('Input.insertText', { text: '3' }); }, 600);
    await k.clickEl(`document.querySelector('[data-act="relax-thickness"]')`, 'left', 600);
    await k.waitUi(`${ready} && /Thickness measured/.test(document.querySelector('[data-testid=subd-report]')?.textContent || '')`, 'the skin'); await k.settle(2000);
    await k.snap('235d-soft');
    rec.mark('poster');
    await k.caption('One undo step; the card shows what was measured', 6);
    await hold(rec, 5000);
    if (process.env.CLIP_DRY) return { id: 'subd-view-soften', dry: true };
    return rec.finish('subd-view-soften', ctx.outDir, ctx.posterDir);
  },
};
