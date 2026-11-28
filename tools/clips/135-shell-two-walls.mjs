// Shell with an own wall for one face (0.8.25): an open box (60 x 40 x 30 mm, top face left open). The Shell panel has the wall thickness (2 mm); a side face is selected in the view and
// "Add the selected faces" gives it its own wall (6 mm). Built: the two thicknesses show in the walls round the open top. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Box', [rectSketch('F1', 'Box outline', 'top', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Box', op: 'add', sketch: 'F1', end: 'blind', depth: 30 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'shell-two-walls',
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
    if (process.env.STOP === 'a') return { id: 'shell-two-walls', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A solid box, 60 x 40 x 30 mm', 1);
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
    if (process.env.STOP === 'e') return { id: 'shell-two-walls', dry: true };
    await hold(1200);
    await k.caption('Row F2.C1 added: it keeps the wall above until its own value is typed', 5);
    await hold(1000);
    await k.caption('Give that row its own wall: 8 mm', 6);
    const F = `document.querySelector('${CARD} label[data-path="faceThickness.0.thickness"] input, ${CARD} [data-path="faceThickness.0.thickness"] input')`;
    const r = await k.rect(F);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '8' }), 400);
    await k.key('Tab');
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('135f-8mm');
    await hold(1500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    await k.key('Escape');
    await k.click(1650, 1100, 'left', 400);
    await k.snap('135g-built');
    await k.caption('Built: the Shell is in the tree, Errors 0', 7);
    await hold(1500);
    await k.caption('The view from above: the clicked wall (8 mm) is clearly thicker than the other three (2 mm)', 8);
    for (let i = 0; i < N('UP', 2); i++) await k.click(1512, 234, 'left', 900);
    await k.hop(1450, 330);
    await k.hop(1650, 900);
    await k.settle(1000);
    await k.snap('135h-orbit');
    rec.mark('poster');
    await hold(3500);


    await k.caption('Limits: own walls go inward only (flat and round faces tested); no "Use the largest size" for a too-thick per-face wall yet', 9);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'shell-two-walls', dry: true };
    return rec.finish('shell-two-walls', ctx.outDir, ctx.posterDir);
  },
};
