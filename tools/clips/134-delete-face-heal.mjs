// Delete face with "Delete and heal the gap" (0.8.25): a block with a round pocket (blind cut). In Face mode the pocket's wall and floor are picked, Surfaces > Delete face is pressed and the mode is set to
// "Delete and heal the gap": the faces round the gap close it, the block stays solid and the pocket is gone. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const rect = { type: 'sketch', id: 'F1', name: 'Block outline', plane: { kind: 'std', id: 'top' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -30, y: -20 }, { id: 'p2', x: 30, y: -20 }, { id: 'p3', x: 30, y: 20 }, { id: 'p4', x: -30, y: 20 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
const notch = { type: 'sketch', id: 'F3', name: 'Notch outline', plane: { kind: 'face', id: 'F2.C1' },
  points: [{ id: 'q1', x: 8, y: 0 }, { id: 'q2', x: 34, y: 0 }, { id: 'q3', x: 34, y: 24 }, { id: 'q4', x: 8, y: 24 }],
  entities: [['e1', 'q1', 'q2'], ['e2', 'q2', 'q3'], ['e3', 'q3', 'q4'], ['e4', 'q4', 'q1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
const circ = { type: 'sketch', id: 'F3', name: 'Pocket outline', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'c1', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'c1', r: 9 }], constraints: [] };
export const doc = () => ({ ...newDoc('Block', [rect, { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 12 }, (process.env.NOTCH ? notch : circ), { type: 'extrude', id: 'F4', name: 'Pocket', op: 'cut', sketch: 'F3', end: 'blind', depth: 7 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'delete-face-heal',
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
    await k.zoom(N('ZX', 800), N('ZY', 520), N('ZN', 0));
    await k.settle(800);
    await k.snap('134a-start');
    console.error('STATUS0', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    if (process.env.STOP === 'a') return { id: 'delete-face-heal', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A block with a round pocket: Faces 8', 1);
    await hold(1800);
    await k.caption('The pocket sketch F3 is hidden with its eye icon: its outline would stay drawn on the healed face', 2);
    console.error('F3ROW', await text(`!!document.querySelector('.tree .row[data-id="F3"] .row-hide')`));
    await k.clickEl(`document.querySelector('.tree .row[data-id="F3"] .row-hide')`, 'left', 900);
    await k.hop(1450, 330);
    await hold(1800);
    await k.caption('Face mode: pick the pocket floor, then Shift-click its wall', 3);
    await k.key('q');
    const picks = (process.env.PICKS || '944,552;1016,496').split(';').map((c) => c.split(',').map(Number));
    for (let i = 0; i < picks.length; i++) {
      const [cx, cy] = picks[i];
      if (i === 0) await k.click(cx, cy, 'left', 700);
      else { await k.glide(cx, cy, 3); await k.step(async () => { for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: cx, y: cy, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: 8 }); await k.sleep(250); }, 700); }
    }
    await k.hop(1450, 330);
    console.error('SEL', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('134b-picked');
    await hold(1500);
    await k.caption('Delete face', 4);
    await k.key('f');                                  // the command search
    await k.waitUi(`!!document.querySelector('[role=dialog] input, .cmdk input, input[placeholder*="Search"]')`, 'the command search');
    await k.step(() => page.send('Input.insertText', { text: 'Delete face' }), 900);
    await k.snap('134b2-search');
    await k.step(() => page.key('Enter'), 300);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Delete face editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('CARD', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('134c-card');
    await hold(1500);
    await k.caption('Mode: Delete and heal the gap', 5);
    await k.choose(`document.querySelector('${CARD} [data-path="mode"] select')`, '/heal/i', 1500);
    await k.waitUi(`/Faces 6/.test(document.querySelector('.status')?.textContent || '')`, 'the healed block', 120000).catch(() => {});
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('STATUS1', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('134d-healed');
    await hold(2000);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    await k.click(1650, 800, 'left', 500);   // empty space: the selection outline of the deleted faces goes
    await k.hop(1450, 330);
    await k.settle(800);
    await k.settle(800);
    if (process.env.REB) { await page.eval(`document.querySelector('button[aria-label="Rebuild"]').click(); 0`); await k.settle(2500); }
    if (process.env.PROBE) { await k.key('e'); for (const [x, y] of [[984, 444], [928, 552], [1038, 480]]) { await k.click(x, y, 'left', 400); console.error('EDGE', x, y, await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`)); } }
    await k.snap('134e-done');
    rec.mark('poster');
    await k.caption('The gap is closed by the faces around it: Faces 8 to 6, one solid, Errors 0', 6);
    await hold(4500);
    await k.caption('The pocket sketch is still in the tree, only hidden; heal refuses spline neighbours', 7);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'delete-face-heal', dry: true };
    return rec.finish('delete-face-heal', ctx.outDir, ctx.posterDir);
  },
};
