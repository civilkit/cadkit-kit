// SubD wheel guard: sections of a fender (one end dished, the other end crowned) become a sheet, mirrored and given a thickness; a few cage points are pushed; a wheel arch is cut out of the lower edge.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { loadDoc, modClick } from './docload.mjs';

// half sections: each sketch is on a plane offset from the Right plane; sketch x is the bulge, sketch y runs from the centre line (0) up; the panel is mirrored about Y = 0
const xs = [0, 30, 60, 90];
const amp = [-5, -1.5, 3, 6.5]; // the first section is dished, the last one is crowned
const features = [];
xs.forEach((x, i) => {
  features.push({ type: 'plane', id: `F${i * 2 + 1}`, mode: 'offset', base: { kind: 'std', id: 'right' }, offset: x });
  features.push({ type: 'sketch', id: `F${i * 2 + 2}`, name: `Section ${i + 1}`, plane: { kind: 'feature', id: `F${i * 2 + 1}` }, points: [0, 1, 2, 3, 4].map((j) => ({ id: `p${j + 1}`, x: 12 + amp[i] * Math.sin((j / 4) * Math.PI) - x * 0.04, y: j * 8 })), entities: [0, 1, 2, 3].map((j) => ({ id: `e${j + 1}`, type: 'line', p1: `p${j + 1}`, p2: `p${j + 2}` })), constraints: [] });
});
// the wheel arch: a circle on the Front plane at the lower edge of the panel
features.push({ type: 'sketch', id: 'F9', name: 'Wheel arch', plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x: 55, y: -32 }], entities: [{ type: 'circle', id: 'k', c: 'c', r: 16 }], constraints: [] });
const DOC = { format: 'ck-part', version: 1, name: 'Wheel guard', features };
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
const rows = `document.querySelectorAll('.tree .row[data-id]').length`;
const thick = `[...document.querySelectorAll('[data-testid="editor-card"] input[type=text]')].find((x) => /Thickness/.test(x.getAttribute('aria-label') || ''))`;

export default {
  id: 'subd-wheel-guard',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await loadDoc(ctx, DOC);
    const k = kit(rec, ctx);
    const n0 = await page.eval(rows);
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('First release of SubD integration: a concept panel from four sections of a fender', 1);
    await hold(rec, 3000);
    await k.caption('Select them in the order they run along the panel', 2);
    await k.click(120, 481);
    for (const y of [549, 617, 685]) await modClick(k, 120, y, 4);
    await hold(rec, 1200);
    await k.caption('SubD panel: a sheet through the points taken along each section', 3);
    await k.click(538, 133, 'left', 700);
    await k.click(582, 251, 'left', 400);
    await k.waitUi(`${rows} > ${n0} && ${ready}`, 'the panel'); await k.settle(2000);
    await hold(rec, 2500);
    await k.caption('Mirror: the cage is one half, its image is made for you', 4);
    await k.clickEl(`document.querySelector('[data-act="mirror"]')`, 'left', 500);
    await k.waitUi(ready, 'the mirror'); await k.settle(2000);
    await hold(rec, 2000);
    await k.caption('A thickness makes a skin; the card shows what was measured', 5);
    await k.clickEl(`${thick}`, 'left', 300);
    await k.step(async () => { await page.eval(`(() => { const i = ${thick}; i.focus(); i.select(); return 1; })()`); await page.send('Input.insertText', { text: '2' }); }, 300);
    await k.waitUi(`${ready} && /Thickness measured/.test(document.querySelector('[data-testid=subd-report]')?.textContent || '')`, 'the skin'); await k.settle(2000);
    await hold(rec, 3500);
    await k.click(1370, 224, 'left', 900);
    await k.settle(1500);
    await k.caption('Matched to the sections at their points, a measured approximation in between', 6);
    await hold(rec, 4500);
    await k.caption('Push and stretch the cage: the panel follows', 7);
    await k.drag(1162, 531, 1196, 497, 8);
    await k.waitUi(ready, 'the push'); await k.settle(2000);
    await k.snap('push1');
    await k.drag(1167, 500, 1190, 470, 8);
    await k.waitUi(ready, 'the stretch'); await k.settle(2000);
    await k.snap('push2');
    await hold(rec, 1500);
    await k.click(326, 926, 'left', 700);
    await k.waitUi(ready, 'done'); await k.settle(1500);
    await k.caption('A circle where the wheel goes, sketched on the Front plane', 8);
    await hold(rec, 2200);
    await k.click(120, 718, 'left', 700);
    await k.click(166, 97, 'left', 900);
    await k.waitUi(`!!document.querySelector('[data-testid="editor-card"]')`, 'the extrude card');
    await k.caption('Extrude it through the panel, both ways, as a cut: a wheel arch', 9);
    await k.choose(`document.querySelectorAll('[data-testid="editor-card"] select')[0]`, /Through all, both ways/, 900);
    await k.clickEl(`[...document.querySelectorAll('[data-testid="editor-card"] button')].find((b) => b.textContent.trim() === 'Cut')`, 'left', 900);
    await k.waitUi(ready, 'the cut'); await k.settle(2500);
    await hold(rec, 2500);
    await k.click(525, 187, 'left', 900);
    await k.waitUi(ready, 'the cut done'); await k.settle(2500);
    await k.click(1000, 600, 'left', 600);
    await k.settle(1500);
    rec.mark('poster');
    await k.caption('The arch is bitten out of the panel edge: the model rebuilt with no errors', 10);
    await hold(rec, 6500);
    if (process.env.CLIP_DRY) return { id: 'subd-wheel-guard', dry: true };
    return rec.finish('subd-wheel-guard', ctx.outDir, ctx.posterDir);
  },
};
