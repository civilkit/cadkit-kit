// Extend surface: the Shape setting (0.8.46): one free-form sheet from the synthetic fixture new-kernel-features.doc.json (a 30 x 30 mm domed
// B-spline patch), extended across its left edge. Seen straight down the sheet's length (key 1: the x-z profile of the sheet), the strip
// beside the sheet's edge has a different outline for each Shape: Same as the surface (continues the sheet's own curvature), Straight (runs
// straight on from the edge, tangent to the sheet) and Mirrored (the end of the sheet mirrored across the edge). The Extend surface
// editor is opened from the feature tree; the Distance is set from 6 to 16 mm so the strip is long enough for the shapes to differ visibly,
// then the Shape select is set to Straight, then Mirrored, then back to Same as the surface, each applied with the tick (Errors 0 each).
// Soft stays out of the clip (not offered for new features).
// Load-tolerant (see clipkit.mjs).
// Fixture: tools/clips/new-kernel-features.doc.json (synthetic, from the kernel session's new-kernel-features.json; features F1-F2 cropped).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET } from './clipkit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const IDS = ['F1', 'F2'];
export const doc = () => {
  const d = JSON.parse(readFileSync(resolve(here, 'new-kernel-features.doc.json'), 'utf8'));
  d.features = d.features.filter((f) => IDS.includes(f.id));
  d.name = 'Extend shapes';
  return d;
};
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const CARD = `[data-testid=editor-card]`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`;

export default {
  id: 'extend-shapes',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Extend shapes' });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    // frame the sheet: Fit, then the view along the sheet (key 1) that shows the profile of the strip
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(700);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(250);
    await k.key('1');
    await k.settle(600);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const openCard = async () => {
      await k.step(() => page.eval(`document.querySelector('.tree .row[data-id="F2"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 800);
      await k.waitUi(`!!document.querySelector('${CARD}') && !!document.querySelector('${CARD} [data-path="shape"] select')`, 'the Extend surface editor', 60000);
      await k.settle(600);
    };
    const confirm = async () => {
      await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 500);
      await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 90000);
      await k.waitUi(ready, 'the rebuild', 60000).catch(() => {});
      await k.settle(800);
    };
    const setShape = async (shape) => {
      await k.step(() => page.eval(setSelect(`document.querySelector('${CARD} [data-path="shape"] select')`, shape)), 300);
      await hold(1100);   // the chosen Shape and its note show before the tick applies it
      await confirm();
    };
    const setNum = async (path, val) => {
      const F = `document.querySelector('${CARD} [data-path="${path}"] input')`;
      const r = await k.rect(F);
      await k.click(r.x, r.y, 'left', 250);
      await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 200);
      await k.step(() => page.send('Input.insertText', { text: String(val) }), 300);
      await k.step(() => page.key('Tab'), 200);
    };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A free-form sheet, extended 6 mm from its left edge', 1);
    await hold(3000);
    await k.snap('225a-sheet');
    await k.caption('Double-click the Extend surface feature: Distance 6 mm, Shape Same as the surface', 2);
    await openCard();
    await k.zoom(800, 525, -4);
    await k.settle(600);
    await k.snap('225b-card');
    await hold(3000);
    await k.caption('Set Distance to 16 mm: a longer strip shows how each Shape carries the sheet on', 3);
    await setNum('distance', '16');
    await k.snap('225c-distance16');
    await hold(1100);
    await confirm();
    await k.snap('225d-same16');
    await hold(3400);
    await k.caption('Straight: the strip runs straight on from the edge, tangent to the sheet', 4);
    await openCard();
    await setShape('linear');
    await k.snap('225e-straight');
    await hold(3400);
    await k.caption('Mirrored: the end of the sheet is mirrored across the edge', 5);
    await openCard();
    await setShape('reflective');
    await k.snap('225f-mirrored');
    await rec.wait(400);
    rec.mark('poster');
    await hold(3400);
    await k.caption('Same as the surface: back to the sheet\'s own shape, smooth in curvature', 6);
    await openCard();
    await setShape('same');
    await k.snap('225g-same-again');
    await hold(3000);
    await k.caption('Built with Same as the surface: Errors 0', 7);
    await hold(3200);
    if (process.env.CLIP_DRY) return { id: 'extend-shapes', dry: true };
    return rec.finish('extend-shapes', ctx.outDir, ctx.posterDir);
  },
};
