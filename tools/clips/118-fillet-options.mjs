// Fillet options ask the kernel (0.8.22): a closed spline outline (extruded 25 mm) and, beside it, a D shape (a spline closed by a line, extruded 20 mm). Fillet is opened on the blob's top rim:
// the panel greys out what the kernel refuses for these edges (Variable radius, Full round, profiles) and a note gives its reason. Then on the D shape the top rim and the two vertical corner
// edges are picked and the new Sharp corners choice is set to Smooth blend, radius 3 mm: the preview and the built part show the smooth corner. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const pts = [[-12.9, 66.8], [61.2, 51.2], [71.3, -12.2], [21.4, 0], [-29.3, -24.8], [-71.8, -16.1], [-114.3, 13.5], [-72.7, 24.6], [-68.2, 59.1]];
const blob = { type: 'sketch', id: 'F1', name: 'Outline', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...pts.map(([x, y], i) => ({ id: 'q' + i, x, y }))],
  entities: [{ id: 'e1', type: 'spline', pts: pts.map((_, i) => 'q' + i), closed: true }], constraints: [] };
const A = 70, B = 45, DX = Number(process.env.DX || 205), DY = Number(process.env.DY || 0);
const dp = [0, 30, 60, 90, 120, 150, 180].map((d) => [+(DX + A * Math.cos(d * Math.PI / 180)).toFixed(3), +(DY - B * Math.sin(d * Math.PI / 180)).toFixed(3)]);
const dshape = { type: 'sketch', id: 'F3', name: 'D outline', plane: { kind: 'std', id: 'front' }, points: [{ id: 'P0', x: 0, y: 0, fixed: true }, ...dp.map(([x, y], i) => ({ id: 'd' + i, x, y }))],
  entities: [{ id: 'g1', type: 'spline', pts: dp.map((_, i) => 'd' + i) }, { id: 'g2', type: 'line', p1: 'd6', p2: 'd0' }], constraints: [] };
export const doc = () => ({ ...newDoc('Blob and D shape', [blob, { type: 'extrude', id: 'F2', name: 'Blob', op: 'add', sketch: 'F1', end: 'blind', depth: 25 }, dshape, { type: 'extrude', id: 'F4', name: 'D shape', op: 'add', sketch: 'F3', end: 'blind', depth: 20 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const DEF = { DSTR: [910, 604], DVL: [808, 690], DVR: [1011, 546] };
const P = (n, d) => [Number(process.env[n + '_X'] || d[0]), Number(process.env[n + '_Y'] || d[1])];

export default {
  id: 'fillet-options',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Blob and D shape' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await k.snap('118a-start');
    if (process.env.STOP === 'a') return { id: 'fillet-options', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('Two parts: a free-form blob and a D shape', 1);
    await hold(2500);
    await k.caption('Pick the blob top rim, open Fillet', 2);
    await k.key('e');
    const b = P('BLOB', [976, 497]);
    await k.click(b[0], b[1], 'left', 600);
    await k.hop(1400, 900);
    await k.snap('118b-picked');
    await hold(1500);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle(2500);
    await k.waitUi(`!!document.querySelector('${CARD} [data-path="filletType"] input')`, 'the Variable radius box', 60000);
    await k.hop(1400, 900);
    await noTip();
    const info = await page.eval(`JSON.stringify({ variable: document.querySelector('${CARD} [data-path="filletType"] input')?.disabled, full: document.querySelector('${CARD} [data-path="fullRound"] input')?.disabled, why: document.querySelector('${CARD} [data-path="blendWhy"]')?.innerText, opts: [...document.querySelectorAll('${CARD} [data-path="profile"] option')].map((o) => o.textContent + (o.disabled ? ' [x]' : '')) })`);
    console.error('BLENDINFO', info);
    await k.snap('118c-greyed');
    await k.caption('The panel greys out what the kernel refuses for this rim', 3);
    rec.mark('poster');
    await hold(5000);
    await k.caption('A note gives the kernel\'s reason', 4);
    await hold(4000);
    await k.caption('The D shape: pick its curved rim, then open Fillet', 5);
    await k.clickEl(`document.querySelector('${CARD} .fedit-cancel')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 60000);
    await k.settle();
    await k.key('Escape');
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`), 400, false);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    if (Number(process.env.ZN || 0)) await k.zoom(Number(process.env.ZX), Number(process.env.ZY), Number(process.env.ZN));
    await k.settle();
    await k.snap('118d-after-cancel');
    console.error('ROWS', await page.eval(`document.querySelectorAll('.tree .row[data-id]').length`));
    if (process.env.STOP === 'd') return { id: 'fillet-options', dry: true };
    const d1 = P('DRIM', [720, 554]);
    await k.click(d1[0], d1[1], 'left', 600);
    await k.hop(1400, 900);
    await k.snap('118e-picked');
    await hold(1500);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle();
    await k.caption('Add the straight rim and both vertical corner edges', 6);
    for (const n of ['DSTR', 'DVL', 'DVR']) { const q = P(n, DEF[n]); await k.click(q[0], q[1], 'left', 500); }
    await k.hop(1400, 900);
    await k.snap('118f-four');
    await hold(2000);
    const F = `document.querySelector('${CARD} label[data-path="radius"] input')`;
    const r = await k.rect(F);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '3' }), 400);
    await k.step(() => page.key('Tab'), 250);
    await k.settle(1500);
    await k.caption('Sharp corners: Smooth blend (the default is Crease, mitre)', 7);
    await k.step(() => page.eval(`(() => { const s = document.querySelector('${CARD} label[data-path="cornerStyle"] select'); s.value = 'smooth'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`), 400);
    await k.settle(2500);
    await k.hop(1400, 900);
    await noTip();
    await k.snap('118g-smooth');
    console.error('CORNER', await page.eval(`document.querySelector('${CARD} label[data-path="cornerStyle"] select')?.value + ' | ' + document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    await hold(3500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await k.caption('Built: Errors 0', 8);
    await k.snap('118h-built');
    await hold(4000);
    if (process.env.CLIP_DRY) return { id: 'fillet-options', dry: true };
    return rec.finish('fillet-options', ctx.outDir, ctx.posterDir);
  },
};
