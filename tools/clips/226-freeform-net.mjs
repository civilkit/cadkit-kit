// Control net / Freeform net (next release): the domed spline sheet of the synthetic fixture new-kernel-features.doc.json (surfacePatch F1),
// seen in the iso view. Control net (preview) is chosen from the command search; the card asks to pick one face. Clicking the sheet draws its
// Freeform net: the card reads "5 x 5 points, degree 3 x 3" and says this is the net Freeform would make of the face, with the outer ring
// held. Dragging an inner point bends the sheet (the colours are the exact curvature) and Keep as Freeform appears. Keep as Freeform adds a
// Freeform feature to the tree; opening it from the tree draws the face's net in the view and lists the point move under Point moves.
// Dragging another inner point adds a second row to the list, and the tick builds the feature (Errors 0). Load-tolerant (see clipkit.mjs).
// Fixture: tools/clips/new-kernel-features.doc.json (synthetic, from the kernel session's new-kernel-features.json; feature F1 cropped).
// Needs a kernel wasm with freeformNet (kernel main 59d76b17 or later).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, openDoc, PRESET, realButtons } from './clipkit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const doc = () => {
  const d = JSON.parse(readFileSync(resolve(here, 'new-kernel-features.doc.json'), 'utf8'));
  d.features = d.features.filter((f) => f.id === 'F1');
  d.name = 'Freeform net';
  return d;
};
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const VIEW_TAB = `document.querySelector('[data-testid="ribbon-tab-View"]') || [...document.querySelectorAll('[role=tab]')].find((b) => /^View$/.test((b.textContent || '').trim()))`;
const HOME_TAB = `[...document.querySelectorAll('[role=tab]')].find((b) => /^Home$/.test((b.textContent || '').trim()))`;
const CARD = '[data-testid=editor-card]';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  id: 'freeform-net',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    realButtons(page);
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Freeform net' });
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`(${VIEW_TAB})?.click(); 0`);
    await k.settle(500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(700);
    await page.eval(`(${HOME_TAB})?.click(); 0`);
    await k.settle(250);
    await k.key('7');
    await k.settle(600);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await k.hop(60, 900);
    await k.settle(250);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    await rec.begin();
    rec.x = 60; rec.y = 900;
    await k.caption('A domed free-form sheet', 1);
    await hold(1800);
    await k.snap('226a-sheet');
    await k.caption('Search commands (F) for Control net (preview)', 2);
    await k.key('f');
    await k.waitUi(`!!document.querySelector('.pal input')`, 'the command search', 10000);
    await k.step(() => page.send('Input.insertText', { text: 'control net' }), 600);
    await k.snap('226b-palette');
    await hold(700);
    await k.clickEl(`[...document.querySelectorAll('.plist [role=option]')].find((e) => /control net/i.test(e.textContent || ''))`, 'left', 400);
    await k.waitUi(`!!${TID('net-bar')}`, 'the Control net card', 15000);
    await k.settle(400);
    await k.caption('Pick the face: its Freeform net is 5 x 5 points, degree 3 x 3, and the outer ring stays put', 3);
    await hold(1100);
    await k.click(930, 520, 'left', 400);
    await k.waitUi(`!!${TID('net-size')}`, 'the net size and degree', 30000);
    await k.settle(1200);
    await k.snap('226c-net');
    await hold(2600);
    await k.caption('Drag a middle point: the sheet changes shape as it moves', 4);
    await k.drag(900, 579, 945, 550, 10);
    await k.waitUi(ready, 'the moved net', 30000).catch(() => {});
    await k.settle(1400);
    await k.snap('226d-dragged');
    await hold(2400);
    await k.caption('Keep as Freeform: the move is added to the tree as a Freeform feature', 5);
    await k.clickEl(TID('net-keep'), 'left', 500);
    await k.waitUi(`!!document.querySelector('.tree .row[data-id="F2"]')`, 'the Freeform feature', 30000);
    await k.settle(600);
    await k.snap('226e-kept');
    await sleep(2000);
    await k.step(() => page.eval(`document.querySelector('.tree .row[data-id="F2"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 800);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Freeform editor', 30000);
    await k.waitUi(`!!document.querySelector('${CARD} .fedit-edit')`, 'the Point moves list', 30000);
    await k.settle(1400);
    await sleep(900);
    await k.snap('226f-editor');
    await k.caption('Open it: the editor draws the face\'s net and lists the move under Point moves', 6);
    await hold(2800);
    await k.caption('Drag another point: a second row joins the Point moves list', 7);
    await k.drag(1152, 704, 1185, 678, 10);
    await k.waitUi(ready, 'the second move', 30000).catch(() => {});
    await k.settle(1400);
    await k.snap('226g-two-moves');
    await rec.wait(300);
    rec.mark('poster');
    await hold(2600);
    await k.caption('Press the tick: both moves are built into the feature, Errors 0', 8);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 500);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 60000);
    await k.waitUi(ready, 'the rebuild', 60000).catch(() => {});
    await k.settle(900);
    await k.snap('226h-built');
    await hold(2800);
    if (process.env.CLIP_DRY) return { id: 'freeform-net', dry: true };
    return rec.finish('freeform-net', ctx.outDir, ctx.posterDir);
  },
};
