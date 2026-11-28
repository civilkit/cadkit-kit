// Hide a sketch once a feature uses it (0.8.26, a setting, off by default): Settings > Sketching is ticked; a block with a round sketch on its top face gets a pocket made from that sketch
// (select the sketch, Extrude, Cut): the sketch's outline leaves the view as the pocket is made, so the clean pocket shows; the eye in the tree brings the sketch back. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const rect = { type: 'sketch', id: 'F1', name: 'Block outline', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -30, y: -20 }, { id: 'p2', x: 30, y: -20 }, { id: 'p3', x: 30, y: 20 }, { id: 'p4', x: -30, y: 20 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
const circ = { type: 'sketch', id: 'F3', name: 'Pocket outline', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'c1', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'c1', r: 9 }], constraints: [] };
export const doc = () => ({ ...newDoc('Block', [rect, { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 12 }, circ]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;

export default {
  id: 'hide-sketch-on-use',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Block' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle(800);
    await k.snap('139a-start');
    if (process.env.STOP === 'a') return { id: 'hide-sketch-on-use', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A block with a round sketch on its top face: the outline is drawn in the view', 1);
    await hold(2500);
    await k.caption('Settings > Sketching: tick "Hide a sketch in the view once a feature is made from it"', 2);
    await k.clickEl(`document.querySelector('button[aria-label="Workspace settings"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[role=dialog]')`, 'the settings');
    await k.clickEl(`[...document.querySelectorAll('[role=tab], .set-tab, [role=dialog] button')].find((e) => /^Sketching$/.test(e.textContent.trim()))`, 'left', 700);
    await k.settle(600);
    await k.snap('139b-settings');
    await k.clickEl(`[...document.querySelectorAll('.set-row')].find((e) => /once a feature is made/.test(e.textContent)).querySelector('input')`, 'left', 900);
    await k.snap('139c-ticked');
    await hold(1500);
    await page.keyboard?.press?.('Escape');
    await k.key('Escape');
    await k.waitUi(`!document.querySelector('[role=dialog]')`, 'the settings to close').catch(() => {});
    await k.hop(1450, 330);
    await k.caption('Now make a pocket: select the sketch, then Extrude', 3);
    await k.clickEl(`document.querySelector('.tree .row[data-id="F3"]')`, 'left', 800);
    await k.clickEl(`document.querySelector('button[aria-label="Extrude"]')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Extrude editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('CARD', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('139d-card');
    if (process.env.STOP === 'd') return { id: 'hide-sketch-on-use', dry: true };
    await hold(1500);
    await k.caption('Cut, 7 mm deep', 4);
    await k.clickEl(`document.querySelector('${CARD} [data-path="op"] [data-value="cut"]')`, 'left', 700);
    await k.settle(1200);
    const F = `document.querySelector('${CARD} [data-path="depth"] input')`;
    const r = await k.rect(F);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '7' }), 400);
    await k.key('Tab');
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('139e-cut');
    await hold(1500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.key('Escape');
    await k.click(1650, 800, 'left', 500);
    await k.hop(1450, 330);
    await k.snap('139f-done');
    rec.mark('poster');
    await k.caption('The pocket is made and its sketch has left the view: a clean result', 5);
    await hold(4000);
    await k.caption('The eye in the tree brings the sketch back when you want it', 6);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'hide-sketch-on-use', dry: true };
    return rec.finish('hide-sketch-on-use', ctx.outDir, ctx.posterDir);
  },
};
