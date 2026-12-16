// Variable fillet with radius points (0.8.46): one 40 x 20 x 20 mm box from the synthetic fixture new-kernel-features.doc.json, with a
// variable-radius fillet along one top edge: start radius 1 mm, end radius 2 mm and one radius point in the Radius points table at At 0.5
// with Radius 4 mm. In the straight-on view of the top face the blend edge is a tent: 1 mm, 4 mm in the middle, 2 mm. The fillet's editor is
// opened from the feature tree: the point's At is changed from 0.5 to 0.3 (the 4 mm bulge moves towards the start), then its Radius from 4 to
// 3 mm (the bulge drops), and the edit is confirmed: Errors 0. Load-tolerant (see clipkit.mjs).
// Fixture: tools/clips/new-kernel-features.doc.json (synthetic, from the kernel session's new-kernel-features.json; features F15-F17 cropped).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET } from './clipkit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const IDS = ['F15', 'F16', 'F17'];
export const doc = () => {
  const d = JSON.parse(readFileSync(resolve(here, 'new-kernel-features.doc.json'), 'utf8'));
  d.features = d.features.filter((f) => IDS.includes(f.id));
  d.name = 'Radius points';
  return d;
};
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const CARD = `[data-testid=editor-card]`;

export default {
  id: 'fillet-radius-points',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Radius points' });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    // frame the box: Fit, then the straight-on view of the top face (key 2), zoomed a little
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(700);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(250);
    await k.key('2');
    await k.settle(600);
    await k.zoom(900, 520, -2);
    await k.settle(500);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const waitPreview = async () => { await k.waitUi(ready, 'the preview to build', 60000).catch(() => {}); await k.settle(700); };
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
    await k.caption('A variable fillet with a radius point: 1 mm, 4 mm in the middle, 2 mm at the end', 1);
    await hold(3400);
    await k.snap('224a-tent');
    await k.caption('Double-click the fillet: the Radius points table gives the point\'s position and radius', 2);
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id="F17"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 800);
    await k.waitUi(`!!document.querySelector('${CARD}') && !!document.querySelector('${CARD} [data-path="points.0.radius"] input')`, 'the Fillet editor with its Radius points table', 60000);
    await k.settle(600);
    await rec.skip(() => rec.paint());
    await hold(1500);
    rec.mark('poster');
    await hold(1400);
    await k.snap('224b-card');
    await k.caption('Move the point along the edge: At 0.5 to 0.3 shifts the 4 mm bulge towards the start', 3);
    await setNum('points.0.at', '0.3');
    await waitPreview();
    await k.snap('224c-at03');
    await hold(3400);
    await k.caption('Lower its radius to 3 mm: the bulge follows the table', 4);
    await setNum('points.0.radius', '3');
    await waitPreview();
    await k.snap('224d-r3');
    await hold(3400);
    await k.caption('Built: the radius point is kept with the fillet, Errors 0', 5);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 500);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 90000);
    await k.settle(800);
    await k.snap('224e-built');
    await hold(3600);
    if (process.env.CLIP_DRY) return { id: 'fillet-radius-points', dry: true };
    return rec.finish('fillet-radius-points', ctx.outDir, ctx.posterDir);
  },
};
