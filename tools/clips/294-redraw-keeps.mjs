// Delete a sketch's lines and draw a new, bigger rectangle: the rounded edges built on the old lines are picked up again.
import { button, docs, start } from './batch58.mjs';

export default {
  id: 'redraw-keeps', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, docs.rounded());
    await rec.begin(); rec.x = 1400; rec.y = 300;
    await k.caption('A plate with rounded top edges', 1); await rec.wait(1800);
    // look straight down at the sketch before opening it
    await k.click(1507, 218, 'left', 500); for (let i = 0; i < 10; i++) await rec.wait(150);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); for (let i = 0; i < 10; i++) await rec.wait(150);
    await k.caption('Open its sketch', 2);
    const ROW = `document.querySelector('.tree .row[data-id="F1"]')`;
    const r = await k.rect(ROW); await k.glide(r.x, r.y, 3);
    await k.clickEl(`${ROW}.querySelector('.row-edit')`, 'left', 500);
    await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch', 150000); await k.settle(2000);
    // screen position of a sketch point in mm, from the status bar's read-out at two places
    const at = async (x, y) => { await page.mouse('mouseMoved', x - 7, y - 7); await k.sleep(200); await page.mouse('mouseMoved', x, y); await k.sleep(600); return (await page.eval(`(document.querySelector('.status')?.textContent.match(/(-?[0-9.]+) mm, (-?[0-9.]+) mm/) || []).slice(1, 3).join(',')`)).split(',').map(Number); };
    const a = await rec.skip(() => at(600, 350)), b = await rec.skip(() => at(1300, 700));
    const s = 700 / (b[0] - a[0]), ox = 600 - a[0] * s, oy = 350 + a[1] * s;
    const P = (x, y) => [ox + x * s, oy - y * s];
    const click = async (x, y, mod = 0) => { const [px, py] = P(x, y); await k.glide(px, py, 3); await k.step(async () => { for (const [t, bt] of [['mousePressed', 1], ['mouseReleased', 0]]) await page.send('Input.dispatchMouseEvent', { type: t, x: px, y: py, button: 'left', buttons: bt, clickCount: 1, modifiers: mod }); await k.sleep(700); }, 300); };
    await k.caption('Delete the rectangle', 3);
    // the four sides, picked one after another (Shift adds to the selection)
    await click(18, 0); await click(60, 12, 8); await click(40, 30, 8); await click(0, 18, 8);
    await k.step(() => page.key('Delete'), 800); await k.settle(800); await rec.wait(900);
    await k.caption('Draw a new, bigger one', 4);
    await k.step(() => page.key('r'), 600);
    await click(-8, -6); await click(70, 38);
    await k.step(() => page.key('Escape'), 600); await k.settle(800); await rec.wait(700);
    await k.caption('Finish the sketch', 5);
    await k.clickEl(`document.querySelector('[data-action="sketch-ok"]')`, 'left', 700);
    await k.waitUi(`!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to close'); await k.settle(2500);
    await k.caption('The rounded edges are still there', 6);
    await k.click(1562, 396, 'left', 500);   // the home button: the angled view shows the rounded edges
    for (let i = 0; i < 12; i++) await rec.wait(150);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    for (let i = 0; i < 12; i++) await rec.wait(150);
    // orbit a little to the side the rounded edges are on
    await k.drag(1000, 560, 740, 560, 10); for (let i = 0; i < 6; i++) await rec.wait(150); rec.mark('poster'); await rec.wait(3000);
    await k.caption('');
    return rec.finish('redraw-keeps', ctx.outDir, ctx.posterDir);
  },
};
