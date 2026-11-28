// Delete Face with heal on a free-form part (0.8.29): a lofted tapered part (rounded rectangle to circle, 50 mm tall) with its top rim rounded. Face mode: click the fillet band, Delete face with heal:
// the rim becomes crisp again. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const rrect = (id, name, plane, hw, hh, r) => {
  const P = (n, x, y) => ({ id: n, x, y });
  const points = [{ id: 'O', x: 0, y: 0, fixed: true },
    P('p5', -(hw - r), hh), P('p6', -hw, hh - r), P('p7', -(hw - r), hh - r), P('p8', hw, hh - r), P('p9', hw - r, hh), P('p10', hw - r, hh - r),
    P('p11', hw - r, -hh), P('p12', hw, -(hh - r)), P('p13', hw - r, -(hh - r)), P('p14', -(hw - r), -hh), P('p15', -hw, -(hh - r)), P('p16', -(hw - r), -(hh - r))];
  const entities = [
    { id: 'e1', type: 'line', p1: 'p14', p2: 'p11' }, { id: 'e2', type: 'line', p1: 'p12', p2: 'p8' }, { id: 'e3', type: 'line', p1: 'p9', p2: 'p5' }, { id: 'e4', type: 'line', p1: 'p6', p2: 'p15' },
    { id: 'e5', type: 'arc', c: 'p7', p1: 'p5', p2: 'p6' }, { id: 'e6', type: 'arc', c: 'p10', p1: 'p8', p2: 'p9' }, { id: 'e7', type: 'arc', c: 'p13', p1: 'p11', p2: 'p12' }, { id: 'e8', type: 'arc', c: 'p16', p1: 'p15', p2: 'p14' }];
  return { type: 'sketch', id, name, plane, points, entities, constraints: [] };
};
const circ = (id, name, plane, r) => ({ type: 'sketch', id, name, plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }], entities: [{ id: 'e1', type: 'circle', c: 'O', r }], constraints: [] });
const off = (id, z) => ({ type: 'plane', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: z, name: `Plane ${z}`, autoName: true, id });
export const doc = () => ({ ...newDoc('Tapered part', [
  circ('F1', 'Base circle', { kind: 'std', id: 'front' }, 22),
  off('F2', 50), circ('F3', 'Top circle', { kind: 'feature', id: 'F2' }, 14),
  { type: 'loft', op: 'add', sketches: ['F1', 'F3'], id: 'F4' },
]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'heal-freeform',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Tapered part' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`);
    await k.settle(800);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle(800);
    await k.snap('162a-start');
    if (process.env.STOP === 'a') return { id: 'heal-freeform', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A lofted taper: a wide base to a narrow top, 50 mm tall', 1);
    await hold(2200);
    await k.caption('Edge mode: click the top rim, Fillet 2 mm', 2);
    await k.key('e');
    const [ex, ey] = P('RIM', '940,340');
    await k.click(ex, ey, 'left', 700);
    await k.hop(1450, 330);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fillet"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    await hold(1800);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 700);
    await k.settle(1500);
    await k.hop(1450, 330);
    await k.snap('162d-filleted');
    await k.caption('The rim is rounded: a band of fillet faces', 3);
    await hold(2500);
    await k.caption('Face mode: click the fillet band, then Delete face', 4);
    await k.key('q');
    const [bx, by] = P('BAND', '940,350');
    await k.click(bx, by, 'left', 700);
    await k.hop(1450, 330);
    console.error('SEL2', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('162e-band');
    await hold(1500);
    await k.key('f');
    await k.typeOut('Delete face', 120);
    await k.settle(800);
    await k.step(() => page.key('Enter'), 500);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Delete face editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    await k.snap('162g-card');
    await k.caption('Mode: Delete and heal the gap', 5);
    await k.choose(`document.querySelector('${CARD} [data-path="mode"] select')`, '/heal/i', 1200);
    await k.settle(2500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('162h-healed');
    console.error('CARDTXT', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ').slice(0, 300)`));
    rec.mark('poster');
    await k.caption('The rim is crisp again: the neighbouring faces meet', 6);
    await hold(4500);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 700);
    await k.settle(2000);
    await k.hop(1450, 330);
    await k.snap('162i-added');
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'heal-freeform', dry: true };
    return rec.finish('heal-freeform', ctx.outDir, ctx.posterDir);
  },
};
