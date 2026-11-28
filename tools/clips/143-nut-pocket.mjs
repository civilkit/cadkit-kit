// Nut pocket (0.8.27): "Fasten this hole" on a plate with a through hole, "Cut a pocket for the nut (printed parts)" ticked: the wizard says the pocket size, Add fasteners sinks
// the nut into a hexagonal pocket on the far side, then the view is turned to show it. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

/** A 40 x 40 x 12 plate with one M5 through hole in the middle. */
export const doc = () => {
  const plate = rectSketch('F1', 'Plate outline', 'front', 40, 40, { cx: -20, cy: -20 });
  const holes = { type: 'sketch', id: 'F3', name: 'Hole centre', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'h1', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'point', p: 'h1' }], constraints: [] };
  return newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 12 }, holes,
    { type: 'hole', id: 'F4', name: 'Bolt hole', sketch: 'F3', kind: 'simple', standard: 'iso', size: 'M5', fit: 'normal', end: 'through' }]);
};
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'nut-pocket',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.zoom(N('ZX', 800), N('ZY', 520), N('ZN', 0));
    await k.settle(800);
    await k.snap('143a-start');
    if (process.env.STOP === 'a') return { id: 'nut-pocket', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate with a plain M5 hole, to be 3D printed', 1);
    await rec.wait(2200);
    const [hx, hy] = P('HOLE', '800,500');
    await k.caption('Right-click the hole wall: Add fastener to hole', 2);
    await k.rightClick(hx, hy, 1400);
    await k.snap('143b-menu');
    await k.clickEl(k.menuItem('/^Add fastener to hole$/'), 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="fasten-wizard"] select')`, 'the dialog');
    await rec.wait(1800);
    await k.snap('143c-dialog');
    await k.caption('Add a hex nut on the far side', 3);
    await k.choose(`[...document.querySelectorAll('[data-testid="fasten-wizard"] select')].find((s) => [...s.options].some((o) => /Hex nut/.test(o.textContent)))`, '/^Hex nut/', 1500);
    await k.snap('143d-nut');
    await k.caption('Tick: cut a pocket for the nut (printed parts)', 4);
    await k.clickEl(`document.querySelector('[data-testid="fasten-wizard"] [data-path="pocket"] input')`, 'left', 600);
    await k.settle(800);
    await k.snap('143e-ticked');
    console.error('WHY', await text(`document.querySelector('[data-testid="fasten-pocket-why"]')?.textContent`));
    await k.caption('The hex pocket is a little wider than the nut, and deep enough to hold it', 5);
    rec.mark('poster');
    await rec.wait(4500);
    await k.clickEl(`document.querySelector('[data-testid="fasten-apply"]')`, 'left', 300);
    await k.waitUi(`!document.querySelector('[data-testid="fasten-wizard"]') && /Fastener|Nut pocket/i.test(document.querySelector('.tree')?.textContent || '')`, 'the fasteners to be added');
    await k.step(() => page.mouse('mouseMoved', 1450, 330), 100, false);
    await k.settle(1200);
    await k.snap('143f-added');
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Clear')`, 'left', 400);
    await k.hop(1450, 330);
    await k.caption('Added: the bolt and the nut are in', 6);
    await rec.wait(2500);
    const [ox, oy] = P('ORBIT', '700,700');
    await k.caption('Turn the view: the nut sits sunk in a hex pocket on the far face', 7);
    await k.drag(ox, oy, ox + N('ODX', 300), oy + N('ODY', 0), 10);
    await k.hop(1450, 330);
    await k.snap('143g-far');
    await k.drag(ox + N('ODX', 300), oy, ox + N('ODX', 300) + N('ODX2', 300), oy + N('ODY2', 0), 10);
    await k.hop(1450, 330);
    await k.snap('143h-far2');
    await k.zoom(N('PX', 950), N('PY', 560), N('ZZ', -9));
    await k.hop(1450, 330);
    await k.snap('143i-zoom');
    await rec.wait(3500);
    if (process.env.CLIP_DRY) return { id: 'nut-pocket', dry: true };
    return rec.finish('nut-pocket', ctx.outDir, ctx.posterDir);
  },
};
