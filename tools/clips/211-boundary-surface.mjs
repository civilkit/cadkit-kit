// Boundary surface (0.8.44): a gap between two blocks is closed with one four-sided surface through four curves, then two sides are made tangent to the blocks and the form reads back the measured angle.
// Needs a kernel with the boundarySurface feature. Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const front = { kind: 'std', id: 'front' };
const rect = (id, name, x0, x1) => ({ type: 'sketch', id, name, plane: front, points: [{ id: 'a', x: x0, y: 0 }, { id: 'b', x: x1, y: 0 }, { id: 'c', x: x1, y: 20 }, { id: 'd', x: x0, y: 20 }],
  entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([i, p, q]) => ({ id: i, type: 'line', p1: p, p2: q })), constraints: [] });
export const doc = () => ({ ...newDoc('Gap', [
  rect('F1', 'Left outline', 0, 20), { type: 'extrude', id: 'F2', name: 'Left block', op: 'new', sketch: 'F1', end: 'blind', depth: 10 },
  rect('F3', 'Right outline', 30, 50), { type: 'extrude', id: 'F4', name: 'Right block', op: 'new', sketch: 'F3', end: 'blind', depth: 10 },
  { type: 'plane', id: 'P1', name: 'Gap plane', mode: 'offset', base: front, offset: 10 },
  { ...rect('F5', 'Gap outline', 20, 30), plane: { kind: 'feature', id: 'P1' } }]), upAxis: 'z' });

export default {
  id: 'boundary-surface',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Gap' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    const CARD = `[data-testid=editor-card]`;
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const set = (sel, v) => k.step(() => page.eval(`(() => { const e = document.querySelector('${sel}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()`), 900);
    await k.settle();
    await k.snap('211a-open');
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('Two blocks with a gap between them', 1);
    await hold(3500);
    await k.caption('Select the outline of the gap, then Surfaces > Boundary', 2);
    await k.clickEl(k.row(/gap outline/i), 'left', 600);
    await k.clickEl(`[...document.querySelectorAll('[role=tab], .ribbon-tab, button')].find((b) => b.textContent.trim() === 'Surfaces' && b.getBoundingClientRect().width > 0)`, 'left', 600);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => /^Boundary$/.test(b.textContent.trim()) && b.getBoundingClientRect().width > 0)`, 'left', 700);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Boundary surface editor', 120000);
    await k.settle(1800);
    await k.snap('211b-editor');
    rec.mark('poster');
    await k.caption('One surface through the four curves: the gap is closed', 3);
    await hold(5000);
    await k.caption('Make two sides tangent to the blocks: name each block\'s top face', 4);
    await set('[data-path="continuity.0"]', 'G1');
    await k.clickEl(`document.querySelector('[data-path="neighbours.0"]')`, 'left', 300);
    await k.step(() => page.send('Input.insertText', { text: 'F2.C1' }), 500);
    await k.step(() => page.key('Tab'), 400);
    await set('[data-path="continuity.2"]', 'G1');
    await k.clickEl(`document.querySelector('[data-path="neighbours.2"]')`, 'left', 300);
    await k.step(() => page.send('Input.insertText', { text: 'F4.C1' }), 500);
    await k.step(() => page.key('Tab'), 400);
    await k.settle(2500);
    await k.snap('211c-tangent');
    await k.caption('The form reads back what was measured: 0° to each neighbour', 5);
    await hold(6000);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 60000);
    await k.settle();
    await k.snap('211d-built');
    await k.caption('Built: Errors 0', 6);
    await hold(4000);
    if (process.env.CLIP_DRY) return { id: 'boundary-surface', dry: true };
    return rec.finish('boundary-surface', ctx.outDir, ctx.posterDir);
  },
};
