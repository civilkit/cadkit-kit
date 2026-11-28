// Greyed suggested mates show their reason under the item (0.8.29); same setup as 145 (0.8.27). Suggested mates (0.8.26): the block-and-bolt sample with its two mates taken out. In Face mode the hole wall is picked and the bolt shaft is Shift-clicked: a small menu by the pointer
// lists the mates that fit (Concentric first); Concentric puts the bolt on the hole axis; then the bolt head and the block face are picked and Coincident seats it. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const doc = () => {
  const d = JSON.parse(readFileSync(resolve(here, '../../apps/cad/public/samples/assembly-block-bolt.ckpart'), 'utf8'));
  const block = d.features.find((f) => f.id === 'F1');
  const second = { ...JSON.parse(JSON.stringify(block)), id: 'F2', name: 'Second block', fixed: undefined, dx: 70, dy: 0, dz: 0, axis: { kind: 'axis', axis: 'x' }, angle: 14 };
  delete second.fixed;
  d.features = [block, second];
  return d;
};
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'mate-reason-under',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...doc(), name: 'Two blocks' }, { workspace: PRESET, name: 'Two blocks' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const shiftClick = async (cx, cy, hold2 = 700) => { await k.glide(cx, cy, 3); await k.step(async () => { for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: cx, y: cy, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: 8 }); await k.sleep(400); }, hold2); };
    await k.zoom(N('ZX', 800), N('ZY', 520), N('ZN', 0));
    await k.settle(800);
    await k.snap('154a-start');
    console.error('STATUS0', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    if (process.env.STOP === 'a') return { id: 'mate-reason-under', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    const [ax, ay] = P('FA', '752,344'), [bx, by] = P('FB', '1010,600');
    const menuItems = () => text(`[...document.querySelectorAll('.ctx-menu [role=menuitem]')].map((e) => e.innerText.trim() + (e.getAttribute('aria-disabled') === 'true' ? ' [off: ' + e.title + ']' : '')).join(' | ')`);
    await k.caption('Two blocks, no mates yet', 1);
    await hold(2000);
    await k.caption('Face mode: pick one face, Shift-click the other', 2);
    await k.key('q');
    await k.click(ax, ay, 'left', 600);
    await shiftClick(bx, by, 600);
    console.error('MENU1', await menuItems(), await text(`[...document.querySelectorAll('.chip, [class*=sel] a, [class*=sel] span')].map((e) => e.textContent).filter((x) => /^Face/.test(x.trim())).join(' ; ')`));
    await k.snap('154b-menu');
    await k.caption('The menu lists the mates that fit: pick Parallel', 3);
    await hold(3000);
    await k.clickEl(`[...document.querySelectorAll('.ctx-menu *')].find((e) => e.children.length === 0 && /Parallel/.test(e.textContent))`, 'left', 600);
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('154c-perp');
    await k.caption('Parallel: the second block turns to match the first', 4);
    await hold(3500);
    await k.caption('Now pick the same two faces again', 5);
    const [cx2, cy2] = P('FB2', '680,496');
    await k.click(1200, 880, 'left', 500);   // empty space: clear the selection
    await k.click(ax, ay, 'left', 600);
    await k.caption('Turn the view to reach the other face, then Shift-click it', 5);
    await k.drag(P('OR', '800,900')[0], P('OR', '800,900')[1], P('OR', '800,900')[0] + N('ODX', 600), P('OR', '800,900')[1], 12);
    await k.hop(1450, 330);
    await k.snap('154c2-orbit');
    await shiftClick(cx2, cy2, 600);
    console.error('MENU2', await menuItems(), await text(`[...document.querySelectorAll('.chip, [class*=sel] a, [class*=sel] span')].map((e) => e.textContent).filter((x) => /^Face/.test(x.trim())).join(' ; ')`));
    await k.snap('154d-blocked');
    await k.caption('Every entry is greyed out, and the reason is printed under the item', 6);
    rec.mark('poster');
    await hold(3500);
    const dis = await text(`document.querySelector('.ctx-menu [role=menuitem][aria-disabled=true]')?.title`);
    await k.caption('No hover needed: the reason is printed right under the item', 7);
    const r = await k.rect(`document.querySelector('.ctx-menu [role=menuitem][aria-disabled=true]')`);
    await k.glide(r.x, r.y, 4);
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'mate-reason-under', dry: true };
    return rec.finish('mate-reason-under', ctx.outDir, ctx.posterDir);
  },
};
