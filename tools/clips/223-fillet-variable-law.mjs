// Variable fillet: straight or smooth radius (0.8.46): two 40 x 20 x 20 mm boxes from the synthetic fixture new-kernel-features.doc.json, each with a
// variable-radius fillet on one top edge from 1 mm at one end to 6 mm at the other. The left box has Radius runs "Straight between the radii"
// (the blend widens in a straight line); the right box has "Smooth (no change at the ends)" (the radius eases in and out). In the straight-on
// view of the top face the blend edge of each box is the curved boundary: a straight diagonal on the left, an S-curve on the right. The right
// fillet's editor is opened from the feature tree: its Radius runs is switched from Smooth to Straight (the boundary straightens like the left
// box) and back to Smooth, then confirmed: Errors 0. Load-tolerant (see clipkit.mjs).
// Fixture: tools/clips/new-kernel-features.doc.json (synthetic, from the kernel session's new-kernel-features.json; features F9-F14 cropped).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET } from './clipkit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const IDS = ['F9', 'F10', 'F11', 'F12', 'F13', 'F14'];
export const doc = () => {
  const d = JSON.parse(readFileSync(resolve(here, 'new-kernel-features.doc.json'), 'utf8'));
  d.features = d.features.filter((f) => IDS.includes(f.id));
  d.name = 'Variable fillets';
  return d;
};
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const CARD = `[data-testid=editor-card]`;
const setSelect = (expr, value) => `(() => { const s = (${expr}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`;

export default {
  id: 'fillet-variable-law',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Variable fillets' });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    // frame the two boxes: Fit, then the straight-on view of the top faces (key 2), zoomed a little
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(700);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(250);
    await k.key('2');
    await k.settle(600);
    await k.zoom(940, 560, -2);
    await k.settle(500);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const waitPreview = async () => { await k.waitUi(ready, 'the preview to build', 60000).catch(() => {}); await k.settle(700); };
    const openCard = async (id) => {
      await k.step(() => page.eval(`document.querySelector('.tree .row[data-id="${id}"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 800);
      await k.waitUi(`!!document.querySelector('${CARD}') && !!document.querySelector('${CARD} [data-path="radiusLaw"] select')`, 'the Fillet editor', 60000);
      await k.settle(600);
    };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('Two boxes with a variable fillet: 1 mm at one end, growing to 6 mm at the other', 1);
    await hold(3000);
    await k.snap('223a-two');
    await k.caption('Left: Radius runs Straight between the radii — the blend widens in a straight line', 2);
    await hold(3200);
    await k.caption('Right: Smooth (no change at the ends) — the blend eases in and out', 3);
    await hold(3200);
    await k.caption('Open the right fillet: Radius runs is set to Smooth', 4);
    await openCard('F14');
    await rec.skip(() => rec.paint());
    await hold(1500);
    rec.mark('poster');
    await hold(1200);
    await k.snap('223b-card');
    await k.caption('Change Radius runs to Straight: the blend edge straightens like the left box', 5);
    await k.step(() => page.eval(setSelect(`document.querySelector('${CARD} [data-path="radiusLaw"] select')`, 'linear')), 300);
    await waitPreview();
    await k.snap('223c-straight-preview');
    await hold(3400);
    await k.caption('Back to Smooth: the radius eases in and out again', 6);
    await k.step(() => page.eval(setSelect(`document.querySelector('${CARD} [data-path="radiusLaw"] select')`, 'smooth')), 300);
    await waitPreview();
    await k.snap('223d-smooth-preview');
    await hold(3000);
    await k.caption('Built with Smooth: a 1 to 6 mm variable radius, Errors 0', 7);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 500);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 90000);
    await k.settle(800);
    await k.snap('223e-built');
    await hold(3600);
    if (process.env.CLIP_DRY) return { id: 'fillet-variable-law', dry: true };
    return rec.finish('fillet-variable-law', ctx.outDir, ctx.posterDir);
  },
};
