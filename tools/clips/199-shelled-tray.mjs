// A tray from a box (0.8.40): a 100 x 60 x 20 mm box with its four upright corners rounded 8 mm. The top face is picked and Shell makes 2 mm walls with the
// top open; one edge round the inside of the floor is picked (the tangent chain takes the whole loop) and rounded 5 mm: the inner rounds build cleanly, with
// nothing sticking out past the rounded corners. Then the outer rim edge is picked and chamfered with Two distances, and "Swap the two sides" flips which
// face takes the longer side (before, the ring of rim edges listed its faces in a mixed order and the chamfer refused). Load-tolerant (see clipkit.mjs).
// Screen points of the picks are for the 1440 x 900 viewport and the Home view after Fit; set TOP, FLOOR, RIM to try others (probe with STOP=a..e and CLIP_SNAPS).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const corner = (a, b, x, y) => ({ faces: ['F2.S.' + a, 'F2.S.' + b], at: [x, y, 10] });
export const doc = () => ({ ...newDoc('Tray', [
  rectSketch('F1', 'Outline', 'front', 100, 60, { cx: -50, cy: -30 }),
  { type: 'extrude', id: 'F2', name: 'Box', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
  { type: 'fillet', id: 'F3', name: 'Corners', radius: 8, edges: [corner('e1', 'e2', 50, -30), corner('e2', 'e3', 50, 30), corner('e3', 'e4', -50, 30), corner('e4', 'e1', -50, -30)] },
]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'shelled-tray',
  viewport: [1440, 900],
  width: 1440,
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Tray' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast,.tip{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const status = () => text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`);
    const typeInto = async (EXPR, t) => {
      const r = await k.rect(EXPR);
      await k.click(r.x, r.y, 'left', 250);
      await k.step(() => page.eval(`(() => { const i = ${EXPR}; i.focus(); i.select(); })()`), 200);
      await k.typeOut(t, 120);
      await k.key('Tab');
      await k.settle(1200);
      await noTip();
    };
    const FIELD = (p) => `document.querySelector('${CARD} [data-path="${p}"] input')`;
    const confirm = async () => {
      await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 500);
      await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 150000);
      await k.settle();
    };
    const away = () => k.hop(N('AX', 1300), N('AY', 160));
    await k.zoom(N('ZX', 720), N('ZY', 450), N('ZN', 0));
    await k.settle(800);
    await k.snap('t0-start');
    console.error('S0', await status());
    if (process.env.STOP === 'a') return { id: 'shelled-tray', dry: true };
    if (!process.env.STOP) await rec.begin();
    rec.x = 1300; rec.y = 160;

    // 1. the box
    await k.caption('A box 100 x 60 x 20 mm, its corners rounded 8 mm', 1);
    await hold(2000);
    // 2. shell, the top face open
    await k.caption('Pick the top face, then Shell: 2 mm walls, the top left open', 2);
    await k.key('q');
    const [tx, ty] = P('TOP', '833,452');
    await k.click(tx, ty, 'left', 600);
    console.error('S-top', await status());
    await k.snap('t1-top');
    await k.clickEl(`document.querySelector('button[aria-label="Shell"]')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Shell editor', 150000);
    await k.settle();
    await typeInto(FIELD('thickness'), '2');
    await away();
    await k.snap('t2-shell');
    await hold(1200);
    await confirm();
    await away();
    await k.snap('t3-shelled');
    if (process.env.STOP === 'b') return { id: 'shelled-tray', dry: true };
    await hold(1000);

    // 3. inner rounds
    await k.caption('Pick one edge round the floor inside: the chain takes the whole loop', 3);
    await k.key('e');
    const [fx, fy] = P('FLOOR', '751,435');
    await k.click(fx, fy, 'left', 600);
    console.error('S-floor', await status());
    await k.snap('t4-floor');
    await k.clickEl(`document.querySelector('button[aria-label="Fillet"]')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Fillet editor', 150000);
    await k.settle();
    console.error('PATHS-F', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path).join(' ')`));
    await k.caption('Fillet 5 mm inside: clean rounds, nothing sticks out at the corners', 4);
    await typeInto(FIELD('radius'), '5');
    await away();
    await k.snap('t5-fillet');
    await hold(1500);
    await confirm();
    await away();
    await k.snap('t6-rounded');
    if (process.env.STOP === 'c') return { id: 'shelled-tray', dry: true };
    await hold(1200);

    // 4. chamfer on the rim with two distances
    await k.caption('Pick the outer edge of the rim, then Chamfer', 5);
    const [rx, ry] = P('RIM', '979,494');
    await k.click(rx, ry, 'left', 600);
    console.error('S-rim', await status());
    await k.snap('t7-rim');
    const SLOT = `[...document.querySelectorAll('.slot[data-slot="edge-round"]')].find((e) => e.getBoundingClientRect().width > 0)`;
    await k.clickEl(`(${SLOT}).querySelector('.slot-more')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('.slot-flyout [data-testid="cmd-add-chamfer"]')`, 'the round flyout');
    await k.clickEl(`document.querySelector('.slot-flyout [data-testid="cmd-add-chamfer"]')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Chamfer editor', 150000);
    await k.settle();
    console.error('PATHS-C', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path).join(' ')`));
    if (process.env.STOP === 'd') return { id: 'shelled-tray', dry: true };
    // closer to a corner of the rim, so the two sides of the chamfer can be told apart
    await k.zoom(N('CX', 1121), N('CY', 363), N('CN', -12));
    await k.settle(600);
    await k.snap('t7b-zoom');
    if (process.env.STOP === 'e') return { id: 'shelled-tray', dry: true };
    await k.caption('Chamfer type: Two distances, 1.5 mm and 0.5 mm', 6);
    await k.choose(`document.querySelector('${CARD} [data-path="chamferType"] select')`, /Two distances/);
    await typeInto(FIELD('distance'), '1.5');
    await typeInto(FIELD('distance2'), '0.5');
    await away();
    await k.snap('t8-two');
    await hold(1500);
    await k.caption('Swap the two sides: the long side moves to the other face', 7);
    await k.clickEl(`document.querySelector('${CARD} [data-path="flip"] input')`, 'left', 400);
    await k.settle(1200);
    await away();
    await k.snap('t9-swap');
    await hold(1800);
    await confirm();
    await away();
    await k.key('Escape');
    await hold(1200);
    await k.zoom(N('CX', 1121), N('CY', 363), -N('CN', -12));
    await k.settle(600);
    await k.snap('t10-done');
    rec.mark('poster');
    await k.caption('The tray: shell, inner rounds and rim chamfer, no errors', 8);
    await hold(3000);
    if (process.env.CLIP_DRY || process.env.STOP) return { id: 'shelled-tray', dry: true };
    return rec.finish('shelled-tray', ctx.outDir, ctx.posterDir);
  },
};
