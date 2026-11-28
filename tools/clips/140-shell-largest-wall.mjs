// Shell, one own wall too thick (0.8.26): a 60 x 40 x 30 mm box, Shell with 2 mm walls and one face given its own wall; typing 40 mm is refused, the alert flyout says what size works and 'Use the largest size' puts it in the row.
// (derived from 135) : an open box (60 x 40 x 30 mm, top face left open). The Shell panel has the wall thickness (2 mm); a side face is selected in the view and
// "Add the selected faces" gives it its own wall (6 mm). Built: the two thicknesses show in the walls round the open top. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Box', [rectSketch('F1', 'Box outline', 'top', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Box', op: 'add', sketch: 'F1', end: 'blind', depth: 30 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'shell-largest-wall',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Box' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.zoom(N('ZX', 800), N('ZY', 520), N('ZN', 0));
    await k.settle(800);
    await k.snap('135a-start');
    if (process.env.STOP === 'a') return { id: 'shell-largest-wall', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A solid box, 60 x 40 x 30 mm: a housing to hollow out', 1);
    await hold(1200);
    await k.caption('Face mode: click the top face, then open Shell: it stays open', 2);
    await k.key('q');
    const [tx, ty] = P('TOP', '900,420');
    await k.click(tx, ty, 'left', 700);
    await k.hop(1450, 330);
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Shell"]').click(); 0`), 400, false);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Shell editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('PATHS', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path).join(' ')`));
    await k.snap('135c-card');
    await hold(1000);
    await k.caption('Wall thickness 2 mm for every face', 3);
    {
      const W = `document.querySelector('${CARD} [data-path="thickness"] input')`;
      const r0 = await k.rect(W);
      await k.click(r0.x, r0.y, 'left', 300);
      await k.step(() => page.eval(`(() => { const i = ${W}; i.focus(); i.select(); })()`), 250);
      await k.step(() => page.send('Input.insertText', { text: '2' }), 400);
      await k.key('Tab');
      await k.settle(1200);
      await k.hop(1450, 330);
      await k.snap('135d-2mm');
    }
    await hold(1000);
    await k.caption('Click one side face in the view, then Add the selected faces', 4);
    {
      const [sx0, sy0] = P('SIDE', '1100,600');
      await k.click(sx0, sy0, 'left', 700);
      await k.hop(1450, 330);
      console.error('SEL-FRONT', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
      await k.snap('135d2-front');
    }
    await k.clickEl(`document.querySelector('${CARD} [data-act="add-own-wall"]')`, 'left', 800);
    await k.settle(1200);
    await k.hop(1450, 330);
    console.error('PATHS2', await text(`[...document.querySelectorAll('${CARD} [data-path]')].map((e) => e.dataset.path).join(' ')`));
    await k.snap('135e-added');
    if (process.env.STOP === 'e') return { id: 'shell-largest-wall', dry: true };
    await hold(1200);
    await k.caption('That row is one wall with its own thickness. Type 40 mm: far more than the box can hold', 5);
    const F = `document.querySelector('${CARD} label[data-path="faceThickness.0.thickness"] input, ${CARD} [data-path="faceThickness.0.thickness"] input')`;
    const r = await k.rect(F);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '40' }), 400);
    await k.key('Tab');
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('140f-refused');
    await k.waitUi(`!!document.querySelector('[data-testid=problem-badge]')`, 'the alert icon', 90000);
    await k.caption('The shell is refused: click the alert icon', 6);
    await hold(1200);
    await k.clickEl(`document.querySelector('[data-testid=problem-badge]')`, 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid=problem-popover]')`, 'the problem flyout', 30000);
    await k.settle(800);
    await k.hop(1450, 330);
    console.error('FLYOUT', await text(`document.querySelector('[data-testid=problem-popover]')?.innerText.replace(/\\s+/g, ' | ')`));
    await k.snap('140g-flyout');
    rec.mark('poster');
    await k.caption('The flyout says what works; the panel has a button for it', 7);
    await hold(5500);
    const BTN = `[...document.querySelectorAll('${CARD} button')].find((b) => /largest/i.test(b.textContent))`;
    await k.clickEl(BTN, 'left', 500);
    await k.settle(2000);
    await k.hop(1450, 330);
    await noTip();
    console.error('WALL', await text(`${F}?.value`));
    await k.snap('140h-fixed');
    await k.caption('Use the largest size: the row now holds the largest wall that builds', 8);
    await hold(4500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    const err = await text(`(document.querySelector('.status')?.innerText.match(/Errors\\s*(\\d+)/) || [])[1]`);
    await k.snap('140i-built');
    await k.caption(`Built: the Shell is in the tree, Errors ${err}`, 9);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'shell-largest-wall', dry: true };
    return rec.finish('shell-largest-wall', ctx.outDir, ctx.posterDir);
  },
};
