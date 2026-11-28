// Community plugin in use (0.8.23): the Generative Design Engine (third-party; set CK_GDE_ZIP to its zip) is installed off camera through the install box (a headless browser has no file
// dialog), on a part holding a 100 x 20 x 10 bar named Bar. On camera: the Plugins panel lists its commands, "Apply material" is opened, steel S235JR chosen and Add run;
// the page may pause while the plugin runs. The status bar shows Errors 0. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const ZIP = process.env.CK_GDE_ZIP || '';
const ITEM = process.env.GDE_ITEM || 'optimise-plate';
const W = 100, H = 20;
const pts = [[0, 0], [W, 0], [W, H], [0, H]];
const sketch = { type: 'sketch', id: 'F1', name: 'Bar outline', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...pts.slice(1).map(([x, y], i) => ({ id: 'q' + (i + 1), x, y }))],
  entities: [{ id: 'l1', type: 'line', p1: 'O', p2: 'q1' }, { id: 'l2', type: 'line', p1: 'q1', p2: 'q2' }, { id: 'l3', type: 'line', p1: 'q2', p2: 'q3' }, { id: 'l4', type: 'line', p1: 'q3', p2: 'O' }], constraints: [] };
export const doc = () => ({ ...newDoc('Bar', [sketch, { type: 'extrude', id: 'F2', name: 'Bar', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }]), upAxis: 'z' });

export default {
  id: 'gen-design-run',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    if (!ZIP) throw new Error('set CK_GDE_ZIP to the Generative Design Engine zip');
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Bar' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    // off camera: open the panel, allow third-party plugins, choose the zip, install
    await k.clickEl(TID('ribbon-tab-Features'), 'left', 300);
    await k.clickEl(`document.querySelector('.slot[data-slot="plugins"] .slot-btn') || document.querySelector('.slot[data-slot="plugins"]')`, 'left', 500);
    await k.waitUi(`!!${TID('plugin-panel')}`, 'the plugin panel');
    await k.clickEl(TID('plugin-thirdparty'), 'left', 500);
    await k.waitUi(`!!${TID('plugin-file')}`, 'the install box');
    await rec.skip(async () => {
      const d = await page.send('DOM.getDocument');
      const q = await page.send('DOM.querySelector', { nodeId: d.root.nodeId, selector: '[data-testid=plugin-file]' });
      await page.send('DOM.setFileInputFiles', { files: [ZIP], nodeId: q.nodeId });
      await rec.waitFor(`!!${TID('plugin-install')}`, 'the confirm card', 180000);
    });
    await k.clickEl(TID('plugin-install'), 'left', 400);
    await k.waitUi(`!!document.querySelector('[data-testid^="plugin-item-ludalunizz"]')`, 'the installed plugin', 120000);
    await k.settle(800);
    console.error('ITEMS', await text(`[...document.querySelectorAll('[data-testid^="plugin-item-"]')].map((e) => e.dataset.testid).join(' ')`));
    await k.snap('125a-installed');
    if (process.env.STOP === 'a') return { id: 'gen-design-run', dry: true };
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await k.caption('A part with one bar, Bar, and the Generative Design Engine plugin installed', 1);
    await hold(3500);
    await k.caption('Its commands are listed in the Plugins panel; open Optimise plate', 2);
    await k.clickEl(`document.querySelector('[data-testid^="plugin-item-ludalunizz"][data-testid$="${ITEM}"]')`, 'left', 800);
    await k.waitUi(`!!${TID('plugin-apply')}`, 'the form', 120000);
    await k.settle(800);
    console.error('FORM', await text(`${TID('plugin-panel')}.innerText`));
    await k.snap('125b-form');
    await hold(2500);
    const PANEL = TID('plugin-panel');
    const fld = (n) => `${PANEL}.querySelector('label[data-path="${n}"] input')`;
    const setNum = async (n, v) => {
      await k.clickEl(fld(n), 'left', 250);
      await k.step(() => page.eval(`(() => { const i = ${fld(n)}; i.focus(); i.select(); })()`), 150);
      await k.step(() => page.send('Input.insertText', { text: String(v) }), 200);
      await k.step(() => page.key('Tab'), 150);
    };
    await k.caption('Optimise plate: width 120, height 60, thickness 8 mm', 3);
    await setNum('width_mm', 120); await setNum('height_mm', 60); await setNum('thickness_mm', 8);
    await k.caption('20 cells, so the run is short', 4);
    await setNum('cells', 20);
    await k.settle(800);
    await k.hop(1500, 900);
    await k.snap('125c-values');
    console.error('FIELDS', await text(`[...${PANEL}.querySelectorAll('label[data-path]')].map((l) => l.dataset.path + '=' + (l.querySelector('input,select')?.value ?? '')).join(', ')`));
    await hold(3500);
    await k.caption('Add: the plugin runs (the page may pause for a few seconds)', 5);
    await k.clickEl(TID('plugin-apply'), 'left', 700);
    await k.waitUi(`!${TID('plugin-panel')}`, 'the run to end', 420000).catch((e) => console.error('NOCLOSE', e.message));
    await k.settle(3000);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`), 300, false);
    await k.settle(1500);
    await k.hop(1500, 900);
    await noTip();
    const err = await text(`(document.querySelector('.status')?.innerText.match(/Errors\\s*(\\d+)/) || [])[1]`);
    console.error('errors', err, 'rows', await text(`[...document.querySelectorAll('.tree .row-name')].map((e) => e.textContent.trim()).join(' | ')`), 'status', await text(`document.querySelector('.status')?.innerText`));
    await k.snap('125e-done');
    await k.caption(`Done: the optimised plate is in the part, Errors ${err}`, 6);
    rec.mark('poster');
    await hold(6000);
    if (process.env.CLIP_DRY) return { id: 'gen-design-run', dry: true };
    return rec.finish('gen-design-run', ctx.outDir, ctx.posterDir);
  },
};
