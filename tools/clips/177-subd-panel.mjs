// SubD panel from sections: four section sketches across a bonnet become a sheet through the points of each section; the half is mirrored and given a thickness.
// The numbers shown are the kernel's measurements; the captions do not call the surface smooth or exact.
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
  id: 'subd-panel',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await loadDoc(ctx, DOC);
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('Four sections of a bonnet, each one open curve', 1);
    await hold(rec, 2500);
    await k.caption('Select them in the order they run across the panel', 2);
    await k.click(120, 481);
    for (const y of [549, 617, 685]) await modClick(k, 120, y, 4);
    await hold(rec, 1200);
    await k.caption('SubD panel: a sheet through the points taken along each section', 3);
    await k.click(538, 133, 'left', 700);
    await k.click(582, 251, 'left', 400);
    await k.waitUi(`document.querySelectorAll('.tree .row[data-id]').length >= 9 && ${ready}`, 'the panel'); await k.settle(2000);
    await k.glide(1300, 800, 3);
    await hold(rec, 2500);
    await k.caption('Mirror: the cage is one half, its image is made for you', 4);
    await k.clickEl(`document.querySelector('[data-act="mirror"]')`, 'left', 500);
    await k.waitUi(ready, 'the mirror'); await k.settle(2000);
    await hold(rec, 2500);
    await k.caption('A thickness makes a skin', 5);
    await k.clickEl(`[...document.querySelectorAll('[data-testid="editor-card"] input[type=text]')].find((x) => /Thickness/.test(x.getAttribute('aria-label') || ''))`, 'left', 300);
    await k.step(async () => { await page.eval(`(() => { const i = [...document.querySelectorAll('[data-testid="editor-card"] input[type=text]')].find((x) => /Thickness/.test(x.getAttribute('aria-label') || '')); i.focus(); i.select(); return 1; })()`); await page.send('Input.insertText', { text: '2' }); }, 300);
    await k.waitUi(`${ready} && /Thickness measured/.test(document.querySelector('[data-testid=subd-report]')?.textContent || '')`, 'the skin'); await k.settle(2000);
    rec.mark('poster');
    await k.caption('The card shows what was measured, not a promise', 6);
    await hold(rec, 6500);
    if (process.env.CLIP_DRY) return { id: 'subd-panel', dry: true };
    return rec.finish('subd-panel', ctx.outDir, ctx.posterDir);
  },
};
