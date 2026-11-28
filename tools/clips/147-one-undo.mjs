// One Undo takes back what you just made (0.8.28): a rectangle is sketched, Extrude is pressed, the depth is changed inside the still-open panel and confirmed;
// ONE Ctrl+Z takes the whole Extrude back, one Ctrl+Y brings it back. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';
import { realButtons } from './clipkit.mjs';

const CARD = `[data-testid=editor-card]`;
const U = `document.querySelector('button[aria-label^="Undo"]')`;

export default {
  id: 'one-undo',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, clickMm, esc, page } = await sketchTop(rec, ctx, 'Block');
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const status = () => text(`document.querySelector('.status')?.textContent.replace(/\\s+/g, ' ') + ' | rows ' + [...document.querySelectorAll('.tree .row[data-id]')].map((r) => r.getAttribute('data-id')).join(',') + ' | undo ' + !(${U}).disabled + ' redo ' + !document.querySelector('button[aria-label^="Redo"]').disabled`);
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(1000);
    await k.caption('Sketch a rectangle', 1);
    await k.clickEl(SLOT('rectangle'), 'left', 500);
    await clickMm(-30, -20); await clickMm(30, 20);
    await esc();
    await k.hop(130, 700);
    await k.snap('147a-sketch');
    await hold(1500);
    await k.caption('Finish the sketch, press Extrude', 2);
    await k.clickEl(`document.querySelector('[data-action="sketch-ok"]')`, 'left', 700);
    await k.waitUi(`!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to close');
    await k.settle();
    await k.clickEl(`document.querySelector('button[aria-label="Extrude"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Extrude editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    console.error('CARD', await text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('147b-card');
    if (process.env.STOP === 'b') return { id: 'one-undo', dry: true };
    await hold(1500);
    await k.caption('Change the depth to 25 inside the open panel', 3);
    const D = `document.querySelector('${CARD} [data-path="depth"] input')`;
    if (!process.env.NOEDIT) {
    const r = await k.rect(D);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${D}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '25' }), 400);
    await k.key('Tab');
    }
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('147c-depth');
    await hold(1500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    console.error('BEFORE', await status());
    await k.snap('147d-made');
    rec.mark('poster');
    await k.caption('The block is made', 4);
    await hold(3500);
    await k.caption('One Undo: Ctrl+Z', 5);
    await hold(1200);
    await k.key('z', { ctrl: true });
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    console.error('AFTER', await status());
    await k.snap('147e-undone');
    await hold(4500);
    await k.caption('Redo: Ctrl+Y brings it back', 6);
    await hold(1200);
    await k.key('y', { ctrl: true });
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    console.error('REDO', await status());
    await k.snap('147f-redone');
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'one-undo', dry: true };
    return rec.finish('one-undo', ctx.outDir, ctx.posterDir);
  },
};
