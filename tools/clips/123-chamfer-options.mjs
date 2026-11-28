// Chamfer options ask the kernel (0.8.23): a closed spline outline (extruded 25 mm). Chamfer (Shift+B) is opened on the blob top rim and the type list shown open:
// the kernel allows all three types on this rim (a refused one would be greyed with its reason). Two distances is chosen, 6 and 3 mm typed, and the chamfer built (Errors 0).
// Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const pts = [[-12.9, 66.8], [61.2, 51.2], [71.3, -12.2], [21.4, 0], [-29.3, -24.8], [-71.8, -16.1], [-114.3, 13.5], [-72.7, 24.6], [-68.2, 59.1]];
const sketch = { type: 'sketch', id: 'F1', name: 'Outline', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...pts.map(([x, y], i) => ({ id: 'q' + i, x, y }))],
  entities: [{ id: 'e1', type: 'spline', pts: pts.map((_, i) => 'q' + i), closed: true }], constraints: [] };
export const doc = () => ({ ...newDoc('Blob', [sketch, { type: 'extrude', id: 'F2', name: 'Blob', op: 'add', sketch: 'F1', end: 'blind', depth: 25 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const TYPE = `document.querySelector('${CARD} [data-path="chamferType"] select')`;

export default {
  id: 'chamfer-options',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Blob' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle();
    await k.snap('123a-start');
    if (process.env.STOP === 'a') return { id: 'chamfer-options', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A free-form outline, extruded 25 mm', 1);
    await hold(1500);
    await k.caption('Pick the top rim, open Chamfer (Shift+B)', 2);
    await k.click(832, 666, 'left', 600);
    await k.hop(1400, 900);
    await hold(600);
    await k.key('B', { shift: true });
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Chamfer editor', 150000);
    await k.settle(2500);
    await k.waitUi(`!!${TYPE}`, 'the Chamfer type list', 60000);
    await k.hop(1400, 900);
    await noTip();
    const info = await text(`JSON.stringify({ value: ${TYPE}.value, opts: [...${TYPE}.options].map((o) => o.textContent + (o.disabled ? ' [x]' : '') + (o.title ? ' <' + o.title + '>' : '')), why: document.querySelector('${CARD} [data-path="blendWhy"]')?.innerText })`);
    console.error('CHAMFERINFO', info);
    await k.snap('123b-editor');
    await k.caption('The Chamfer type list: all three types are open for this spline rim', 3);
    // the list is shown open, so its greyed-out entries can be read (a native list does not show in a recording)
    await k.step(() => page.eval(`(() => { const s = ${TYPE}; s.size = s.options.length; return 1; })()`), 300);
    await k.hop(1400, 900);
    await k.snap('123c-list');
    rec.mark('poster');
    await hold(3500);
    await k.step(() => page.eval(`(() => { const s = ${TYPE}; s.removeAttribute('size'); return 1; })()`), 300);
    await k.caption('Choose Two distances', 4);
    await k.choose(TYPE, /^Two distances/, 800);
    await k.hop(1400, 900);
    await k.snap('123d-two');
    const F1 = `document.querySelector('${CARD} label[data-path="distance"] input')`;
    await k.step(() => page.eval(`(() => { const i = ${F1}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '6' }), 150);
    await k.step(() => page.key('Tab'), 250);
    const F2 = `document.querySelector('${CARD} label[data-path="distance2"] input')`;
    await k.step(() => page.eval(`(() => { const i = ${F2}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '3' }), 150);
    await k.step(() => page.key('Tab'), 250);
    await k.settle(2000);
    await k.hop(1400, 900);
    await noTip();
    await k.caption('Distances 6 mm and 3 mm: the preview follows the rim', 5);
    await k.snap('123e-preview');
    await hold(3000);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    const err = await text(`(document.querySelector('.status')?.innerText.match(/Errors\\s*(\\d+)/) || [])[1]`);
    console.error('errors', err);
    await k.caption(`Built: Errors ${err}`, 6);
    await k.snap('123f-built');
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'chamfer-options', dry: true };
    return rec.finish('chamfer-options', ctx.outDir, ctx.posterDir);
  },
};
