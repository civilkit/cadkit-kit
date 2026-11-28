// Suggested mates (0.8.26): the block-and-bolt sample with its two mates taken out. In Face mode the hole wall is picked and the bolt shaft is Shift-clicked: a small menu by the pointer
// lists the mates that fit (Concentric first); Concentric puts the bolt on the hole axis; then the bolt head and the block face are picked and Coincident seats it. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const doc = () => { const d = JSON.parse(readFileSync(resolve(here, '../../apps/cad/public/samples/assembly-block-bolt.ckpart'), 'utf8')); d.features = d.features.filter((f) => f.type !== 'mate'); return d; };
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'suggested-mates',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Block with bolt' });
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
    await k.snap('138a-start');
    console.error('STATUS0', await text(`document.querySelector('.status')?.innerText.replace(/\\s+/g, ' ')`));
    if (process.env.STOP === 'a') return { id: 'suggested-mates', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A block with a hole and a bolt, no mates yet', 1);
    await hold(2000);
    await k.caption('Face mode: pick the hole wall, then Shift-click the bolt shaft', 2);
    await k.key('q');
    const [hx, hy] = P('HOLE', '800,500'), [bx, by] = P('SHAFT', '1000,500');
    await k.click(hx, hy, 'left', 700);
    await shiftClick(bx, by, 600);
    await k.snap('138b-menu');
    console.error('MENU', await text(`[...document.querySelectorAll('.ctx-menu')].map((e) => e.innerText.replace(/\\s+/g, ' | ')).join(' ## ')`));
    await k.caption('A small menu lists the mates that fit a hole wall and a shaft', 3);
    rec.mark('poster');
    await hold(3500);
    await k.clickEl(`k.menuItem`.replace('k.menuItem', `[...document.querySelectorAll('.ctx-menu *')].find((e) => e.children.length === 0 && /Concentric/.test(e.textContent))`), 'left', 600);
    await k.settle(1500);
    await k.hop(1450, 330);
    await noTip();
    await k.snap('138c-concentric');
    await k.caption('Concentric: the bolt swings onto the hole axis', 4);
    await hold(3500);
    await k.caption('Turn the view: the shaft is on the hole axis (Mate F6 is in the tree)', 5);
    await k.drag(1300, 800, 1100, 800, 8);
    await k.hop(1450, 330);
    await k.snap('138c2-orbit');
    await hold(3500);
    await k.caption('A mate picked from two clicks and a menu, no mate panel needed', 6);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'suggested-mates', dry: true };
    return rec.finish('suggested-mates', ctx.outDir, ctx.posterDir);
  },
};
